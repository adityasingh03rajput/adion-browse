import os, sys, shutil

ROOT = os.getcwd()
BASE = os.path.join(ROOT, "app", "src", "main", "java", "com", "adion", "browse")

def fail(msg):
    print("PATCH_FAIL:", msg)
    sys.exit(1)

def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()

def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)

def backup(path):
    bak = path + ".bak-adion"
    if not os.path.exists(bak):
        shutil.copyfile(path, bak)
        print("BACKUP:", os.path.basename(path))

def repl(text, old, new, label):
    if new in text:
        print("ALREADY:", label)
        return text
    n = text.count(old)
    if n < 1:
        fail("marker missing: " + label)
    print("PATCH:", label, "count=", n)
    return text.replace(old, new, 1)

# ---------------- Models.kt ----------------
p = os.path.join(BASE, "data", "Models.kt")
backup(p)
t = read(p)
t = repl(t, '''    CUSTOM(
        displayName = "Custom / Local (OpenAI-Compatible)",''', '''    OPENROUTER(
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
        displayName = "Custom / Local (OpenAI-Compatible)",''', "Models providers OPENROUTER+MERCURY")

free_models_block = '''object OpenRouterFreeModels {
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

enum class SearchEngine'''
t = repl(t, "enum class SearchEngine", free_models_block, "OpenRouterFreeModels list")
write(p, t)

# ---------------- LlmClient.kt ----------------
p = os.path.join(BASE, "agent", "LlmClient.kt")
backup(p)
t = read(p)
t = repl(t, "LlmProvider.GROQ, LlmProvider.OPENAI, LlmProvider.CUSTOM -> {",
         "LlmProvider.GROQ, LlmProvider.OPENAI, LlmProvider.CUSTOM, LlmProvider.OPENROUTER, LlmProvider.MERCURY -> {",
         "LlmClient routing")
if "3000" not in t.split("private fun callGemini")[0]:
    ci = t.find("private fun callOpenAiCompatible")
    if ci < 0:
        fail("callOpenAiCompatible not found")
    mi = t.find('put("max_tokens", 1200)', ci)
    if mi < 0:
        fail("max_tokens marker missing in callOpenAiCompatible")
    t = t[:mi] + 'put("max_tokens", 3000)' + t[mi + len('put("max_tokens", 1200)'):]
    print("PATCH: LlmClient max_tokens 1200->3000 (OpenAI-compatible path)")
else:
    print("ALREADY: LlmClient max_tokens")
write(p, t)

# ---------------- SettingsRepository.kt ----------------
p = os.path.join(BASE, "data", "SettingsRepository.kt")
backup(p)
t = read(p)
t = repl(t, "import kotlinx.coroutines.flow.asStateFlow",
         "import kotlinx.coroutines.flow.asStateFlow\nimport java.io.File",
         "SettingsRepo File import")
t = repl(t, "    private val prefs: SharedPreferences = createEncryptedPrefs(context.applicationContext)",
         "    private val appContext: Context = context.applicationContext\n    private val prefs: SharedPreferences = createEncryptedPrefs(context.applicationContext)",
         "SettingsRepo appContext field")

importer = r'''    /**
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

    fun updateProvider(provider: LlmProvider) {'''
t = repl(t, "    fun updateProvider(provider: LlmProvider) {", importer, "SettingsRepo provision importer")
write(p, t)

# ---------------- AdionApplication.kt ----------------
p = os.path.join(BASE, "AdionApplication.kt")
backup(p)
t = read(p)
t = repl(t, "        settingsRepository = SettingsRepository(this)",
         "        settingsRepository = SettingsRepository(this)\n        settingsRepository.importProvisionedSettingsIfPresent()",
         "AdionApplication importer call")
write(p, t)

# ---------------- MainActivity.kt ----------------
p = os.path.join(BASE, "MainActivity.kt")
backup(p)
t = read(p)
t = repl(t, "import androidx.compose.foundation.layout.heightIn",
         "import androidx.compose.foundation.layout.heightIn\nimport androidx.compose.foundation.layout.imePadding",
         "MainActivity imePadding import")
t = repl(t, "import androidx.compose.material.icons.filled.VisibilityOff",
         "import androidx.compose.material.icons.filled.Visibility\nimport androidx.compose.material.icons.filled.VisibilityOff",
         "MainActivity Visibility import")
t = repl(t, "import androidx.compose.ui.text.input.PasswordVisualTransformation",
         "import androidx.compose.ui.text.input.PasswordVisualTransformation\nimport androidx.compose.ui.text.input.VisualTransformation",
         "MainActivity VisualTransformation import")
t = repl(t, "import com.adion.browse.data.LlmProvider",
         "import com.adion.browse.data.LlmProvider\nimport com.adion.browse.data.OpenRouterFreeModels",
         "MainActivity OpenRouterFreeModels import")

t = repl(t, '''                onClose = { chatOpen = false },
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()''', '''                onClose = { chatOpen = false },
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .imePadding()''', "ChatSheet imePadding")

t = repl(t, '''private fun SettingsPage(vm: AdionViewModel, totalBlocked: Int, onClose: () -> Unit) {
    val settings by vm.settings.collectAsState()
    val provider = settings.activeProvider''', '''private fun SettingsPage(vm: AdionViewModel, totalBlocked: Int, onClose: () -> Unit) {
    val settings by vm.settings.collectAsState()
    val provider = settings.activeProvider
    var showApiKey by remember { mutableStateOf(false) }''', "SettingsPage showApiKey state")

old_apikey_field = '''                    OutlinedTextField(
                        value = settings.apiKeys[provider].orEmpty(),
                        onValueChange = { vm.updateApiKey(provider, it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        label = { Text("API key") },
                        visualTransformation = PasswordVisualTransformation()
                    )'''
new_apikey_field = '''                    OutlinedTextField(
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
                    )'''
t = repl(t, old_apikey_field, new_apikey_field, "SettingsPage API key toggle+disclosure")

old_model_tail = '''                    OutlinedTextField(
                        value = settings.models[provider] ?: provider.defaultModel,
                        onValueChange = { vm.updateModel(provider, it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        label = { Text("Model") }
                    )
                    if (provider == LlmProvider.CUSTOM) {'''
new_model_tail = '''                    OutlinedTextField(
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
                    if (provider == LlmProvider.CUSTOM) {'''
t = repl(t, old_model_tail, new_model_tail, "SettingsPage OpenRouter free preset selector")
write(p, t)

# ---------------- PC .env (local values only) ----------------
env_path = r"D:\Adion Browse\.env"
if not os.path.exists(env_path):
    fail(".env not found at " + env_path)
with open(env_path, encoding="utf-8") as f:
    lines = f.read().splitlines()

def env_get(key):
    for ln in lines:
        s = ln.strip()
        if s.startswith(key + "="):
            return s[len(key) + 1:].strip().strip('"').strip("'")
    return ""

def env_set(key, value):
    prefix = key + "="
    for i, ln in enumerate(lines):
        if ln.strip().startswith(prefix):
            lines[i] = prefix + value
            return
    lines.append(prefix + value)

env_set("AI_PROVIDER", "openrouter")
env_set("OPENROUTER_API_URL", "https://openrouter.ai/api/v1")
if not env_get("OPENROUTER_MODEL"):
    env_set("OPENROUTER_MODEL", "nvidia/nemotron-3.5-super-vl:free")

existing_key = env_get("OPENROUTER_API_KEY")
if existing_key:
    print("ENV: OPENROUTER_API_KEY already present in .env (value not printed, kept)")
else:
    reg_val = ""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            reg_val, _ = winreg.QueryValueEx(k, "OPENROUTER_API_KEY")
            reg_val = str(reg_val)
    except Exception:
        reg_val = ""
    if reg_val:
        env_set("OPENROUTER_API_KEY", reg_val)
        print("ENV: OPENROUTER_API_KEY filled from local Windows user env (value not printed)")
    else:
        env_set("OPENROUTER_API_KEY", "")
        print("ENV: OPENROUTER_API_KEY left blank - paste your key locally into D:\\Adion Browse\\.env")

with open(env_path, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines) + "\n")
print("ENV: .env updated (AI_PROVIDER=openrouter, OPENROUTER_API_URL, OPENROUTER_MODEL); other lines preserved")
print("PATCH_OK")
