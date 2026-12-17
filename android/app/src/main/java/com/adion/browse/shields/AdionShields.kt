package com.adion.browse.shields

import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream

object AdionShields {

    private val blockedDomains: HashSet<String> = hashSetOf(
        // Google Ads & Analytics
        "doubleclick.net",
        "googlesyndication.com",
        "googleadservices.com",
        "google-analytics.com",
        "googletagmanager.com",
        "googletagservices.com",
        "adservice.google.com",
        "pagead2.googlesyndication.com",
        "tpc.googlesyndication.com",
        "ampproject.org",
        // Meta / Social Trackers
        "connect.facebook.net",
        "pixel.facebook.com",
        "an.facebook.com",
        "ads-twitter.com",
        "analytics.twitter.com",
        "ads.linkedin.com",
        "px.ads.linkedin.com",
        "analytics.tiktok.com",
        "ads.tiktok.com",
        // Ad Networks & Exchanges
        "amazon-adsystem.com",
        "adnxs.com",
        "adsrvr.org",
        "rubiconproject.com",
        "pubmatic.com",
        "openx.net",
        "casalemedia.com",
        "criteo.com",
        "criteo.net",
        "taboola.com",
        "outbrain.com",
        "mgid.com",
        "revcontent.com",
        "media.net",
        "ads.yahoo.com",
        "advertising.com",
        "bidswitch.net",
        "smartadserver.com",
        "sharethrough.com",
        "teads.tv",
        "triplelift.com",
        "indexexchange.com",
        "33across.com",
        "yieldmo.com",
        "lijit.com",
        "sovrn.com",
        "contextweb.com",
        "moatads.com",
        "serving-sys.com",
        "adform.net",
        "adroll.com",
        "quantserve.com",
        "scorecardresearch.com",
        "krxd.net",
        "bluekai.com",
        "demdex.net",
        "omtrdc.net",
        // Telemetry & Session Replay
        "hotjar.com",
        "static.hotjar.com",
        "fullstory.com",
        "mixpanel.com",
        "api.mixpanel.com",
        "segment.io",
        "cdn.segment.com",
        "amplitude.com",
        "api.amplitude.com",
        "heapanalytics.com",
        "chartbeat.com",
        "static.chartbeat.com",
        "appsflyer.com",
        "adjust.com",
        "branch.io",
        "newrelic.com",
        "js-agent.newrelic.com",
        "bam.nr-data.net",
        "mouseflow.com",
        "crazyegg.com",
        "clarity.ms",
        "bat.bing.com",
        "mc.yandex.ru"
    )

    private val blockedPathKeywords: List<String> = listOf(
        "/pagead/",
        "/adserver/",
        "/ads/ga-audiences",
        "googlesyndication.com/pagead",
        "/pixel/tracking",
        "/collect?v="
    )

    fun shouldBlock(requestUrl: String, pageHost: String?): Boolean {
        val uri = runCatching { Uri.parse(requestUrl) }.getOrNull() ?: return false
        val host = uri.host?.lowercase() ?: return false

        // Never block same-origin host directly
        if (pageHost != null && host == pageHost.lowercase()) {
            return false
        }

        if (isHostBlocked(host)) return true

        val lowerUrl = requestUrl.lowercase()
        return blockedPathKeywords.any { lowerUrl.contains(it) }
    }

    fun isHostBlocked(host: String): Boolean {
        val cleanHost = host.lowercase().trimEnd('.')
        if (cleanHost in blockedDomains) return true

        var idx = cleanHost.indexOf('.')
        while (idx != -1 && idx < cleanHost.length - 1) {
            val parent = cleanHost.substring(idx + 1)
            if (parent in blockedDomains) return true
            idx = cleanHost.indexOf('.', idx + 1)
        }
        return false
    }

    fun emptyBlockedResponse(): WebResourceResponse {
        return WebResourceResponse(
            "text/plain",
            "utf-8",
            ByteArrayInputStream(ByteArray(0))
        )
    }

    fun maybeUpgradeHttps(url: String, upgradeEnabled: Boolean): String {
        if (!upgradeEnabled) return url
        if (!url.startsWith("http://", ignoreCase = true)) return url
        val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return url
        val host = uri.host?.lowercase() ?: return url
        // Keep localhost and private LAN IPs on HTTP so local dev/Ollama works
        if (host == "localhost" ||
            host == "127.0.0.1" ||
            host == "10.0.2.2" ||
            host.startsWith("192.168.") ||
            host.startsWith("10.")
        ) {
            return url
        }
        return "https://" + url.substring(7)
    }
}
