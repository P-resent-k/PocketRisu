package app.pocketrisu.fold.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp

private val DarkGlassColorScheme = darkColorScheme(
    primary = CoolIndigo,
    onPrimary = OnObsidianPrimary,
    primaryContainer = CoolIndigoContainer,
    onPrimaryContainer = CoolIndigoBright,
    secondary = IceCyan,
    onSecondary = OnIceCyan,
    secondaryContainer = IceCyanContainer,
    onSecondaryContainer = IceCyan,
    tertiary = StatusEmerald,
    onTertiary = ObsidianDeep,
    background = ObsidianCanvas,
    onBackground = OnObsidianPrimary,
    surface = GlassSurface,
    onSurface = OnObsidianPrimary,
    surfaceVariant = GlassSurfaceVariant,
    onSurfaceVariant = OnObsidianSecondary,
    surfaceContainerLowest = ObsidianDeep,
    surfaceContainerLow = GlassSurface,
    surfaceContainer = GlassSurfaceElevated,
    surfaceContainerHigh = GlassSurfaceVariant,
    outline = GlassBorder,
    outlineVariant = GlassBorderHighlight,
    error = StatusRose,
    onError = ObsidianDeep,
    errorContainer = StatusRoseContainer,
    onErrorContainer = StatusRose
)

private val RisuFoldShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(30.dp)
)

@Composable
fun RisuFoldTheme(
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = DarkGlassColorScheme,
        typography = RisuFoldTypography,
        shapes = RisuFoldShapes,
        content = content
    )
}
