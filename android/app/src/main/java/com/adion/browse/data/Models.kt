package com.adion.browse.data

import java.util.UUID

enum class LlmProvider(
    val displayName: String,
    val defaultModel: String,
    val defaultBaseUrl: String
) {
    GROQ(
        displayName = "Groq LPU",
        defaultModel = "llama-3.3-70b-versatile",
        defaultBaseUrl = "https://api.groq.com/openai/v1"
    ),
    OPENAI(
        displayName = "OpenAI",
        defaultModel = "gpt-4o-mini",
        defaultBaseUrl = "https://api.openai.com/v1"
    ),
    GEMINI(
        displayName = "Google Gemini",
        defaultModel = "gemini-2.0-flash",
        defaultBaseUrl = "https://generativelanguage.googleapis.com/v1beta"
    ),
    ANTHROPIC(
        displayName = "Anthropic Claude",
        defaultModel = "claude-3-5-haiku-latest",
        defaultBaseUrl = "https://api.anthropic.com/v1"
    ),
    OPENROUTER(
        displayName = "OpenRouter (Free Models)",
        defaultModel = "nvidia/nemotron-3.5-super-vl:free",
        defaultBaseUrl = "https://openrouter.ai/api/v1"
    ),
    MERCURY(
        displayName = "Inception Mercury",
        defaultModel = "mercury-3",
        defaultBaseUrl = "https://api.inceptionlabs.ai/v1"
    ),
    CUSTOM(
        displayName = "Custom / Local (OpenAI-Compatible)",
        defaultModel = "llama3.2",
        defaultBaseUrl = "http://10.0.2.2:11434/v1"
    )
}

object OpenRouterFreeModels {
    val all: List<String> = listOf(
        "nvidia/nemotron-3.5-super-vl:free",
        "google/gemma-4-31b-it:free",
        "google/gemma-4-26b-a4b-it:free",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "z-ai/glm-5.3:free",
        "~z-ai/glm-latest:free",
        "nvidia/nemotron-3-ultra-550b-a55b:free",
        "nvidia/nemotron-3.5-lightning:free",
        "liquid/lfm-3-1.7b:free",
        "recursive/flint-v1.1:free",
        "~recursive/flint-latest:free",
        "scaledown/toolcall:free",
        "scaledown/toolcall-fast:free",
        "openrouter/free"
    )
}

enum class SearchEngine(val displayName: String, val searchUrlTemplate: String) {
    DUCKDUCKGO("DuckDuckGo", "https://duckduckgo.com/?q=%s"),
    BRAVE("Brave Search", "https://search.brave.com/search?q=%s"),
    GOOGLE("Google", "https://www.google.com/search?q=%s")
}

enum class ThemeMode(val displayName: String) {
    DARK("Dark"),
    LIGHT("Light"),
    SYSTEM("System")
}

data class AppSettings(
    val activeProvider: LlmProvider = LlmProvider.GROQ,
    val apiKeys: Map<LlmProvider, String> = emptyMap(),
    val models: Map<LlmProvider, String> = emptyMap(),
    val customBaseUrl: String = LlmProvider.CUSTOM.defaultBaseUrl,
    val shieldsEnabled: Boolean = true,
    val httpsUpgradeEnabled: Boolean = true,
    val blockScripts: Boolean = false,
    val searchEngine: SearchEngine = SearchEngine.DUCKDUCKGO,
    val themeMode: ThemeMode = ThemeMode.DARK,
    val textZoom: Int = 100
) {
    fun currentApiKey(): String = apiKeys[activeProvider].orEmpty().trim()
    fun currentModel(): String = models[activeProvider]?.takeIf { it.isNotBlank() } ?: activeProvider.defaultModel
    fun currentBaseUrl(): String = if (activeProvider == LlmProvider.CUSTOM) {
        customBaseUrl.ifBlank { LlmProvider.CUSTOM.defaultBaseUrl }
    } else {
        activeProvider.defaultBaseUrl
    }
}

data class BrowserTab(
    val id: String = UUID.randomUUID().toString(),
    val title: String = "New Tab",
    val url: String = NEW_TAB_URL,
    val isLoading: Boolean = false,
    val progress: Int = 0,
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val blockedCount: Int = 0,
    val isIncognito: Boolean = false,
    val desktopSite: Boolean = false
) {
    companion object {
        const val NEW_TAB_URL = "adion://newtab"
    }
}

enum class ChatRole { USER, ASSISTANT, SYSTEM }

data class ExecutedStep(
    val actionType: String,
    val description: String,
    val success: Boolean
)

data class ChatMessage(
    val id: String = UUID.randomUUID().toString(),
    val role: ChatRole,
    val content: String,
    val steps: List<ExecutedStep> = emptyList(),
    val timestampMs: Long = System.currentTimeMillis()
)

data class SkillDefinition(
    val trigger: String,
    val name: String,
    val title: String,
    val description: String,
    val directive: String
)

object BuiltInSkills {
    val all: List<SkillDefinition> = listOf(
        SkillDefinition(
            trigger = "/summarize",
            name = "page-summary",
            title = "Page Summary",
            description = "Distill the current page into key thesis, facts, and action items",
            directive = "Analyze the active page's visible content and structure. Provide a concise executive summary with key thesis, empirical facts/numbers, and actionable takeaways."
        ),
        SkillDefinition(
            trigger = "/research",
            name = "deep-research",
            title = "Deep Research",
            description = "Search, open sources, and synthesize a cross-referenced answer",
            directive = "Perform multi-step web research: navigate to a search engine or relevant sources, open promising results, extract key facts, and synthesize a clear, cited answer."
        ),
        SkillDefinition(
            trigger = "/extract",
            name = "data-extractor",
            title = "Data Extractor",
            description = "Extract repeating lists, tables, or structured items into Markdown",
            directive = "Inspect the current page's DOM and visible content, extract repeating entities (products, articles, rows, links), and format them cleanly as a Markdown table or bulleted list."
        ),
        SkillDefinition(
            trigger = "/price",
            name = "price-tracker",
            title = "Price & Deal Check",
            description = "Find prices, discounts, and compare options on the web",
            directive = "Identify product names and pricing on the current page or search query, and check or compare prices across sources."
        ),
        SkillDefinition(
            trigger = "/autofill",
            name = "form-autofill",
            title = "Semantic Form Fill",
            description = "Inspect form fields on the page and fill them from your instructions",
            directive = "Inspect all form inputs on the current page by label, placeholder, and aria-label, then fill only the fields matching the user's explicit instructions and verify the DOM state."
        )
    )
}
