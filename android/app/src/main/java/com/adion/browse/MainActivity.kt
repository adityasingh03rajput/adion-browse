package com.adion.browse

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.WebView
import android.widget.EditText
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.DesktopWindows
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.FindInPage
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material.icons.filled.ZoomOut
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.adion.browse.agent.ActionPlanParser
import com.adion.browse.agent.AgentAction
import com.adion.browse.agent.DomBridge
import com.adion.browse.agent.LlmClient
import com.adion.browse.agent.LlmMessage
import com.adion.browse.browser.AdionWebViewManager
import com.adion.browse.browser.BrowserHost
import com.adion.browse.data.Bookmark
import com.adion.browse.data.BrowserStore
import com.adion.browse.data.BrowserTab
import com.adion.browse.data.ChatMessage
import com.adion.browse.data.ChatRole
import com.adion.browse.data.DownloadRecord
import com.adion.browse.data.ExecutedStep
import com.adion.browse.data.HistoryEntry
import com.adion.browse.data.LlmProvider
import com.adion.browse.data.OpenRouterFreeModels
import com.adion.browse.data.SearchEngine
import com.adion.browse.data.ThemeMode
import com.adion.browse.ui.theme.AdionBrowseTheme
import com.adion.browse.ui.theme.isAdionDark
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

class MainActivity : ComponentActivity(), BrowserHost {
    private val viewModel: AdionViewModel by viewModels()
    private var pendingFile: ((List<Uri>?) -> Unit)? = null
    private var pendingPermission: ((Boolean) -> Unit)? = null
    private var pendingGeolocation: ((Boolean) -> Unit)? = null

    private val filePicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val cb = pendingFile
        pendingFile = null
        cb?.invoke(uri?.let { listOf(it) })
    }

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
            val granted = result.isNotEmpty() && result.values.all { it }
            val perm = pendingPermission
            pendingPermission = null
            val geo = pendingGeolocation
            pendingGeolocation = null
            perm?.invoke(granted)
            geo?.invoke(granted)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        viewModel.attachHost(this)
        handleIntent(intent)
        setContent {
            val settings by viewModel.settings.collectAsState()
            AdionBrowseTheme(themeMode = settings.themeMode) {
                AdionApp(viewModel)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    override fun onDestroy() {
        viewModel.attachHost(null)
        super.onDestroy()
    }

    private fun handleIntent(intent: Intent?) {
        val data = intent?.data ?: return
        val scheme = data.scheme?.lowercase() ?: return
        if (scheme == "http" || scheme == "https") {
            viewModel.newTab(data.toString())
        }
    }

    override fun showJsDialog(
        type: String,
        message: String,
        defaultValue: String,
        onResult: (Boolean, String) -> Unit
    ) {
        val builder = AlertDialog.Builder(this)
        builder.setMessage(message)
        if (type == "prompt") {
            val input = EditText(this).apply {
                setText(defaultValue)
                setSelection(text.length)
            }
            builder.setView(input)
            builder.setPositiveButton("OK") { _, _ -> onResult(true, input.text?.toString().orEmpty()) }
            builder.setNegativeButton("Cancel") { _, _ -> onResult(false, "") }
        } else if (type == "confirm") {
            builder.setPositiveButton("OK") { _, _ -> onResult(true, "") }
            builder.setNegativeButton("Cancel") { _, _ -> onResult(false, "") }
        } else {
            builder.setPositiveButton("OK") { _, _ -> onResult(true, "") }
        }
        builder.setOnCancelListener { onResult(false, "") }
        builder.show()
    }

    override fun requestWebPermission(origin: String, resources: Array<String>, onResult: (Boolean) -> Unit) {
        val needed = mutableListOf<String>()
        if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
            needed += Manifest.permission.CAMERA
        }
        if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
            needed += Manifest.permission.RECORD_AUDIO
        }
        if (needed.isEmpty()) {
            onResult(false)
            return
        }
        pendingPermission = onResult
        permissionLauncher.launch(needed.toTypedArray())
    }

    override fun requestGeolocation(origin: String, onResult: (Boolean) -> Unit) {
        pendingGeolocation = onResult
        permissionLauncher.launch(
            arrayOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            )
        )
    }

    override fun pickFile(onResult: (List<Uri>?) -> Unit) {
        pendingFile = onResult
        filePicker.launch(arrayOf("*/*"))
    }
}

data class FindState(val query: String, val active: Int, val total: Int)

class AdionViewModel(app: Application) : AndroidViewModel(app) {
    private val repository = (app as AdionApplication).settingsRepository
    private val store = BrowserStore(app)
    val settings = repository.settings

    private var host: BrowserHost? = null

    private val _tabs = MutableStateFlow(listOf(BrowserTab()))
    val tabs: StateFlow<List<BrowserTab>> = _tabs.asStateFlow()

    private val _activeTabId = MutableStateFlow(_tabs.value.first().id)
    val activeTabId: StateFlow<String> = _activeTabId.asStateFlow()

    private val _messages = MutableStateFlow<List<ChatMessage>>(emptyList())
    val messages: StateFlow<List<ChatMessage>> = _messages.asStateFlow()

    private val _agentRunning = MutableStateFlow(false)
    val agentRunning: StateFlow<Boolean> = _agentRunning.asStateFlow()

    private val _bookmarks = MutableStateFlow<List<Bookmark>>(emptyList())
    val bookmarks: StateFlow<List<Bookmark>> = _bookmarks.asStateFlow()

    private val _history = MutableStateFlow<List<HistoryEntry>>(emptyList())
    val history: StateFlow<List<HistoryEntry>> = _history.asStateFlow()

    private val _downloads = MutableStateFlow<List<DownloadRecord>>(emptyList())
    val downloads: StateFlow<List<DownloadRecord>> = _downloads.asStateFlow()

    private val _find = MutableStateFlow<FindState?>(null)
    val find: StateFlow<FindState?> = _find.asStateFlow()

    private val _totalBlocked = MutableStateFlow(0)
    val totalBlocked: StateFlow<Int> = _totalBlocked.asStateFlow()

    private val webViewManager = AdionWebViewManager(
        context = app.applicationContext,
        settingsProvider = { repository.settings.value },
        onTabUpdated = { tabId, updater -> updateTab(tabId, updater) },
        onBlockedRequest = { tabId ->
            updateTab(tabId) { it.copy(blockedCount = it.blockedCount + 1) }
            repository.incrementTotalBlockedCount()
            _totalBlocked.value = repository.getTotalBlockedCount()
        },
        onPageFinished = { tabId, url, title -> recordVisit(tabId, url, title) },
        onDownload = { tabId, url, disposition, mime, _ -> enqueueDownload(tabId, url, disposition, mime) },
        onNewTab = { url -> newTab(url, incognito = activeTab()?.isIncognito == true) },
        hostProvider = { host }
    )
    private val domBridge = DomBridge()
    private val llmClient = LlmClient()
    private val conversation = mutableListOf<LlmMessage>()
    private var agentJob: Job? = null

    init {
        _bookmarks.value = store.bookmarks()
        _history.value = store.history()
        _downloads.value = store.downloads()
        _totalBlocked.value = repository.getTotalBlockedCount()
    }

    fun attachHost(host: BrowserHost?) {
        this.host = host
    }

    private fun updateTab(tabId: String, updater: (BrowserTab) -> BrowserTab) {
        _tabs.update { list -> list.map { if (it.id == tabId) updater(it) else it } }
    }

    private fun updateMessage(id: String, updater: (ChatMessage) -> ChatMessage) {
        _messages.update { list -> list.map { if (it.id == id) updater(it) else it } }
    }

    fun activeTab(): BrowserTab? =
        _tabs.value.firstOrNull { it.id == _activeTabId.value } ?: _tabs.value.firstOrNull()

    fun webViewFor(tabId: String): WebView = webViewManager.getOrCreateWebView(tabId)

    fun newTab(url: String? = null, incognito: Boolean = false) {
        val tab = BrowserTab(isIncognito = incognito)
        _tabs.update { it + tab }
        _activeTabId.value = tab.id
        if (!url.isNullOrBlank()) webViewManager.navigate(tab.id, url)
    }

    fun selectTab(id: String) {
        _activeTabId.value = id
    }

    fun closeTab(id: String) {
        webViewManager.removeTab(id)
        val remaining = _tabs.value.filterNot { it.id == id }.ifEmpty { listOf(BrowserTab()) }
        _tabs.value = remaining
        if (_activeTabId.value == id) _activeTabId.value = remaining.last().id
    }

    fun navigate(raw: String) {
        val input = raw.trim()
        if (input.isEmpty()) return
        webViewManager.navigate(_activeTabId.value, input)
    }

    fun goBack() {
        webViewManager.goBack(_activeTabId.value)
    }

    fun goForward() {
        webViewManager.goForward(_activeTabId.value)
    }

    fun reload() {
        webViewManager.reload(_activeTabId.value)
    }

    fun stopLoading() {
        webViewManager.stopLoading(_activeTabId.value)
    }

    fun toggleDesktopSite() {
        val tab = activeTab() ?: return
        val next = !tab.desktopSite
        updateTab(tab.id) { it.copy(desktopSite = next) }
        webViewManager.setDesktopMode(tab.id, next)
    }

    fun zoomIn() {
        repository.setTextZoom(repository.settings.value.textZoom + 10)
        webViewManager.applyTextZoom(repository.settings.value.textZoom)
    }

    fun zoomOut() {
        repository.setTextZoom(repository.settings.value.textZoom - 10)
        webViewManager.applyTextZoom(repository.settings.value.textZoom)
    }

    fun resetZoom() {
        repository.setTextZoom(100)
        webViewManager.applyTextZoom(100)
    }

    fun openFind() {
        _find.value = FindState("", 0, 0)
    }

    fun closeFind() {
        _find.value = null
        webViewManager.clearFind(_activeTabId.value)
    }

    fun setFindQuery(query: String) {
        _find.update { it?.copy(query = query, active = 0, total = 0) }
        webViewManager.findAll(_activeTabId.value, query) { active, total ->
            _find.update { it?.copy(active = active, total = total) }
        }
    }

    fun findNext(forward: Boolean) {
        webViewManager.findNext(_activeTabId.value, forward)
    }

    fun toggleBookmark() {
        val tab = activeTab() ?: return
        if (tab.url == BrowserTab.NEW_TAB_URL) return
        store.toggleBookmark(tab.url, tab.title)
        _bookmarks.value = store.bookmarks()
    }

    fun removeBookmark(url: String) {
        store.removeBookmark(url)
        _bookmarks.value = store.bookmarks()
    }

    fun clearHistory() {
        store.clearHistory()
        _history.value = emptyList()
    }

    fun clearDownloads() {
        store.clearDownloads()
        _downloads.value = emptyList()
    }

    fun clearBrowsingData() {
        webViewManager.clearBrowsingData()
        store.clearHistory()
        _history.value = emptyList()
    }

    fun recordVisit(tabId: String, url: String, title: String) {
        val tab = _tabs.value.firstOrNull { it.id == tabId } ?: return
        if (tab.isIncognito) return
        if (url.isBlank() || url.startsWith("adion://")) return
        store.addHistory(url, title.ifBlank { url })
        _history.value = store.history()
    }

    private fun enqueueDownload(tabId: String, url: String, contentDisposition: String, mimeType: String) {
        try {
            val tab = _tabs.value.firstOrNull { it.id == tabId }
            val incognito = tab?.isIncognito == true
            val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType.takeIf { it.isNotBlank() })
            val request = android.app.DownloadManager.Request(Uri.parse(url))
                .setMimeType(mimeType.takeIf { it.isNotBlank() })
                .setTitle(fileName)
                .setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            val cookie = CookieManager.getInstance().getCookie(url)
            if (!cookie.isNullOrBlank()) request.addRequestHeader("Cookie", cookie)
            val ua = webViewManager.getWebView(tabId)?.settings?.userAgentString
            if (!ua.isNullOrBlank()) request.addRequestHeader("User-Agent", ua)
            val dm = getApplication<Application>().getSystemService(Context.DOWNLOAD_SERVICE) as android.app.DownloadManager
            val id = dm.enqueue(request)
            if (!incognito) {
                store.addDownload(DownloadRecord(id = id, url = url, fileName = fileName, mimeType = mimeType))
                _downloads.value = store.downloads()
            }
            android.widget.Toast.makeText(getApplication(), "Downloading $fileName", android.widget.Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            android.widget.Toast.makeText(
                getApplication(),
                "Download failed: ${e.message ?: "unknown error"}",
                android.widget.Toast.LENGTH_LONG
            ).show()
        }
    }

    fun updateProvider(provider: LlmProvider) = repository.updateProvider(provider)
    fun updateApiKey(provider: LlmProvider, key: String) = repository.updateApiKey(provider, key)
    fun updateModel(provider: LlmProvider, model: String) = repository.updateModel(provider, model)
    fun updateCustomBaseUrl(url: String) = repository.updateCustomBaseUrl(url)
    fun setShields(enabled: Boolean) {
        repository.setShieldsEnabled(enabled)
        webViewManager.applySettingsToAll(repository.settings.value)
    }
    fun setHttpsUpgrade(enabled: Boolean) = repository.setHttpsUpgradeEnabled(enabled)
    fun setBlockScripts(enabled: Boolean) {
        repository.setBlockScripts(enabled)
        webViewManager.applySettingsToAll(repository.settings.value)
    }
    fun updateSearchEngine(engine: SearchEngine) = repository.updateSearchEngine(engine)
    fun updateTheme(mode: ThemeMode) = repository.updateThemeMode(mode)

    fun sendPrompt(prompt: String) {
        val text = prompt.trim()
        if (text.isEmpty() || _agentRunning.value) return
        _messages.update { it + ChatMessage(role = ChatRole.USER, content = text) }
        _agentRunning.value = true
        agentJob = viewModelScope.launch {
            try {
                runAgent(text)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _messages.update {
                    it + ChatMessage(
                        role = ChatRole.ASSISTANT,
                        content = "Agent stopped: ${e.message ?: e.javaClass.simpleName}"
                    )
                }
            } finally {
                _agentRunning.value = false
            }
        }
    }

    fun stopAgent() {
        agentJob?.cancel()
    }

    fun clearChat() {
        if (_agentRunning.value) return
        _messages.value = emptyList()
        conversation.clear()
    }

    private fun trimConversation() {
        while (conversation.size > 12) {
            conversation.removeAt(0)
        }
    }

    private suspend fun runAgent(task: String) {
        val maxRounds = 8
        conversation += LlmMessage("user", task)
        trimConversation()

        for (round in 1..maxRounds) {
            val assistantId = UUID.randomUUID().toString()
            _messages.update {
                it + ChatMessage(id = assistantId, role = ChatRole.ASSISTANT, content = "")
            }

            val snapshot = buildSnapshotPrompt()
            val request = buildList {
                add(LlmMessage("system", SYSTEM_PROMPT))
                addAll(conversation)
                add(LlmMessage("user", "Current page state:\n$snapshot"))
            }
            val reply = llmClient.complete(repository.settings.value, request).getOrElse { err ->
                updateMessage(assistantId) {
                    it.copy(content = "Model error: ${err.message ?: "unknown error"}")
                }
                return
            }
            val plan = ActionPlanParser.parse(reply)
            conversation += LlmMessage("assistant", reply)
            trimConversation()

            if (plan.thought.isNotBlank()) {
                updateMessage(assistantId) { it.copy(content = plan.thought) }
            }

            val steps = mutableListOf<ExecutedStep>()
            var finalText: String? = plan.finalAnswer
            for (action in plan.actions) {
                if (action is AgentAction.Answer) {
                    finalText = action.text
                    break
                }
                val step = executeAction(action)
                steps += step
                updateMessage(assistantId) { it.copy(steps = steps.toList()) }
                delay(350)
            }

            val answer = finalText ?: plan.finalAnswer
            if (answer != null) {
                updateMessage(assistantId) { it.copy(content = answer, steps = steps.toList()) }
                conversation += LlmMessage("assistant", answer)
                trimConversation()
                return
            }
            if (steps.isEmpty()) {
                updateMessage(assistantId) {
                    it.copy(content = "The model returned no actions and no answer.")
                }
                return
            }
            if (round == maxRounds) {
                updateMessage(assistantId) {
                    it.copy(content = "Stopped after $maxRounds rounds without finishing the task.")
                }
            }
        }
    }

    private suspend fun executeAction(action: AgentAction): ExecutedStep {
        val tabId = _activeTabId.value
        return when (action) {
            is AgentAction.Navigate -> {
                webViewManager.navigate(tabId, action.url)
                delay(1800)
                ExecutedStep("navigate", "Opened ${action.url}", true)
            }
            is AgentAction.Click -> {
                val wv = webViewManager.getWebView(tabId)
                    ?: return ExecutedStep("click", "No page is open to click on.", false)
                val res = domBridge.clickTarget(wv, action.target)
                delay(600)
                ExecutedStep("click", res.detail, res.success)
            }
            is AgentAction.InputText -> {
                val wv = webViewManager.getWebView(tabId)
                    ?: return ExecutedStep("input", "No page is open to type into.", false)
                val res = domBridge.inputText(wv, action.target, action.text, action.submit)
                delay(500)
                ExecutedStep("input", res.detail, res.success)
            }
            is AgentAction.Scroll -> {
                val wv = webViewManager.getWebView(tabId)
                    ?: return ExecutedStep("scroll", "No page is open to scroll.", false)
                val res = domBridge.scroll(wv, action.direction, action.amount)
                ExecutedStep("scroll", res.detail, res.success)
            }
            AgentAction.Back -> {
                val moved = webViewManager.goBack(tabId)
                delay(400)
                ExecutedStep("back", if (moved) "Went back" else "No page to go back to.", moved)
            }
            AgentAction.Forward -> {
                val moved = webViewManager.goForward(tabId)
                delay(400)
                ExecutedStep("forward", if (moved) "Went forward" else "No page to go forward to.", moved)
            }
            AgentAction.Reload -> {
                webViewManager.reload(tabId)
                delay(1200)
                ExecutedStep("reload", "Reloaded the page", true)
            }
            is AgentAction.NewTab -> {
                newTab(action.url)
                delay(800)
                ExecutedStep("new_tab", "Opened a new tab", true)
            }
            AgentAction.CloseTab -> {
                val count = _tabs.value.size
                if (count <= 1) {
                    ExecutedStep("close_tab", "Cannot close the last tab.", false)
                } else {
                    closeTab(tabId)
                    ExecutedStep("close_tab", "Closed the tab", true)
                }
            }
            AgentAction.ExtractPage -> {
                val snap = buildSnapshotPrompt()
                ExecutedStep("extract", "Read the page (${snap.length} characters)", true)
            }
            is AgentAction.Answer -> ExecutedStep("answer", action.text, true)
        }
    }

    private suspend fun buildSnapshotPrompt(): String {
        val tab = activeTab() ?: return "No active tab."
        if (tab.url == BrowserTab.NEW_TAB_URL) return "New tab page. No website is open."
        val wv = webViewManager.getWebView(tab.id) ?: return "Page is loading. URL: ${tab.url}"
        val snap = domBridge.captureSnapshot(wv)
        return buildString {
            appendLine("URL: ${snap.url.ifBlank { tab.url }}")
            appendLine("Title: ${snap.title.ifBlank { tab.title }}")
            appendLine("Visible text: ${snap.visibleText.take(1600)}")
            appendLine("Interactive elements:")
            snap.elements.take(45).forEachIndexed { index, el ->
                appendLine(
                    "#${index + 1} <${el.tag}> role=${el.role} text=\"${el.text.take(70)}\" " +
                        "label=\"${el.ariaLabel.take(50)}\" placeholder=\"${el.placeholder.take(40)}\" " +
                        "href=\"${el.href.take(70)}\" context=\"${el.contextText.take(80)}\""
                )
            }
        }
    }

    override fun onCleared() {
        agentJob?.cancel()
        webViewManager.destroyAll()
        super.onCleared()
    }

    companion object {
        private val SYSTEM_PROMPT = """
            You are Adion, an AI agent inside an Android browser.
            Reply with ONE raw JSON object and nothing else:
            {"thought":"brief reasoning","actions":[ ... ],"answer":""}
            Action types:
            {"type":"navigate","url":"https://..."}
            {"type":"click","target":"visible text or label"}
            {"type":"input_text","target":"field label or placeholder","text":"...","submit":true}
            {"type":"scroll","direction":"down","amount":500}
            {"type":"back"} {"type":"forward"} {"type":"reload"}
            {"type":"new_tab","url":"https://..."} {"type":"close_tab"}
            {"type":"extract_page"}
            {"type":"answer","text":"final reply to the user"}
            Rules:
            - Use the given page snapshot to choose click targets and fields.
            - After each action you will see the new page state in the next turn.
            - Never claim an action worked unless the page state shows it.
            - Put the final reply to the user in "answer" and then stop.
            - If the task needs a login, QR scan, or a missing API key, say so honestly in "answer".
        """.trimIndent()
    }
}

private enum class Overlay { NONE, TABS, HISTORY, DOWNLOADS, BOOKMARKS, SETTINGS }

private val IncognitoPurple = Color(0xFF9C7BE8)

@Composable
fun AdionApp(vm: AdionViewModel) {
    val tabs by vm.tabs.collectAsState()
    val activeId by vm.activeTabId.collectAsState()
    val messages by vm.messages.collectAsState()
    val running by vm.agentRunning.collectAsState()
    val settings by vm.settings.collectAsState()
    val bookmarks by vm.bookmarks.collectAsState()
    val history by vm.history.collectAsState()
    val downloads by vm.downloads.collectAsState()
    val findState by vm.find.collectAsState()
    val totalBlocked by vm.totalBlocked.collectAsState()
    val activeTab = tabs.firstOrNull { it.id == activeId } ?: tabs.first()

    var address by remember { mutableStateOf("") }
    var overlay by remember { mutableStateOf(Overlay.NONE) }
    var menuOpen by remember { mutableStateOf(false) }
    var chatOpen by remember { mutableStateOf(false) }
    var chatInput by remember { mutableStateOf("") }
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val context = LocalContext.current
    val findFocus = remember { FocusRequester() }

    val dark = isAdionDark(settings.themeMode)
    val view = LocalView.current
    SideEffect {
        val window = (view.context as? Activity)?.window ?: return@SideEffect
        val controller = WindowCompat.getInsetsController(window, view)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
    }

    LaunchedEffect(activeTab.id) {
        overlay = Overlay.NONE
    }

    LaunchedEffect(activeTab.id, activeTab.url) {
        address = if (activeTab.url == BrowserTab.NEW_TAB_URL) "" else activeTab.url
    }

    BackHandler(
        enabled = overlay != Overlay.NONE || chatOpen || findState != null || activeTab.canGoBack
    ) {
        when {
            overlay != Overlay.NONE -> overlay = Overlay.NONE
            chatOpen -> chatOpen = false
            findState != null -> vm.closeFind()
            else -> vm.goBack()
        }
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            // Top bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 4.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = { vm.goBack() },
                    enabled = activeTab.canGoBack,
                    modifier = Modifier.size(40.dp)
                ) {
                    Icon(
                        Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = "Back",
                        modifier = Modifier.size(22.dp)
                    )
                }
                if (activeTab.canGoForward) {
                    IconButton(
                        onClick = { vm.goForward() },
                        modifier = Modifier.size(40.dp)
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowForward,
                            contentDescription = "Forward",
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }

                // Address pill
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxSize().padding(start = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = if (activeTab.url.startsWith("https")) Icons.Filled.Lock
                            else Icons.Filled.Language,
                            contentDescription = null,
                            tint = if (activeTab.isIncognito) IncognitoPurple
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(15.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Box(
                            modifier = Modifier.weight(1f).padding(vertical = 10.dp),
                            contentAlignment = Alignment.CenterStart
                        ) {
                            if (address.isEmpty()) {
                                Text(
                                    text = "Search or enter address",
                                    fontSize = 14.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1
                                )
                            }
                            BasicTextField(
                                value = address,
                                onValueChange = { address = it },
                                singleLine = true,
                                textStyle = TextStyle(fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface),
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
                                keyboardActions = KeyboardActions(onGo = {
                                    vm.navigate(address)
                                    keyboardController?.hide()
                                    focusManager.clearFocus()
                                }),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        if (activeTab.url != BrowserTab.NEW_TAB_URL) {
                            if (activeTab.isLoading) {
                                Box(Modifier.size(36.dp), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(16.dp),
                                        strokeWidth = 2.dp,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                                IconButton(
                                    onClick = { vm.stopLoading() },
                                    modifier = Modifier.size(36.dp)
                                ) {
                                    Icon(
                                        Icons.Filled.Close,
                                        contentDescription = "Stop",
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            } else {
                                IconButton(
                                    onClick = { vm.reload() },
                                    modifier = Modifier.size(36.dp)
                                ) {
                                    Icon(
                                        Icons.Filled.Refresh,
                                        contentDescription = "Reload",
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        } else {
                            Spacer(Modifier.width(12.dp))
                        }
                    }
                }

                val bookmarked = activeTab.url != BrowserTab.NEW_TAB_URL &&
                    bookmarks.any { it.url == activeTab.url }
                IconButton(
                    onClick = { vm.toggleBookmark() },
                    enabled = activeTab.url != BrowserTab.NEW_TAB_URL,
                    modifier = Modifier.size(40.dp)
                ) {
                    Icon(
                        imageVector = if (bookmarked) Icons.Filled.Star else Icons.Filled.StarBorder,
                        contentDescription = if (bookmarked) "Remove bookmark" else "Add bookmark",
                        tint = if (bookmarked) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(22.dp)
                    )
                }

                Box {
                    IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(40.dp)) {
                        Icon(Icons.Filled.MoreVert, contentDescription = "Menu")
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        MenuItem("New tab", Icons.Filled.AutoAwesome) {
                            menuOpen = false
                            vm.newTab()
                        }
                        MenuItem("New incognito tab", Icons.Filled.VisibilityOff) {
                            menuOpen = false
                            vm.newTab(incognito = true)
                        }
                        MenuItem("Tabs (${tabs.size})", Icons.Filled.Language) {
                            menuOpen = false
                            overlay = Overlay.TABS
                        }
                        MenuItem("History", Icons.Filled.History) {
                            menuOpen = false
                            overlay = Overlay.HISTORY
                        }
                        MenuItem("Downloads", Icons.Filled.Download) {
                            menuOpen = false
                            overlay = Overlay.DOWNLOADS
                        }
                        MenuItem("Bookmarks", Icons.Filled.Star) {
                            menuOpen = false
                            overlay = Overlay.BOOKMARKS
                        }
                        val isWeb = activeTab.url.startsWith("http")
                        MenuItem("Share page", Icons.Filled.Share, enabled = isWeb) {
                            menuOpen = false
                            shareUrl(context, activeTab.title, activeTab.url)
                        }
                        MenuItem("Copy link", Icons.Filled.Language, enabled = isWeb) {
                            menuOpen = false
                            copyUrl(context, activeTab.url)
                        }
                        MenuItem(
                            "Find in page",
                            Icons.Filled.FindInPage,
                            enabled = activeTab.url != BrowserTab.NEW_TAB_URL
                        ) {
                            menuOpen = false
                            if (findState == null) vm.openFind()
                        }
                        MenuItem(
                            if (activeTab.desktopSite) "Desktop site: On" else "Desktop site: Off",
                            Icons.Filled.DesktopWindows
                        ) {
                            menuOpen = false
                            vm.toggleDesktopSite()
                        }
                        MenuItem("Zoom in (${settings.textZoom}%)", Icons.Filled.ZoomIn) {
                            menuOpen = false
                            vm.zoomIn()
                        }
                        MenuItem("Zoom out", Icons.Filled.ZoomOut) {
                            menuOpen = false
                            vm.zoomOut()
                        }
                        MenuItem("Reset zoom", Icons.Filled.RestartAlt) {
                            menuOpen = false
                            vm.resetZoom()
                        }
                        HorizontalDivider()
                        MenuItem("Clear browsing data", Icons.Filled.DeleteSweep) {
                            menuOpen = false
                            vm.clearBrowsingData()
                        }
                        MenuItem("Settings", Icons.Filled.Settings) {
                            menuOpen = false
                            overlay = Overlay.SETTINGS
                        }
                        MenuItem("Close tab", Icons.Filled.Close) {
                            menuOpen = false
                            vm.closeTab(activeTab.id)
                        }
                    }
                }
            }

            // Find bar
            val fs = findState
            if (fs != null) {
                FindBar(
                    fs = fs,
                    focusRequester = findFocus,
                    onQueryChange = { vm.setFindQuery(it) },
                    onNext = { vm.findNext(true) },
                    onPrevious = { vm.findNext(false) },
                    onClose = { vm.closeFind() }
                )
            }

            // Page content
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (activeTab.url == BrowserTab.NEW_TAB_URL) {
                    NewTabPage(
                        incognito = activeTab.isIncognito,
                        onSearch = { input ->
                            vm.navigate(input)
                            focusManager.clearFocus()
                        }
                    )
                } else {
                    key(activeTab.id) {
                        AndroidView(
                            factory = { vm.webViewFor(activeTab.id) },
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                }
                if (activeTab.isLoading) {
                    LinearProgressIndicator(
                        progress = { activeTab.progress / 100f },
                        modifier = Modifier.fillMaxWidth().height(2.dp).align(Alignment.TopCenter),
                        color = MaterialTheme.colorScheme.primary,
                        trackColor = Color.Transparent
                    )
                }
            }

            // Bottom bar
            Surface(color = MaterialTheme.colorScheme.surface) {
                Column {
                    HorizontalDivider(
                        thickness = 1.dp,
                        color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            onClick = { overlay = Overlay.TABS },
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.outline)
                        ) {
                            Box(
                                modifier = Modifier.size(width = 40.dp, height = 32.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = tabs.size.toString(),
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                        Spacer(Modifier.width(8.dp))
                        val chipText = when {
                            activeTab.isIncognito -> "Incognito"
                            settings.shieldsEnabled -> "Shields on"
                            else -> "Shields off"
                        }
                        Surface(
                            onClick = { vm.setShields(!settings.shieldsEnabled) },
                            shape = RoundedCornerShape(50),
                            color = when {
                                activeTab.isIncognito -> IncognitoPurple.copy(alpha = 0.18f)
                                settings.shieldsEnabled -> MaterialTheme.colorScheme.primaryContainer
                                else -> MaterialTheme.colorScheme.surfaceVariant
                            }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = if (activeTab.isIncognito) Icons.Filled.VisibilityOff
                                    else Icons.Filled.Shield,
                                    contentDescription = null,
                                    tint = when {
                                        activeTab.isIncognito -> IncognitoPurple
                                        settings.shieldsEnabled -> MaterialTheme.colorScheme.primary
                                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    text = chipText,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = when {
                                        activeTab.isIncognito -> IncognitoPurple
                                        settings.shieldsEnabled -> MaterialTheme.colorScheme.primary
                                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                                    }
                                )
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        Button(
                            onClick = { chatOpen = !chatOpen },
                            shape = RoundedCornerShape(50),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.AutoAwesome,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = if (chatOpen) "Hide Adion" else "Ask Adion",
                                style = MaterialTheme.typography.labelLarge
                            )
                        }
                    }
                }
            }
        }

        when (overlay) {
            Overlay.TABS -> TabsOverlay(
                tabs = tabs,
                activeId = activeTab.id,
                onSelect = { id ->
                    vm.selectTab(id)
                    overlay = Overlay.NONE
                },
                onClose = { id -> vm.closeTab(id) },
                onNewTab = {
                    vm.newTab()
                    overlay = Overlay.NONE
                },
                onNewIncognito = {
                    vm.newTab(incognito = true)
                    overlay = Overlay.NONE
                },
                onDismiss = { overlay = Overlay.NONE }
            )
            Overlay.HISTORY -> {
                var filter by remember { mutableStateOf("") }
                val visible = if (filter.isBlank()) history else history.filter {
                    it.title.contains(filter, ignoreCase = true) || it.url.contains(filter, ignoreCase = true)
                }
                ListOverlay(
                    title = "History",
                    onDismiss = { overlay = Overlay.NONE },
                    onClear = if (history.isEmpty()) null else ({ vm.clearHistory() })
                ) {
                    ListSearchField(filter, "Search history") { filter = it }
                    if (visible.isEmpty()) {
                        EmptyText(if (history.isEmpty()) "No history yet." else "No matches.")
                    } else {
                        LazyColumn(Modifier.fillMaxSize()) {
                            items(visible, key = { it.url + it.timestampMs }) { entry ->
                                ListRow(
                                    icon = Icons.Filled.History,
                                    title = entry.title,
                                    subtitle = entry.url,
                                    meta = formatTime(entry.timestampMs),
                                    onClick = {
                                        overlay = Overlay.NONE
                                        vm.navigate(entry.url)
                                    }
                                )
                            }
                        }
                    }
                }
            }
            Overlay.BOOKMARKS -> {
                var filter by remember { mutableStateOf("") }
                val visible = if (filter.isBlank()) bookmarks else bookmarks.filter {
                    it.title.contains(filter, ignoreCase = true) || it.url.contains(filter, ignoreCase = true)
                }
                ListOverlay(
                    title = "Bookmarks",
                    onDismiss = { overlay = Overlay.NONE },
                    onClear = null
                ) {
                    if (bookmarks.isNotEmpty()) {
                        ListSearchField(filter, "Search bookmarks") { filter = it }
                    }
                    if (visible.isEmpty()) {
                        EmptyText(
                            if (bookmarks.isEmpty()) "No bookmarks yet.\nTap the star to save a page."
                            else "No matches."
                        )
                    } else {
                        LazyColumn(Modifier.fillMaxSize()) {
                            items(visible, key = { it.url }) { mark ->
                                ListRow(
                                    icon = Icons.Filled.Star,
                                    title = mark.title,
                                    subtitle = mark.url,
                                    meta = formatTime(mark.timestampMs),
                                    onClick = {
                                        overlay = Overlay.NONE
                                        vm.navigate(mark.url)
                                    },
                                    onDelete = { vm.removeBookmark(mark.url) }
                                )
                            }
                        }
                    }
                }
            }
            Overlay.DOWNLOADS -> ListOverlay(
                title = "Downloads",
                onDismiss = { overlay = Overlay.NONE },
                onClear = if (downloads.isEmpty()) null else ({ vm.clearDownloads() })
            ) {
                if (downloads.isEmpty()) {
                    EmptyText("No downloads yet.")
                } else {
                    LazyColumn(Modifier.fillMaxSize()) {
                        items(downloads, key = { it.id }) { rec ->
                            ListRow(
                                icon = Icons.Filled.Download,
                                title = rec.fileName,
                                subtitle = rec.url,
                                meta = formatTime(rec.timestampMs),
                                onClick = null
                            )
                        }
                    }
                }
            }
            Overlay.SETTINGS -> SettingsPage(
                vm = vm,
                totalBlocked = totalBlocked,
                onClose = { overlay = Overlay.NONE }
            )
            Overlay.NONE -> Unit
        }

        if (chatOpen && overlay == Overlay.NONE) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.5f))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) { chatOpen = false }
            )
            ChatSheet(
                messages = messages,
                running = running,
                input = chatInput,
                onInputChange = { chatInput = it },
                onSend = {
                    val text = chatInput
                    chatInput = ""
                    vm.sendPrompt(text)
                },
                onSendPrompt = { text ->
                    chatInput = ""
                    vm.sendPrompt(text)
                },
                onStop = { vm.stopAgent() },
                onClear = { vm.clearChat() },
                onClose = { chatOpen = false },
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .imePadding()
            )
        }
    }
}

@Composable
private fun MenuItem(
    label: String,
    icon: ImageVector,
    enabled: Boolean = true,
    onClick: () -> Unit
) {
    DropdownMenuItem(
        text = { Text(label) },
        leadingIcon = {
            Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
        },
        enabled = enabled,
        onClick = onClick
    )
}

@Composable
private fun FindBar(
    fs: FindState,
    focusRequester: FocusRequester,
    onQueryChange: (String) -> Unit,
    onNext: () -> Unit,
    onPrevious: () -> Unit,
    onClose: () -> Unit
) {
    Surface(color = MaterialTheme.colorScheme.surface) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.weight(1f).height(40.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxSize().padding(start = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Filled.Search,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Box(
                        modifier = Modifier.weight(1f).padding(vertical = 9.dp),
                        contentAlignment = Alignment.CenterStart
                    ) {
                        if (fs.query.isEmpty()) {
                            Text(
                                text = "Find in page",
                                fontSize = 14.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        BasicTextField(
                            value = fs.query,
                            onValueChange = onQueryChange,
                            singleLine = true,
                            textStyle = TextStyle(fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = { onNext() }),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(focusRequester)
                        )
                    }
                    Text(
                        text = when {
                            fs.query.isBlank() -> ""
                            fs.total > 0 -> "${fs.active + 1}/${fs.total}"
                            else -> "0/0"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 4.dp)
                    )
                    IconButton(onClick = onPrevious, modifier = Modifier.size(32.dp)) {
                        Icon(
                            Icons.Filled.KeyboardArrowUp,
                            contentDescription = "Previous match",
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    IconButton(onClick = onNext, modifier = Modifier.size(32.dp)) {
                        Icon(
                            Icons.Filled.KeyboardArrowDown,
                            contentDescription = "Next match",
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    IconButton(onClick = onClose, modifier = Modifier.size(32.dp)) {
                        Icon(
                            Icons.Filled.Close,
                            contentDescription = "Close find bar",
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NewTabPage(incognito: Boolean, onSearch: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val background = if (incognito) {
        if (dark) Color(0xFF15121F) else Color(0xFFF4F0FA)
    } else {
        MaterialTheme.colorScheme.background
    }
    val accent = if (incognito) IncognitoPurple else MaterialTheme.colorScheme.primary

    Box(Modifier.fillMaxSize().background(background)) {
        Column(
            modifier = Modifier.fillMaxSize().padding(28.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(76.dp)
                    .clip(CircleShape)
                    .background(
                        if (incognito) IncognitoPurple.copy(alpha = 0.16f)
                        else MaterialTheme.colorScheme.primaryContainer
                    ),
                contentAlignment = Alignment.Center
            ) {
                if (incognito) {
                    Icon(
                        Icons.Filled.VisibilityOff,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(36.dp)
                    )
                } else {
                    Image(
                        painter = painterResource(R.drawable.ic_launcher_foreground),
                        contentDescription = null,
                        modifier = Modifier.size(64.dp)
                    )
                }
            }
            Spacer(Modifier.height(20.dp))
            Text(
                text = if (incognito) "You've gone incognito" else "Adion Browse",
                style = MaterialTheme.typography.headlineSmall,
                color = if (incognito) accent else MaterialTheme.colorScheme.onBackground
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = if (incognito) {
                    "Tabs in this mode do not save history or download records. " +
                        "Cookies are shared with normal tabs because Android WebView has one profile."
                } else {
                    "Private browser with built-in Shields and an AI agent."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(24.dp))
            Surface(
                shape = RoundedCornerShape(28.dp),
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.fillMaxWidth().height(52.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Filled.Search,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(10.dp))
                    Box(
                        modifier = Modifier.weight(1f).padding(vertical = 15.dp),
                        contentAlignment = Alignment.CenterStart
                    ) {
                        if (query.isEmpty()) {
                            Text(
                                text = "Search the web",
                                fontSize = 15.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        BasicTextField(
                            value = query,
                            onValueChange = { query = it },
                            singleLine = true,
                            textStyle = TextStyle(fontSize = 15.sp, color = MaterialTheme.colorScheme.onSurface),
                            cursorBrush = SolidColor(accent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = {
                                val text = query.trim()
                                if (text.isNotEmpty()) {
                                    query = ""
                                    onSearch(text)
                                }
                            }),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
            Spacer(Modifier.height(18.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                InfoChip(
                    icon = if (incognito) Icons.Filled.VisibilityOff else Icons.Filled.Shield,
                    text = if (incognito) "Nothing saved" else "Shields on"
                )
                InfoChip(icon = Icons.Filled.AutoAwesome, text = "AI agent ready")
            }
        }
    }
}

@Composable
private fun InfoChip(icon: ImageVector, text: String) {
    Surface(
        shape = RoundedCornerShape(50),
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(14.dp)
            )
            Spacer(Modifier.width(6.dp))
            Text(
                text = text,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun TabsOverlay(
    tabs: List<BrowserTab>,
    activeId: String,
    onSelect: (String) -> Unit,
    onClose: (String) -> Unit,
    onNewTab: () -> Unit,
    onNewIncognito: () -> Unit,
    onDismiss: () -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
        color = MaterialTheme.colorScheme.background
    ) {
        Column(Modifier.fillMaxSize().padding(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 6.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Tabs",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.weight(1f)
                )
                Surface(
                    onClick = onNewTab,
                    shape = RoundedCornerShape(50),
                    color = MaterialTheme.colorScheme.surfaceVariant
                ) {
                    Text(
                        text = "New tab",
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }
                Spacer(Modifier.width(6.dp))
                Surface(
                    onClick = onNewIncognito,
                    shape = RoundedCornerShape(50),
                    color = IncognitoPurple.copy(alpha = 0.16f)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Filled.VisibilityOff,
                            contentDescription = null,
                            tint = IncognitoPurple,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = "Incognito",
                            style = MaterialTheme.typography.labelMedium,
                            color = IncognitoPurple
                        )
                    }
                }
                Spacer(Modifier.width(4.dp))
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Filled.Close, contentDescription = "Close tab switcher")
                }
            }
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(tabs, key = { it.id }) { tab ->
                    val selected = tab.id == activeId
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = if (selected) MaterialTheme.colorScheme.surfaceVariant
                        else MaterialTheme.colorScheme.surface,
                        border = BorderStroke(
                            width = if (selected) 2.dp else 1.dp,
                            color = if (selected) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)
                        ),
                        onClick = { onSelect(tab.id) },
                        modifier = Modifier.height(132.dp)
                    ) {
                        Column(Modifier.fillMaxSize().padding(12.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .background(
                                            if (tab.isIncognito) IncognitoPurple.copy(alpha = 0.2f)
                                            else MaterialTheme.colorScheme.primaryContainer
                                        ),
                                    contentAlignment = Alignment.Center
                                ) {
                                    if (tab.isIncognito) {
                                        Icon(
                                            Icons.Filled.VisibilityOff,
                                            contentDescription = null,
                                            tint = IncognitoPurple,
                                            modifier = Modifier.size(15.dp)
                                        )
                                    } else {
                                        Text(
                                            text = tab.title.take(1).uppercase().ifBlank { "A" },
                                            style = MaterialTheme.typography.labelLarge,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                                Spacer(Modifier.weight(1f))
                                IconButton(
                                    onClick = { onClose(tab.id) },
                                    modifier = Modifier.size(26.dp)
                                ) {
                                    Icon(
                                        Icons.Filled.Close,
                                        contentDescription = "Close tab",
                                        modifier = Modifier.size(16.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = tab.title,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = if (tab.url == BrowserTab.NEW_TAB_URL) "New tab" else tab.url,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ListOverlay(
    title: String,
    onDismiss: () -> Unit,
    onClear: (() -> Unit)?,
    content: @Composable () -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
        color = MaterialTheme.colorScheme.background
    ) {
        Column(Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onDismiss) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                }
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.weight(1f).padding(start = 4.dp)
                )
                if (onClear != null) {
                    TextButton(onClick = onClear) {
                        Text("Clear all", color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
            content()
        }
    }
}

@Composable
private fun ListSearchField(value: String, placeholder: String, onChange: (String) -> Unit) {
    Surface(
        shape = RoundedCornerShape(24.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .height(42.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Filled.Search,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(16.dp)
            )
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier.weight(1f).padding(vertical = 10.dp),
                contentAlignment = Alignment.CenterStart
            ) {
                if (value.isEmpty()) {
                    Text(
                        text = placeholder,
                        fontSize = 14.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                BasicTextField(
                    value = value,
                    onValueChange = onChange,
                    singleLine = true,
                    textStyle = TextStyle(fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (value.isNotEmpty()) {
                IconButton(onClick = { onChange("") }, modifier = Modifier.size(28.dp)) {
                    Icon(
                        Icons.Filled.Close,
                        contentDescription = "Clear search",
                        modifier = Modifier.size(16.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
private fun EmptyText(text: String) {
    Box(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center
        )
    }
}

@Composable
private fun ListRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    meta: String,
    onClick: (() -> Unit)?,
    onDelete: (() -> Unit)? = null
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable { onClick() } else Modifier)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp)
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                fontSize = 15.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = meta,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
            )
        }
        if (onDelete != null) {
            IconButton(onClick = onDelete) {
                Icon(
                    Icons.Filled.Delete,
                    contentDescription = "Remove bookmark",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(20.dp)
                )
            }
        }
    }
}

@Composable
private fun ChatSheet(
    messages: List<ChatMessage>,
    running: Boolean,
    input: String,
    onInputChange: (String) -> Unit,
    onSend: () -> Unit,
    onSendPrompt: (String) -> Unit,
    onStop: () -> Unit,
    onClear: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val listState = rememberLazyListState()
    LaunchedEffect(messages.size, messages.lastOrNull()?.steps?.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }
    Surface(
        modifier = modifier.fillMaxWidth().heightIn(min = 280.dp, max = 580.dp),
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 3.dp
    ) {
        Column(Modifier.padding(bottom = 12.dp)) {
            Box(Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 4.dp), contentAlignment = Alignment.Center) {
                Box(
                    Modifier
                        .size(width = 36.dp, height = 4.dp)
                        .clip(RoundedCornerShape(50))
                        .background(MaterialTheme.colorScheme.outline)
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(
                            if (running) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)
                        )
                )
                Spacer(Modifier.width(8.dp))
                Text("Adion", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.width(8.dp))
                Text(
                    text = if (running) "Working…" else "Ready",
                    style = MaterialTheme.typography.labelMedium,
                    color = if (running) MaterialTheme.colorScheme.primary
                    else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f)
                )
                if (messages.isNotEmpty() && !running) {
                    TextButton(onClick = onClear) {
                        Text("Clear", style = MaterialTheme.typography.labelMedium)
                    }
                }
                IconButton(onClick = onClose) {
                    Icon(Icons.Filled.Close, contentDescription = "Close chat")
                }
            }

            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxWidth().weight(1f, fill = false),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
            ) {
                if (messages.isEmpty()) {
                    item {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = "Ask Adion to do something on this page.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center
                            )
                            Spacer(Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                SuggestionChip("Summarize this page") { onSendPrompt("Summarize this page") }
                                SuggestionChip("What is the page about?") { onSendPrompt("What is the page about?") }
                                SuggestionChip("Open example.com") { onSendPrompt("Open example.com") }
                            }
                        }
                    }
                }
                items(messages, key = { it.id }) { msg ->
                    ChatBubble(msg)
                }
            }

            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    shape = RoundedCornerShape(26.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    modifier = Modifier.weight(1f).height(46.dp)
                ) {
                    Box(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                        contentAlignment = Alignment.CenterStart
                    ) {
                        if (input.isEmpty()) {
                            Text(
                                text = "Tell Adion what to do",
                                fontSize = 14.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        BasicTextField(
                            value = input,
                            onValueChange = onInputChange,
                            singleLine = true,
                            textStyle = TextStyle(fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                            keyboardActions = KeyboardActions(onSend = { onSend() }),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
                Spacer(Modifier.width(8.dp))
                Surface(
                    onClick = { if (running) onStop() else onSend() },
                    enabled = running || input.isNotBlank(),
                    shape = CircleShape,
                    color = if (running) MaterialTheme.colorScheme.error
                    else MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(46.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (running) Icons.Filled.Stop
                            else Icons.AutoMirrored.Filled.Send,
                            contentDescription = if (running) "Stop agent" else "Send",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SuggestionChip(text: String, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(50),
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelMedium,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
        )
    }
}

@Composable
private fun ChatBubble(msg: ChatMessage) {
    if (msg.role == ChatRole.USER) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
            horizontalArrangement = Arrangement.End
        ) {
            Surface(
                color = MaterialTheme.colorScheme.primary,
                shape = RoundedCornerShape(18.dp, 18.dp, 4.dp, 18.dp),
                modifier = Modifier.padding(start = 40.dp)
            ) {
                Text(
                    text = msg.content,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                )
            }
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
            horizontalArrangement = Arrangement.Start
        ) {
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant,
                shape = RoundedCornerShape(18.dp, 18.dp, 18.dp, 4.dp),
                modifier = Modifier.padding(end = 40.dp)
            ) {
                Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                    if (msg.content.isNotBlank()) {
                        Text(
                            text = msg.content,
                            style = MaterialTheme.typography.bodyMedium
                        )
                    } else if (msg.steps.isEmpty()) {
                        Text(
                            text = "Thinking…",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    msg.steps.forEach { step ->
                        Row(
                            modifier = Modifier.padding(top = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = if (step.success) Icons.Filled.Check else Icons.Filled.Close,
                                contentDescription = if (step.success) "Done" else "Failed",
                                tint = if (step.success) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = step.description,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsPage(vm: AdionViewModel, totalBlocked: Int, onClose: () -> Unit) {
    val settings by vm.settings.collectAsState()
    val provider = settings.activeProvider
    var showApiKey by remember { mutableStateOf(false) }
    Surface(
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
        color = MaterialTheme.colorScheme.background
    ) {
        Column(Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                }
                Text(
                    text = "Settings",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.padding(start = 4.dp)
                )
            }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
            ) {
                SectionCard("AI ASSISTANT") {
                    Selector(
                        label = "Provider",
                        current = provider.displayName,
                        options = LlmProvider.entries.map { it.name to it.displayName },
                        onSelect = { value -> vm.updateProvider(LlmProvider.valueOf(value)) }
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = settings.apiKeys[provider].orEmpty(),
                        onValueChange = { vm.updateApiKey(provider, it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        label = { Text("API key") },
                        visualTransformation = if (showApiKey) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showApiKey = !showApiKey }) {
                                Icon(
                                    imageVector = if (showApiKey) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                    contentDescription = if (showApiKey) "Hide API key" else "Show API key"
                                )
                            }
                        }
                    )
                    Text(
                        text = "Stored encrypted on this device only. Your prompt and current page context are sent to the selected provider.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = settings.models[provider] ?: provider.defaultModel,
                        onValueChange = { vm.updateModel(provider, it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        label = { Text("Model") }
                    )
                    if (provider == LlmProvider.OPENROUTER) {
                        Spacer(Modifier.height(10.dp))
                        Selector(
                            label = "Free model preset",
                            current = settings.models[provider] ?: provider.defaultModel,
                            options = OpenRouterFreeModels.all.map { it to it },
                            onSelect = { value -> vm.updateModel(provider, value) }
                        )
                        Text(
                            text = "Free models may be rate-limited or busy (HTTP 429). You can also type any OpenRouter model id above.",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp)
                        )
                    }
                    if (provider == LlmProvider.CUSTOM) {
                        Spacer(Modifier.height(10.dp))
                        OutlinedTextField(
                            value = settings.customBaseUrl,
                            onValueChange = { vm.updateCustomBaseUrl(it) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            label = { Text("Base URL") }
                        )
                    }
                }

                SectionCard("PRIVACY & SECURITY") {
                    Text(
                        text = "Trackers blocked so far: $totalBlocked",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(bottom = 4.dp)
                    )
                    SwitchRow(
                        icon = Icons.Filled.Shield,
                        title = "Shields",
                        subtitle = "Block ads and trackers",
                        checked = settings.shieldsEnabled
                    ) { vm.setShields(it) }
                    SwitchRow(
                        icon = Icons.Filled.Lock,
                        title = "Upgrade to HTTPS",
                        subtitle = "Use secure pages when possible",
                        checked = settings.httpsUpgradeEnabled
                    ) { vm.setHttpsUpgrade(it) }
                    SwitchRow(
                        icon = Icons.Filled.Language,
                        title = "Block JavaScript",
                        subtitle = "May break some websites",
                        checked = settings.blockScripts
                    ) { vm.setBlockScripts(it) }
                }

                SectionCard("SEARCH & APPEARANCE") {
                    Selector(
                        label = "Search engine",
                        current = settings.searchEngine.displayName,
                        options = SearchEngine.entries.map { it.name to it.displayName },
                        onSelect = { value -> vm.updateSearchEngine(SearchEngine.valueOf(value)) }
                    )
                    Selector(
                        label = "Theme",
                        current = settings.themeMode.displayName,
                        options = ThemeMode.entries.map { it.name to it.displayName },
                        onSelect = { value -> vm.updateTheme(ThemeMode.valueOf(value)) }
                    )
                }

                SectionCard("ABOUT") {
                    Text(
                        text = "Adion Browse 1.0.0",
                        style = MaterialTheme.typography.bodyMedium
                    )
                    Text(
                        text = "Adion-derived Chromium browser with Shields, an AI agent and PC controls.",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 2.dp)
                    )
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable () -> Unit) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)
    ) {
        Column(Modifier.padding(14.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                letterSpacing = 1.sp
            )
            Spacer(Modifier.height(6.dp))
            content()
        }
    }
}

@Composable
private fun Selector(
    label: String,
    current: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { expanded = true }
                .padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.weight(1f)
            )
            Text(
                text = current,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.primary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 12.dp)
            )
            Icon(
                Icons.Filled.KeyboardArrowDown,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp)
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false }
        ) {
            options.forEach { (value, text) ->
                DropdownMenuItem(
                    text = { Text(text) },
                    onClick = {
                        expanded = false
                        onSelect(value)
                    }
                )
            }
        }
    }
}

@Composable
private fun SwitchRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(17.dp)
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.bodyMedium)
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

private fun shareUrl(context: Context, title: String, url: String) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, title)
        putExtra(Intent.EXTRA_TEXT, url)
    }
    context.startActivity(Intent.createChooser(intent, "Share page"))
}

private fun copyUrl(context: Context, url: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText("url", url))
}

private fun formatTime(ms: Long): String =
    SimpleDateFormat("MMM d, HH:mm", Locale.getDefault()).format(Date(ms))
