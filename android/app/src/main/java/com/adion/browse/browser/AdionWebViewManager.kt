package com.adion.browse.browser

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Message
import android.view.KeyEvent
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebViewDatabase
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import com.adion.browse.data.AppSettings
import com.adion.browse.data.BrowserTab
import com.adion.browse.data.SearchEngine
import com.adion.browse.shields.AdionShields
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap

interface BrowserHost {
    fun showJsDialog(type: String, message: String, defaultValue: String, onResult: (Boolean, String) -> Unit)
    fun requestWebPermission(origin: String, resources: Array<String>, onResult: (Boolean) -> Unit)
    fun requestGeolocation(origin: String, onResult: (Boolean) -> Unit)
    fun pickFile(onResult: (List<Uri>?) -> Unit)
}

class AdionWebViewManager(
    private val context: Context,
    private val settingsProvider: () -> AppSettings,
    private val onTabUpdated: (tabId: String, updater: (BrowserTab) -> BrowserTab) -> Unit,
    private val onBlockedRequest: (tabId: String) -> Unit,
    private val onPageFinished: (tabId: String, url: String, title: String) -> Unit,
    private val onDownload: (tabId: String, url: String, contentDisposition: String, mimeType: String, contentLength: Long) -> Unit,
    private val onNewTab: (url: String) -> Unit,
    private val hostProvider: () -> BrowserHost?
) {
    private val webViews = ConcurrentHashMap<String, WebView>()
    private val desktopTabs = ConcurrentHashMap<String, Boolean>()

    fun getOrCreateWebView(tabId: String): WebView {
        return webViews.getOrPut(tabId) {
            createConfiguredWebView(tabId)
        }
    }

    fun getWebView(tabId: String): WebView? = webViews[tabId]

    fun applySettingsToAll(settings: AppSettings) {
        webViews.values.forEach { webView ->
            webView.settings.javaScriptEnabled = !settings.blockScripts
            webView.settings.textZoom = settings.textZoom
        }
    }

    fun applyTextZoom(zoom: Int) {
        webViews.values.forEach { webView ->
            webView.settings.textZoom = zoom
        }
    }

    fun setDesktopMode(tabId: String, enabled: Boolean) {
        desktopTabs[tabId] = enabled
        val wv = webViews[tabId] ?: return
        wv.settings.userAgentString = if (enabled) DESKTOP_USER_AGENT else null
        wv.settings.useWideViewPort = true
        wv.settings.loadWithOverviewMode = enabled
        wv.reload()
    }

    fun navigate(tabId: String, rawInput: String) {
        val url = normalizeInputToUrl(rawInput, settingsProvider().searchEngine)
        val upgraded = AdionShields.maybeUpgradeHttps(url, settingsProvider().httpsUpgradeEnabled)
        if (upgraded == BrowserTab.NEW_TAB_URL) {
            onTabUpdated(tabId) {
                it.copy(
                    url = BrowserTab.NEW_TAB_URL,
                    title = "New Tab",
                    isLoading = false,
                    progress = 0
                )
            }
            return
        }
        val wv = getOrCreateWebView(tabId)
        onTabUpdated(tabId) { it.copy(url = upgraded, isLoading = true, blockedCount = 0) }
        wv.loadUrl(upgraded)
    }

    fun goBack(tabId: String): Boolean {
        val wv = webViews[tabId] ?: return false
        if (wv.canGoBack()) {
            wv.goBack()
            return true
        }
        return false
    }

    fun goForward(tabId: String): Boolean {
        val wv = webViews[tabId] ?: return false
        if (wv.canGoForward()) {
            wv.goForward()
            return true
        }
        return false
    }

    fun reload(tabId: String) {
        webViews[tabId]?.reload()
    }

    fun stopLoading(tabId: String) {
        webViews[tabId]?.stopLoading()
    }

    fun findAll(tabId: String, query: String, onResult: (active: Int, total: Int) -> Unit) {
        val wv = webViews[tabId] ?: run {
            onResult(0, 0)
            return
        }
        if (query.isEmpty()) {
            wv.clearMatches()
            onResult(0, 0)
            return
        }
        wv.setFindListener { activeMatchOrdinal, numberOfMatches, isDoneCounting ->
            if (isDoneCounting) onResult(activeMatchOrdinal, numberOfMatches)
        }
        wv.findAllAsync(query)
    }

    fun findNext(tabId: String, forward: Boolean) {
        webViews[tabId]?.findNext(forward)
    }

    fun clearFind(tabId: String) {
        webViews[tabId]?.clearMatches()
    }

    fun clearBrowsingData() {
        CookieManager.getInstance().removeAllCookies(null)
        CookieManager.getInstance().flush()
        WebStorage.getInstance().deleteAllData()
        WebViewDatabase.getInstance(context).clearFormData()
        WebViewDatabase.getInstance(context).clearHttpAuthUsernamePassword()
        webViews.values.forEach { wv ->
            wv.clearCache(true)
            wv.clearHistory()
        }
    }

    fun removeTab(tabId: String) {
        desktopTabs.remove(tabId)
        webViews.remove(tabId)?.let { wv ->
            wv.stopLoading()
            wv.destroy()
        }
    }

    fun destroyAll() {
        webViews.values.forEach { wv ->
            wv.stopLoading()
            wv.destroy()
        }
        webViews.clear()
        desktopTabs.clear()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createConfiguredWebView(tabId: String): WebView {
        val appSettings = settingsProvider()
        return WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            if (desktopTabs[tabId] == true) {
                this.settings.userAgentString = DESKTOP_USER_AGENT
            }
            this.settings.apply {
                javaScriptEnabled = !appSettings.blockScripts
                domStorageEnabled = true
                databaseEnabled = true
                useWideViewPort = true
                loadWithOverviewMode = desktopTabs[tabId] == true
                builtInZoomControls = true
                displayZoomControls = false
                setSupportZoom(true)
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                mediaPlaybackRequiresUserGesture = false
                setSupportMultipleWindows(true)
                javaScriptCanOpenWindowsAutomatically = true
                textZoom = appSettings.textZoom
                setGeolocationEnabled(true)
                if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                    WebSettingsCompat.setAlgorithmicDarkeningAllowed(this, true)
                }
                if (WebViewFeature.isFeatureSupported(WebViewFeature.SAFE_BROWSING_ENABLE)) {
                    WebSettingsCompat.setSafeBrowsingEnabled(this, true)
                }
            }

            setDownloadListener { url, _, contentDisposition, mimeType, contentLength ->
                onDownload(tabId, url, contentDisposition.orEmpty(), mimeType.orEmpty(), contentLength)
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val reqUrl = request?.url?.toString() ?: return null
                    val currentSettings = settingsProvider()
                    if (!currentSettings.shieldsEnabled) return null
                    if (request.isForMainFrame) return null

                    val pageHost = runCatching { Uri.parse(view?.url).host }.getOrNull()
                    if (AdionShields.shouldBlock(reqUrl, pageHost)) {
                        onBlockedRequest(tabId)
                        return AdionShields.emptyBlockedResponse()
                    }
                    return null
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val reqUri = request?.url ?: return false
                    val scheme = reqUri.scheme?.lowercase()
                    if (scheme == "http" || scheme == "https") {
                        val currentSettings = settingsProvider()
                        val raw = reqUri.toString()
                        val upgraded = AdionShields.maybeUpgradeHttps(raw, currentSettings.httpsUpgradeEnabled)
                        if (upgraded != raw) {
                            view?.loadUrl(upgraded)
                            return true
                        }
                        return false
                    }
                    // External schemes (mailto:, tel:, intent:, etc.)
                    return runCatching {
                        val intent = Intent(Intent.ACTION_VIEW, reqUri).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        context.startActivity(intent)
                        true
                    }.getOrDefault(false)
                }

                override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    onTabUpdated(tabId) {
                        it.copy(
                            url = url ?: it.url,
                            isLoading = true,
                            canGoBack = view?.canGoBack() ?: false,
                            canGoForward = view?.canGoForward() ?: false
                        )
                    }
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    val title = view?.title?.takeIf { t -> t.isNotBlank() }
                    onTabUpdated(tabId) {
                        it.copy(
                            url = url ?: it.url,
                            title = title ?: it.title,
                            isLoading = false,
                            progress = 100,
                            canGoBack = view?.canGoBack() ?: false,
                            canGoForward = view?.canGoForward() ?: false
                        )
                    }
                    onPageFinished(tabId, url.orEmpty(), title.orEmpty())
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    onTabUpdated(tabId) {
                        it.copy(
                            progress = newProgress,
                            isLoading = newProgress < 100
                        )
                    }
                }

                override fun onReceivedTitle(view: WebView?, title: String?) {
                    if (!title.isNullOrBlank()) {
                        onTabUpdated(tabId) { it.copy(title = title) }
                    }
                }

                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?
                ): Boolean {
                    val transport = WebView(context)
                    transport.webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            v: WebView?,
                            request: WebResourceRequest?
                        ): Boolean {
                            val url = request?.url?.toString()
                            transport.destroy()
                            if (!url.isNullOrBlank()) onNewTab(url)
                            return true
                        }
                    }
                    val transportMsg = resultMsg ?: return false
                    val transportObj = transportMsg.obj as? WebView.WebViewTransport ?: run {
                        transport.destroy()
                        return false
                    }
                    transportObj.webView = transport
                    transportMsg.sendToTarget()
                    return true
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    val host = hostProvider() ?: return false
                    host.pickFile { uris ->
                        filePathCallback?.onReceiveValue(uris?.toTypedArray())
                    }
                    return true
                }

                override fun onPermissionRequest(request: PermissionRequest?) {
                    if (request == null) return
                    val host = hostProvider()
                    if (host == null) {
                        runCatching { request.deny() }
                        return
                    }
                    host.requestWebPermission(request.origin?.toString().orEmpty(), request.resources) { granted ->
                        runCatching {
                            if (granted) request.grant(request.resources) else request.deny()
                        }
                    }
                }

                override fun onGeolocationPermissionsShowPrompt(
                    origin: String?,
                    callback: GeolocationPermissions.Callback?
                ) {
                    if (origin == null || callback == null) return
                    val host = hostProvider()
                    if (host == null) {
                        callback.invoke(origin, false, false)
                        return
                    }
                    host.requestGeolocation(origin) { granted ->
                        callback.invoke(origin, granted, false)
                    }
                }

                override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                    val host = hostProvider() ?: return false
                    host.showJsDialog("alert", message.orEmpty(), "") { _, _ -> result?.confirm() }
                    return true
                }

                override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                    val host = hostProvider() ?: return false
                    host.showJsDialog("confirm", message.orEmpty(), "") { ok, _ ->
                        if (ok) result?.confirm() else result?.cancel()
                    }
                    return true
                }

                override fun onJsPrompt(
                    view: WebView?,
                    url: String?,
                    message: String?,
                    defaultValue: String?,
                    result: JsPromptResult?
                ): Boolean {
                    val host = hostProvider() ?: return false
                    host.showJsDialog("prompt", message.orEmpty(), defaultValue.orEmpty()) { ok, text ->
                        if (ok) result?.confirm(text) else result?.cancel()
                    }
                    return true
                }
            }
        }
    }

    companion object {
        private const val DESKTOP_USER_AGENT =
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

        fun normalizeInputToUrl(rawInput: String, searchEngine: SearchEngine): String {
            val trimmed = rawInput.trim()
            if (trimmed.isEmpty() || trimmed == BrowserTab.NEW_TAB_URL) {
                return BrowserTab.NEW_TAB_URL
            }
            if (trimmed.startsWith("http://", ignoreCase = true) ||
                trimmed.startsWith("https://", ignoreCase = true) ||
                trimmed.startsWith("about:", ignoreCase = true)
            ) {
                return trimmed
            }
            // Domain / host heuristic: no spaces, contains dot or starts with localhost
            val looksLikeHost = !trimmed.contains(' ') &&
                (trimmed.contains('.') || trimmed.startsWith("localhost", ignoreCase = true))
            if (looksLikeHost) {
                return "https://$trimmed"
            }
            val encoded = URLEncoder.encode(trimmed, "UTF-8")
            return searchEngine.searchUrlTemplate.format(encoded)
        }
    }
}
