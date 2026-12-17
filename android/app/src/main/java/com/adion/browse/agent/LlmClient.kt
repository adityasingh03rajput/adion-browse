package com.adion.browse.agent

import com.adion.browse.data.AppSettings
import com.adion.browse.data.LlmProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class LlmMessage(
    val role: String, // "system", "user", "assistant"
    val content: String
)

class LlmClient(
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun complete(
        settings: AppSettings,
        messages: List<LlmMessage>
    ): Result<String> = withContext(Dispatchers.IO) {
        val provider = settings.activeProvider
        val apiKey = settings.currentApiKey()
        val model = settings.currentModel()
        val baseUrl = settings.currentBaseUrl().trimEnd('/')

        if (provider != LlmProvider.CUSTOM && apiKey.isBlank()) {
            return@withContext Result.failure(
                IllegalStateException("Missing API key for ${provider.displayName}. Open Settings to configure your key.")
            )
        }

        try {
            when (provider) {
                LlmProvider.GROQ, LlmProvider.OPENAI, LlmProvider.CUSTOM, LlmProvider.OPENROUTER, LlmProvider.MERCURY -> {
                    callOpenAiCompatible(baseUrl, apiKey, model, messages)
                }
                LlmProvider.GEMINI -> {
                    callGemini(baseUrl, apiKey, model, messages)
                }
                LlmProvider.ANTHROPIC -> {
                    callAnthropic(baseUrl, apiKey, model, messages)
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    private fun callOpenAiCompatible(
        baseUrl: String,
        apiKey: String,
        model: String,
        messages: List<LlmMessage>
    ): Result<String> {
        val msgArray = JSONArray()
        messages.forEach { m ->
            msgArray.put(JSONObject().apply {
                put("role", m.role)
                put("content", m.content)
            })
        }

        val payload = JSONObject().apply {
            put("model", model)
            put("messages", msgArray)
            put("temperature", 0.2)
            put("max_tokens", 3000)
        }

        val reqBuilder = Request.Builder()
            .url("$baseUrl/chat/completions")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .header("Content-Type", "application/json")

        if (apiKey.isNotBlank()) {
            reqBuilder.header("Authorization", "Bearer $apiKey")
        }

        httpClient.newCall(reqBuilder.build()).execute().use { resp ->
            val bodyStr = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                return Result.failure(IllegalStateException("HTTP ${resp.code}: ${extractErrorMessage(bodyStr)}"))
            }
            val json = JSONObject(bodyStr)
            val content = json.optJSONArray("choices")
                ?.optJSONObject(0)
                ?.optJSONObject("message")
                ?.optString("content")
                .orEmpty()
            return if (content.isNotBlank()) {
                Result.success(content)
            } else {
                Result.failure(IllegalStateException("Empty response from model $model"))
            }
        }
    }

    private fun callGemini(
        baseUrl: String,
        apiKey: String,
        model: String,
        messages: List<LlmMessage>
    ): Result<String> {
        val systemText = messages.filter { it.role == "system" }.joinToString("\n\n") { it.content }
        val contents = JSONArray()
        messages.filter { it.role != "system" }.forEach { m ->
            val role = if (m.role == "assistant") "model" else "user"
            contents.put(JSONObject().apply {
                put("role", role)
                put("parts", JSONArray().put(JSONObject().put("text", m.content)))
            })
        }

        val payload = JSONObject().apply {
            if (systemText.isNotBlank()) {
                put("systemInstruction", JSONObject().apply {
                    put("parts", JSONArray().put(JSONObject().put("text", systemText)))
                })
            }
            put("contents", contents)
            put("generationConfig", JSONObject().apply {
                put("temperature", 0.2)
                put("maxOutputTokens", 1200)
            })
        }

        val url = "$baseUrl/models/$model:generateContent?key=$apiKey"
        val req = Request.Builder()
            .url(url)
            .post(payload.toString().toRequestBody(jsonMediaType))
            .header("Content-Type", "application/json")
            .build()

        httpClient.newCall(req).execute().use { resp ->
            val bodyStr = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                return Result.failure(IllegalStateException("Gemini HTTP ${resp.code}: ${extractErrorMessage(bodyStr)}"))
            }
            val json = JSONObject(bodyStr)
            val text = json.optJSONArray("candidates")
                ?.optJSONObject(0)
                ?.optJSONObject("content")
                ?.optJSONArray("parts")
                ?.optJSONObject(0)
                ?.optString("text")
                .orEmpty()
            return if (text.isNotBlank()) {
                Result.success(text)
            } else {
                Result.failure(IllegalStateException("Empty response from Gemini"))
            }
        }
    }

    private fun callAnthropic(
        baseUrl: String,
        apiKey: String,
        model: String,
        messages: List<LlmMessage>
    ): Result<String> {
        val systemText = messages.filter { it.role == "system" }.joinToString("\n\n") { it.content }
        val msgArray = JSONArray()
        messages.filter { it.role != "system" }.forEach { m ->
            msgArray.put(JSONObject().apply {
                put("role", if (m.role == "assistant") "assistant" else "user")
                put("content", m.content)
            })
        }

        val payload = JSONObject().apply {
            put("model", model)
            put("max_tokens", 1200)
            if (systemText.isNotBlank()) {
                put("system", systemText)
            }
            put("messages", msgArray)
        }

        val req = Request.Builder()
            .url("$baseUrl/messages")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .header("x-api-key", apiKey)
            .header("anthropic-version", "2023-06-01")
            .header("Content-Type", "application/json")
            .build()

        httpClient.newCall(req).execute().use { resp ->
            val bodyStr = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                return Result.failure(IllegalStateException("Anthropic HTTP ${resp.code}: ${extractErrorMessage(bodyStr)}"))
            }
            val json = JSONObject(bodyStr)
            val text = json.optJSONArray("content")
                ?.optJSONObject(0)
                ?.optString("text")
                .orEmpty()
            return if (text.isNotBlank()) {
                Result.success(text)
            } else {
                Result.failure(IllegalStateException("Empty response from Claude"))
            }
        }
    }

    private fun extractErrorMessage(body: String): String {
        return try {
            val json = JSONObject(body)
            json.optJSONObject("error")?.optString("message")
                ?.takeIf { it.isNotBlank() }
                ?: body.take(200)
        } catch (_: Exception) {
            body.take(200)
        }
    }
}
