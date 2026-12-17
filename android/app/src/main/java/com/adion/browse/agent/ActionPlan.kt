package com.adion.browse.agent

import org.json.JSONArray
import org.json.JSONObject

sealed class AgentAction {
    data class Navigate(val url: String) : AgentAction()
    data class Click(val target: String) : AgentAction()
    data class InputText(val target: String, val text: String, val submit: Boolean = false) : AgentAction()
    data class Scroll(val direction: String, val amount: Int = 500) : AgentAction()
    data object Back : AgentAction()
    data object Forward : AgentAction()
    data object Reload : AgentAction()
    data class NewTab(val url: String? = null) : AgentAction()
    data object CloseTab : AgentAction()
    data object ExtractPage : AgentAction()
    data class Answer(val text: String) : AgentAction()
}

data class AgentPlanResponse(
    val thought: String,
    val actions: List<AgentAction>,
    val finalAnswer: String? = null
)

object ActionPlanParser {

    fun parse(rawText: String): AgentPlanResponse {
        val jsonStr = extractJsonObject(rawText)
        if (jsonStr == null) {
            return AgentPlanResponse(
                thought = "",
                actions = listOf(AgentAction.Answer(rawText.trim())),
                finalAnswer = rawText.trim()
            )
        }

        return try {
            val root = JSONObject(jsonStr)
            val thought = root.optString("thought", "")
            val answer = root.optString("answer", "").takeIf { it.isNotBlank() }
            val parsedActions = mutableListOf<AgentAction>()

            val actionsArray = root.optJSONArray("actions")
            if (actionsArray != null) {
                for (i in 0 until actionsArray.length()) {
                    val item = actionsArray.optJSONObject(i) ?: continue
                    parseSingleAction(item)?.let { parsedActions.add(it) }
                }
            } else if (root.has("type") || root.has("action")) {
                parseSingleAction(root)?.let { parsedActions.add(it) }
            }

            if (answer != null && parsedActions.none { it is AgentAction.Answer }) {
                parsedActions.add(AgentAction.Answer(answer))
            }

            if (parsedActions.isEmpty()) {
                val fallback = answer ?: rawText.trim()
                parsedActions.add(AgentAction.Answer(fallback))
            }

            AgentPlanResponse(
                thought = thought,
                actions = parsedActions,
                finalAnswer = answer
            )
        } catch (_: Exception) {
            AgentPlanResponse(
                thought = "",
                actions = listOf(AgentAction.Answer(rawText.trim())),
                finalAnswer = rawText.trim()
            )
        }
    }

    private fun parseSingleAction(obj: JSONObject): AgentAction? {
        val type = obj.optString("type", obj.optString("action", "")).uppercase().trim()
        return when (type) {
            "NAVIGATE", "OPEN_URL", "GOTO" -> {
                val url = obj.optString("url", obj.optString("target", "")).trim()
                if (url.isNotEmpty()) AgentAction.Navigate(url) else null
            }
            "CLICK", "CLICK_SELECTOR", "TAP" -> {
                val target = obj.optString("target", obj.optString("selector", obj.optString("label", ""))).trim()
                if (target.isNotEmpty()) AgentAction.Click(target) else null
            }
            "INPUT_TEXT", "TYPE", "FILL" -> {
                val target = obj.optString("target", obj.optString("field", "search")).trim()
                val text = obj.optString("text", obj.optString("value", ""))
                val submit = obj.optBoolean("submit", false)
                if (text.isNotEmpty()) AgentAction.InputText(target, text, submit) else null
            }
            "SCROLL" -> {
                val dir = obj.optString("direction", "down").lowercase()
                val amount = obj.optInt("amount", 500)
                AgentAction.Scroll(dir, amount)
            }
            "BACK", "GO_BACK" -> AgentAction.Back
            "FORWARD", "GO_FORWARD" -> AgentAction.Forward
            "RELOAD", "REFRESH" -> AgentAction.Reload
            "NEW_TAB" -> AgentAction.NewTab(obj.optString("url", "").takeIf { it.isNotBlank() })
            "CLOSE_TAB" -> AgentAction.CloseTab
            "EXTRACT_PAGE", "READ_PAGE", "PAGE_ANALYSIS_OR_QA" -> AgentAction.ExtractPage
            "ANSWER", "REPLY", "RESPOND" -> {
                val text = obj.optString("text", obj.optString("answer", obj.optString("message", ""))).trim()
                if (text.isNotEmpty()) AgentAction.Answer(text) else null
            }
            else -> null
        }
    }

    internal fun extractJsonObject(raw: String): String? {
        val trimmed = raw.trim()
        // Strip markdown code fence if present
        val fenceRegex = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE)
        val fenced = fenceRegex.find(trimmed)?.groupValues?.getOrNull(1)?.trim()
        val candidate = fenced ?: trimmed

        val start = candidate.indexOf('{')
        val end = candidate.lastIndexOf('}')
        if (start == -1 || end <= start) return null
        return candidate.substring(start, end + 1)
    }
}
