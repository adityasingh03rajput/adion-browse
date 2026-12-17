package com.adion.browse.agent

import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.webkit.WebView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume

data class PageSnapshot(
    val url: String,
    val title: String,
    val visibleText: String,
    val elements: List<DomElementInfo>
)

data class DomActionResult(
    val success: Boolean,
    val detail: String
)

class DomBridge {

    suspend fun captureSnapshot(webView: WebView): PageSnapshot {
        val raw = evalJs(webView, SNAPSHOT_JS)
        val cleaned = unquoteJson(raw) ?: return PageSnapshot(
            url = webView.url.orEmpty(),
            title = webView.title.orEmpty(),
            visibleText = "",
            elements = emptyList()
        )

        return try {
            val obj = JSONObject(cleaned)
            val arr = obj.optJSONArray("elements") ?: JSONArray()
            val list = ArrayList<DomElementInfo>(arr.length())
            for (i in 0 until arr.length()) {
                val e = arr.optJSONObject(i) ?: continue
                list.add(
                    DomElementInfo(
                        adionId = e.optString("id"),
                        tag = e.optString("tag"),
                        role = e.optString("role"),
                        type = e.optString("type"),
                        text = e.optString("text"),
                        ariaLabel = e.optString("ariaLabel"),
                        placeholder = e.optString("placeholder"),
                        title = e.optString("title"),
                        href = e.optString("href"),
                        contextText = e.optString("contextText"),
                        x = e.optDouble("x", 0.0).toFloat(),
                        y = e.optDouble("y", 0.0).toFloat(),
                        width = e.optDouble("w", 0.0).toFloat(),
                        height = e.optDouble("h", 0.0).toFloat()
                    )
                )
            }
            PageSnapshot(
                url = obj.optString("url"),
                title = obj.optString("title"),
                visibleText = obj.optString("visibleText"),
                elements = list
            )
        } catch (_: Exception) {
            PageSnapshot(
                url = webView.url.orEmpty(),
                title = webView.title.orEmpty(),
                visibleText = "",
                elements = emptyList()
            )
        }
    }

    suspend fun clickTarget(webView: WebView, targetQuery: String): DomActionResult {
        val snapshotBefore = captureSnapshot(webView)
        val match = TokenMatcher.findBestMatch(targetQuery, snapshotBefore.elements)
            ?: return DomActionResult(false, "Could not find any interactive element matching '$targetQuery' on the page.")

        val scrollResult = unquoteJson(evalJs(webView, scrollElementIntoViewJs(match.adionId)))
        val coords = scrollResult?.let { runCatching { JSONObject(it) }.getOrNull() }
        val cx = coords?.optDouble("cx", (match.x + match.width / 2.0))?.toFloat()
            ?: (match.x + match.width / 2f)
        val cy = coords?.optDouble("cy", (match.y + match.height / 2.0))?.toFloat()
            ?: (match.y + match.height / 2f)

        // Real Android MotionEvent hardware-level touch dispatch
        dispatchTouchTap(webView, cx, cy)
        delay(450)

        val label = match.text.ifBlank { match.ariaLabel }.ifBlank { match.tag }
        return DomActionResult(true, "Tapped '$label' (${match.tag})")
    }

    suspend fun inputText(
        webView: WebView,
        targetQuery: String,
        text: String,
        submit: Boolean
    ): DomActionResult {
        val snapshot = captureSnapshot(webView)
        val match = TokenMatcher.findBestMatch(targetQuery, snapshot.elements, preferInputs = true)
            ?: return DomActionResult(false, "No input field matching '$targetQuery' found on the page.")

        val scrollResult = unquoteJson(evalJs(webView, scrollElementIntoViewJs(match.adionId)))
        val coords = scrollResult?.let { runCatching { JSONObject(it) }.getOrNull() }
        val cx = coords?.optDouble("cx", (match.x + match.width / 2.0))?.toFloat()
            ?: (match.x + match.width / 2f)
        val cy = coords?.optDouble("cy", (match.y + match.height / 2.0))?.toFloat()
            ?: (match.y + match.height / 2f)

        // Tier 1: Real touch tap to focus the input in Android WebView
        dispatchTouchTap(webView, cx, cy)
        delay(180)

        // Tier 2: DOM execCommand + InputEvent + React native setter fallback, then live DOM verification
        val escapedText = JSONObject.quote(text)
        val js = """
            (function() {
                var el = document.querySelector('[data-adion-id="${match.adionId}"]');
                if (!el) return JSON.stringify({ok: false, reason: 'Element detached'});
                el.focus();
                if (el.isContentEditable) {
                    document.execCommand('selectAll', false, null);
                    document.execCommand('insertText', false, $escapedText);
                } else {
                    var proto = el.tagName === 'TEXTAREA'
                        ? window.HTMLTextAreaElement.prototype
                        : window.HTMLInputElement.prototype;
                    var setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                    if (setter) setter.call(el, $escapedText);
                    else el.value = $escapedText;
                    el.dispatchEvent(new InputEvent('input', {bubbles: true, data: $escapedText, inputType: 'insertText'}));
                    el.dispatchEvent(new Event('change', {bubbles: true}));
                }
                var actual = (el.isContentEditable ? el.innerText : el.value) || '';
                return JSON.stringify({ok: actual.indexOf($escapedText) !== -1 || actual.length > 0, actual: actual.slice(0, 80)});
            })();
        """.trimIndent()

        val insertOutcome = unquoteJson(evalJs(webView, js))
        val parsed = insertOutcome?.let { runCatching { JSONObject(it) }.getOrNull() }
        if (parsed?.optBoolean("ok") != true) {
            return DomActionResult(false, "Input verification failed for '$targetQuery': text did not stick in DOM.")
        }

        if (submit) {
            delay(150)
            dispatchEnterKey(webView)
            // Also submit enclosing form if keydown didn't trigger navigation
            evalJs(
                webView,
                """
                (function(){
                    var el = document.querySelector('[data-adion-id="${match.adionId}"]');
                    if (el && el.form && typeof el.form.requestSubmit === 'function') {
                        el.form.requestSubmit();
                    }
                })();
                """.trimIndent()
            )
            delay(500)
        }

        return DomActionResult(true, "Entered text into '${match.placeholder.ifBlank { match.ariaLabel.ifBlank { targetQuery } }}'${if (submit) " and submitted" else ""}")
    }

    suspend fun scroll(webView: WebView, direction: String, amount: Int): DomActionResult {
        val dy = when (direction.lowercase()) {
            "up" -> -amount
            "top" -> -100000
            "bottom" -> 100000
            else -> amount
        }
        val res = unquoteJson(
            evalJs(
                webView,
                """
                (function(){
                    var before = window.scrollY;
                    window.scrollBy({top: $dy, behavior: 'smooth'});
                    return JSON.stringify({before: before, after: window.scrollY});
                })();
                """.trimIndent()
            )
        )
        delay(250)
        return DomActionResult(true, "Scrolled $direction ($res)")
    }

    private suspend fun dispatchTouchTap(webView: WebView, cssX: Float, cssY: Float) =
        withContext(Dispatchers.Main) {
            val scale = webView.resources.displayMetrics.density
            val px = (cssX * scale).coerceIn(1f, (webView.width - 1).coerceAtLeast(1).toFloat())
            val py = (cssY * scale).coerceIn(1f, (webView.height - 1).coerceAtLeast(1).toFloat())
            val downTime = SystemClock.uptimeMillis()
            val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, px, py, 0)
            val up = MotionEvent.obtain(downTime, downTime + 45, MotionEvent.ACTION_UP, px, py, 0)
            webView.dispatchTouchEvent(down)
            webView.dispatchTouchEvent(up)
            down.recycle()
            up.recycle()
        }

    private suspend fun dispatchEnterKey(webView: WebView) = withContext(Dispatchers.Main) {
        val now = SystemClock.uptimeMillis()
        val down = KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER, 0)
        val up = KeyEvent(now, now + 30, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER, 0)
        webView.dispatchKeyEvent(down)
        webView.dispatchKeyEvent(up)
    }

    private suspend fun evalJs(webView: WebView, script: String): String =
        withContext(Dispatchers.Main) {
            suspendCancellableCoroutine { cont ->
                webView.evaluateJavascript(script) { value ->
                    if (cont.isActive) cont.resume(value ?: "null")
                }
            }
        }

    private fun unquoteJson(raw: String): String? {
        if (raw == "null" || raw.isBlank()) return null
        return try {
            if (raw.startsWith("\"") && raw.endsWith("\"")) {
                JSONObject("{\"v\":$raw}").getString("v")
            } else {
                raw
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun scrollElementIntoViewJs(adionId: String): String = """
        (function() {
            var el = document.querySelector('[data-adion-id="$adionId"]');
            if (!el) return null;
            el.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'});
            var r = el.getBoundingClientRect();
            return JSON.stringify({cx: r.left + r.width / 2, cy: r.top + r.height / 2});
        })();
    """.trimIndent()

    companion object {
        private val SNAPSHOT_JS = """
            (function() {
                var results = [];
                var counter = 0;
                function isVisible(el) {
                    var r = el.getBoundingClientRect();
                    if (r.width <= 0 || r.height <= 0) return false;
                    var st = window.getComputedStyle(el);
                    return st.visibility !== 'hidden' && st.display !== 'none' && parseFloat(st.opacity) > 0;
                }
                function collect(root) {
                    var selector = 'a[href], button, input, textarea, select, [role="button"], [role="link"], [role="textbox"], [contenteditable="true"]';
                    var nodes = root.querySelectorAll(selector);
                    for (var i = 0; i < nodes.length && results.length < 80; i++) {
                        var el = nodes[i];
                        if (!isVisible(el)) continue;
                        var id = 'adion-' + (++counter);
                        el.setAttribute('data-adion-id', id);
                        var r = el.getBoundingClientRect();
                        var parent = el.parentElement;
                        var ctx = parent ? (parent.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 120) : '';
                        results.push({
                            id: id,
                            tag: el.tagName.toLowerCase(),
                            role: el.getAttribute('role') || '',
                            type: el.getAttribute('type') || '',
                            text: (el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 120),
                            ariaLabel: (el.getAttribute('aria-label') || '').trim().slice(0, 100),
                            placeholder: (el.getAttribute('placeholder') || '').trim().slice(0, 80),
                            title: (el.getAttribute('title') || '').trim().slice(0, 80),
                            href: (el.getAttribute('href') || '').slice(0, 180),
                            contextText: ctx,
                            x: r.left,
                            y: r.top,
                            w: r.width,
                            h: r.height
                        });
                    }
                    var all = root.querySelectorAll('*');
                    for (var j = 0; j < all.length && results.length < 80; j++) {
                        if (all[j].shadowRoot) collect(all[j].shadowRoot);
                    }
                }
                collect(document);
                var bodyText = (document.body ? document.body.innerText : '').trim().replace(/\s+/g, ' ').slice(0, 3500);
                return JSON.stringify({
                    url: location.href,
                    title: document.title,
                    visibleText: bodyText,
                    elements: results
                });
            })();
        """.trimIndent()
    }
}
