package com.adion.browse.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File

class SettingsRepository(context: Context) {

    private val appContext: Context = context.applicationContext
    private val prefs: SharedPreferences = createEncryptedPrefs(context.applicationContext)
    private val _settings = MutableStateFlow(loadSettings())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private fun createEncryptedPrefs(appContext: Context): SharedPreferences {
        return try {
            val masterKey = MasterKey.Builder(appContext)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                appContext,
                "adion_secure_settings",
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (_: Exception) {
            // Fallback only if Keystore is unavailable on an unusual device/emulator
            appContext.getSharedPreferences("adion_settings_fallback", Context.MODE_PRIVATE)
        }
    }

    private fun loadSettings(): AppSettings {
        val providerName = prefs.getString(KEY_PROVIDER, LlmProvider.GROQ.name) ?: LlmProvider.GROQ.name
        val activeProvider = runCatching { LlmProvider.valueOf(providerName) }.getOrDefault(LlmProvider.GROQ)

        val apiKeys = LlmProvider.entries.associateWith { provider ->
            prefs.getString("api_key_${provider.name}", "").orEmpty()
        }
        val models = LlmProvider.entries.associateWith { provider ->
            prefs.getString("model_${provider.name}", provider.defaultModel).orEmpty()
        }

        val searchName = prefs.getString(KEY_SEARCH_ENGINE, SearchEngine.DUCKDUCKGO.name)
            ?: SearchEngine.DUCKDUCKGO.name
        val searchEngine = runCatching { SearchEngine.valueOf(searchName) }.getOrDefault(SearchEngine.DUCKDUCKGO)

        val themeName = prefs.getString(KEY_THEME, ThemeMode.DARK.name) ?: ThemeMode.DARK.name
        val themeMode = runCatching { ThemeMode.valueOf(themeName) }.getOrDefault(ThemeMode.DARK)

        return AppSettings(
            activeProvider = activeProvider,
            apiKeys = apiKeys,
            models = models,
            customBaseUrl = prefs.getString(KEY_CUSTOM_BASE_URL, LlmProvider.CUSTOM.defaultBaseUrl)
                ?: LlmProvider.CUSTOM.defaultBaseUrl,
            shieldsEnabled = prefs.getBoolean(KEY_SHIELDS_ENABLED, true),
            httpsUpgradeEnabled = prefs.getBoolean(KEY_HTTPS_UPGRADE, true),
            blockScripts = prefs.getBoolean(KEY_BLOCK_SCRIPTS, false),
            searchEngine = searchEngine,
            themeMode = themeMode,
            textZoom = prefs.getInt(KEY_TEXT_ZOOM, 100)
        )
    }

    /**
     * One-time import of settings provisioned on-device.
     * A provision file placed in app-private filesDir (adion-provision.env)
     * is read into encrypted prefs, then deleted. A fresh provision file
     * intentionally overwrites the keys/models it carries; selecting a
     * provider/key in the app afterwards is unaffected (file is gone).
     */
    fun importProvisionedSettingsIfPresent() {
        val provisionFile = File(appContext.filesDir, "adion-provision.env")
        if (!provisionFile.exists()) return
        try {
            val values = mutableMapOf<String, String>()
            provisionFile.readLines().forEach { rawLine ->
                val line = rawLine.trim()
                if (line.isEmpty() || line.startsWith("#")) return@forEach
                val idx = line.indexOf('=')
                if (idx > 0) {
                    val k = line.substring(0, idx).trim()
                    val v = line.substring(idx + 1).trim().trim('"').trim('\'')
                    if (v.isNotBlank()) values[k] = v
                }
            }
            val editor = prefs.edit()
            fun putKey(provider: LlmProvider, envName: String): Boolean {
                val v = values[envName].orEmpty().trim()
                if (v.isNotBlank()) {
                    editor.putString("api_key_${provider.name}", v)
                    return true
                }
                return false
            }
            fun putModel(provider: LlmProvider, envName: String): Boolean {
                val v = values[envName].orEmpty().trim()
                if (v.isNotBlank()) {
                    editor.putString("model_${provider.name}", v)
                    return true
                }
                return false
            }
            var changed = false
            changed = putKey(LlmProvider.OPENROUTER, "OPENROUTER_API_KEY") || changed
            changed = putModel(LlmProvider.OPENROUTER, "OPENROUTER_MODEL") || changed
            changed = putKey(LlmProvider.MERCURY, "MERCURY_API_KEY") || changed
            changed = putModel(LlmProvider.MERCURY, "MERCURY_MODEL") || changed
            changed = putKey(LlmProvider.GROQ, "GROQ_API_KEY") || changed
            changed = putModel(LlmProvider.GROQ, "GROQ_MODEL") || changed
            changed = putKey(LlmProvider.OPENAI, "OPENAI_API_KEY") || changed
            changed = putKey(LlmProvider.ANTHROPIC, "ANTHROPIC_API_KEY") || changed
            changed = putModel(LlmProvider.ANTHROPIC, "ANTHROPIC_MODEL") || changed
            val wantedProvider = values["ADION_ACTIVE_PROVIDER"].orEmpty().trim().uppercase()
            if (wantedProvider.isNotBlank()) {
                val prov = runCatching { LlmProvider.valueOf(wantedProvider) }.getOrNull()
                if (prov != null) {
                    editor.putString(KEY_PROVIDER, prov.name)
                    changed = true
                }
            }
            if (changed) {
                editor.apply()
                _settings.value = loadSettings()
            }
        } catch (_: Exception) {
            // Ignore a malformed provision file; it is still deleted below.
        } finally {
            runCatching { provisionFile.delete() }
        }
    }

    fun updateProvider(provider: LlmProvider) {
        prefs.edit().putString(KEY_PROVIDER, provider.name).apply()
        _settings.value = _settings.value.copy(activeProvider = provider)
    }

    fun updateApiKey(provider: LlmProvider, apiKey: String) {
        prefs.edit().putString("api_key_${provider.name}", apiKey.trim()).apply()
        val updated = _settings.value.apiKeys.toMutableMap().apply { put(provider, apiKey.trim()) }
        _settings.value = _settings.value.copy(apiKeys = updated)
    }

    fun updateModel(provider: LlmProvider, model: String) {
        prefs.edit().putString("model_${provider.name}", model.trim()).apply()
        val updated = _settings.value.models.toMutableMap().apply { put(provider, model.trim()) }
        _settings.value = _settings.value.copy(models = updated)
    }

    fun updateCustomBaseUrl(baseUrl: String) {
        prefs.edit().putString(KEY_CUSTOM_BASE_URL, baseUrl.trim()).apply()
        _settings.value = _settings.value.copy(customBaseUrl = baseUrl.trim())
    }

    fun setShieldsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_SHIELDS_ENABLED, enabled).apply()
        _settings.value = _settings.value.copy(shieldsEnabled = enabled)
    }

    fun setHttpsUpgradeEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_HTTPS_UPGRADE, enabled).apply()
        _settings.value = _settings.value.copy(httpsUpgradeEnabled = enabled)
    }

    fun setBlockScripts(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_BLOCK_SCRIPTS, enabled).apply()
        _settings.value = _settings.value.copy(blockScripts = enabled)
    }

    fun updateSearchEngine(engine: SearchEngine) {
        prefs.edit().putString(KEY_SEARCH_ENGINE, engine.name).apply()
        _settings.value = _settings.value.copy(searchEngine = engine)
    }

    fun updateThemeMode(mode: ThemeMode) {
        prefs.edit().putString(KEY_THEME, mode.name).apply()
        _settings.value = _settings.value.copy(themeMode = mode)
    }

    fun setTextZoom(zoom: Int) {
        val clamped = zoom.coerceIn(50, 200)
        prefs.edit().putInt(KEY_TEXT_ZOOM, clamped).apply()
        _settings.value = _settings.value.copy(textZoom = clamped)
    }

    fun getTotalBlockedCount(): Int = prefs.getInt(KEY_TOTAL_BLOCKED, 0)

    fun incrementTotalBlockedCount(delta: Int = 1): Int {
        val next = getTotalBlockedCount() + delta
        prefs.edit().putInt(KEY_TOTAL_BLOCKED, next).apply()
        return next
    }

    companion object {
        private const val KEY_PROVIDER = "active_provider"
        private const val KEY_CUSTOM_BASE_URL = "custom_base_url"
        private const val KEY_SHIELDS_ENABLED = "shields_enabled"
        private const val KEY_HTTPS_UPGRADE = "https_upgrade"
        private const val KEY_BLOCK_SCRIPTS = "block_scripts"
        private const val KEY_SEARCH_ENGINE = "search_engine"
        private const val KEY_THEME = "theme_mode"
        private const val KEY_TOTAL_BLOCKED = "total_blocked_count"
        private const val KEY_TEXT_ZOOM = "text_zoom"
    }
}
