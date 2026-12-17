package com.adion.browse.agent

data class DomElementInfo(
    val adionId: String,
    val tag: String,
    val role: String,
    val type: String,
    val text: String,
    val ariaLabel: String,
    val placeholder: String,
    val title: String,
    val href: String,
    val contextText: String,
    val x: Float,
    val y: Float,
    val width: Float,
    val height: Float
)

object TokenMatcher {

    private val stopWords = setOf(
        "the", "a", "an", "to", "of", "in", "on", "for", "and", "or", "with",
        "click", "tap", "open", "press", "select", "button", "link", "field", "box"
    )

    fun tokenize(input: String): List<String> {
        return input.lowercase()
            .split(Regex("[^a-z0-9]+"))
            .filter { it.length >= 2 && it !in stopWords }
            .distinct()
    }

    fun scoreElement(query: String, el: DomElementInfo): Double {
        val rawQuery = query.trim().lowercase()
        if (rawQuery.isEmpty()) return 0.0

        val primaryText = listOf(el.ariaLabel, el.text, el.placeholder, el.title)
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .lowercase()
        val secondaryText = listOf(el.href, el.contextText, el.role, el.tag)
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .lowercase()

        var score = 0.0
        if (primaryText == rawQuery) score += 1.5
        else if (primaryText.contains(rawQuery)) score += 0.9

        val tokens = tokenize(rawQuery)
        if (tokens.isEmpty()) return score

        var primaryHits = 0
        var secondaryHits = 0
        for (token in tokens) {
            when {
                primaryText.contains(token) -> primaryHits++
                secondaryText.contains(token) -> secondaryHits++
            }
        }

        val coverage = (primaryHits * 1.0 + secondaryHits * 0.5) / tokens.size.toDouble()
        score += coverage
        return score
    }

    fun findBestMatch(
        query: String,
        elements: List<DomElementInfo>,
        preferInputs: Boolean = false
    ): DomElementInfo? {
        if (elements.isEmpty()) return null
        val scored = elements.map { el ->
            var s = scoreElement(query, el)
            if (preferInputs && (el.tag == "input" || el.tag == "textarea" || el.role == "textbox")) {
                s += 0.25
            }
            el to s
        }.maxByOrNull { it.second } ?: return null

        return if (scored.second >= 0.35) scored.first else null
    }
}
