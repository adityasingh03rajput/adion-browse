package com.adion.browse.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.adion.browse.data.ThemeMode

val AdionOrange = Color(0xFFFF8A3D)
val AdionOrangeDim = Color(0xFFE8660A)
val AdionDarkBg = Color(0xFF0D0E12)
val AdionDarkSurface = Color(0xFF15171D)
val AdionDarkSurfaceHigh = Color(0xFF1E2129)
val AdionLightBg = Color(0xFFF4F5F7)
val AdionLightSurface = Color(0xFFFFFFFF)
val AdionLightSurfaceHigh = Color(0xFFECEEF2)
val AdionGreen = Color(0xFF22C55E)
val AdionRed = Color(0xFFFF5A5F)

private val DarkColorScheme = darkColorScheme(
    primary = AdionOrange,
    onPrimary = Color(0xFF1A0E04),
    primaryContainer = Color(0xFF3D2412),
    onPrimaryContainer = Color(0xFFFFD9BF),
    secondary = Color(0xFF9AA4B2),
    onSecondary = Color(0xFF0D0E12),
    secondaryContainer = Color(0xFF262A33),
    onSecondaryContainer = Color(0xFFE6E9EF),
    background = AdionDarkBg,
    onBackground = Color(0xFFF2F4F7),
    surface = AdionDarkSurface,
    onSurface = Color(0xFFF2F4F7),
    surfaceVariant = AdionDarkSurfaceHigh,
    onSurfaceVariant = Color(0xFF9AA4B2),
    outline = Color(0xFF2B2F3A),
    error = AdionRed,
    onError = Color.White
)

private val LightColorScheme = lightColorScheme(
    primary = AdionOrangeDim,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFE7D6),
    onPrimaryContainer = Color(0xFF4A2200),
    secondary = Color(0xFF5B6472),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE4E7EC),
    onSecondaryContainer = Color(0xFF14171C),
    background = AdionLightBg,
    onBackground = Color(0xFF14171C),
    surface = AdionLightSurface,
    onSurface = Color(0xFF14171C),
    surfaceVariant = AdionLightSurfaceHigh,
    onSurfaceVariant = Color(0xFF5B6472),
    outline = Color(0xFFD5DAE1),
    error = Color(0xFFDC2626),
    onError = Color.White
)

private val AdionTypography = Typography(
    headlineSmall = TextStyle(
        fontSize = 24.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.4).sp
    ),
    titleLarge = TextStyle(
        fontSize = 21.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.3).sp
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        fontWeight = FontWeight.SemiBold
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelLarge = TextStyle(
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        fontWeight = FontWeight.Medium
    ),
    labelSmall = TextStyle(
        fontSize = 11.sp,
        fontWeight = FontWeight.Medium
    )
)

private val AdionShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

@Composable
fun isAdionDark(themeMode: ThemeMode): Boolean = when (themeMode) {
    ThemeMode.DARK -> true
    ThemeMode.LIGHT -> false
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
}

@Composable
fun AdionBrowseTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    content: @Composable () -> Unit
) {
    val darkTheme = isAdionDark(themeMode)
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme,
        typography = AdionTypography,
        shapes = AdionShapes,
        content = content
    )
}
