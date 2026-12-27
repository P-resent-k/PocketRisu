package app.pocketrisu.fold.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.DesktopWindows
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.pocketrisu.fold.R
import app.pocketrisu.fold.model.RisuUiState
import app.pocketrisu.fold.ui.theme.CoolIndigo
import app.pocketrisu.fold.ui.theme.CoolIndigoBright
import app.pocketrisu.fold.ui.theme.CoolIndigoContainer
import app.pocketrisu.fold.ui.theme.GlassBorder
import app.pocketrisu.fold.ui.theme.GlassBorderHighlight
import app.pocketrisu.fold.ui.theme.GlassSurface
import app.pocketrisu.fold.ui.theme.GlassSurfaceElevated
import app.pocketrisu.fold.ui.theme.GlassSurfaceVariant
import app.pocketrisu.fold.ui.theme.IceCyan
import app.pocketrisu.fold.ui.theme.ObsidianDeep
import app.pocketrisu.fold.ui.theme.OnObsidianMuted
import app.pocketrisu.fold.ui.theme.OnObsidianPrimary
import app.pocketrisu.fold.ui.theme.OnObsidianSecondary

@Composable
fun FoldIconicEdgeHandle(
    uiState: RisuUiState,
    onRightEdge: Boolean,
    containerHeightPx: Float,
    verticalFraction: Float,
    onVerticalFractionChange: (Float) -> Unit,
    onOpenDock: () -> Unit,
    modifier: Modifier = Modifier
) {
    val label = stringResource(R.string.rail_toggle_expand)
    val density = LocalDensity.current
    val swipeThresholdPx = with(density) { 28.dp.toPx() }
    var dragFraction by remember(verticalFraction) { mutableFloatStateOf(verticalFraction) }
    var accumulatedHorizontalPx by remember { mutableFloatStateOf(0f) }

    val handleShape = if (onRightEdge) {
        RoundedCornerShape(topStart = 16.dp, bottomStart = 16.dp)
    } else {
        RoundedCornerShape(topEnd = 16.dp, bottomEnd = 16.dp)
    }

    Box(
        modifier = modifier
            .size(width = 48.dp, height = 84.dp)
            .pointerInput(onRightEdge, containerHeightPx) {
                detectDragGestures(
                    onDragStart = { accumulatedHorizontalPx = 0f },
                    onDragEnd = {
                        val swipedInward = if (onRightEdge) {
                            accumulatedHorizontalPx < -swipeThresholdPx
                        } else {
                            accumulatedHorizontalPx > swipeThresholdPx
                        }
                        if (swipedInward) {
                            onOpenDock()
                        } else {
                            onVerticalFractionChange(dragFraction)
                        }
                        accumulatedHorizontalPx = 0f
                    },
                    onDragCancel = { accumulatedHorizontalPx = 0f },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        accumulatedHorizontalPx += dragAmount.x
                        if (containerHeightPx > 1f) {
                            val next = (dragFraction + dragAmount.y / containerHeightPx)
                                .coerceIn(0.14f, 0.88f)
                            dragFraction = next
                            onVerticalFractionChange(next)
                        }
                    }
                )
            }
            .clickable(role = Role.Button, onClick = onOpenDock)
            .semantics { contentDescription = label }
            .testTag("fold_rail_toggle_button"),
        contentAlignment = if (onRightEdge) Alignment.CenterEnd else Alignment.CenterStart
    ) {
        Column(
            modifier = Modifier
                .width(18.dp)
                .height(70.dp)
                .clip(handleShape)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            GlassSurfaceElevated.copy(alpha = 0.84f),
                            CoolIndigoContainer.copy(alpha = 0.72f),
                            GlassSurfaceElevated.copy(alpha = 0.84f)
                        )
                    )
                )
                .border(
                    width = 1.dp,
                    brush = Brush.verticalGradient(
                        colors = listOf(
                            CoolIndigoBright.copy(alpha = 0.65f),
                            IceCyan.copy(alpha = 0.75f),
                            CoolIndigoBright.copy(alpha = 0.55f)
                        )
                    ),
                    shape = handleShape
                )
                .padding(vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            LivePulseDot(status = uiState.liveStatus)

            Box(
                modifier = Modifier
                    .width(3.dp)
                    .height(26.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(Brush.verticalGradient(listOf(CoolIndigoBright, IceCyan)))
            )
        }
    }
}

@Composable
fun FoldFloatingGlassDock(
    visible: Boolean,
    uiState: RisuUiState,
    onRightEdge: Boolean,
    onDismiss: () -> Unit,
    onSwapEdge: () -> Unit,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onReload: () -> Unit,
    onHome: () -> Unit,
    onToggleKeepAlive: (Boolean) -> Unit,
    onToggleDesktopMode: (Boolean) -> Unit,
    onOpenSettings: () -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onOpenNowBarSettings: () -> Unit,
    onTestNowBar: () -> Unit,
    onClearAlerts: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(modifier = modifier.fillMaxSize()) {
        AnimatedVisibility(
            visible = visible,
            enter = fadeIn(),
            exit = fadeOut()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianDeep.copy(alpha = 0.46f))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onDismiss
                    )
                    .testTag("fold_dock_scrim")
            )
        }

        AnimatedVisibility(
            visible = visible,
            enter = slideInHorizontally(
                animationSpec = spring(
                    dampingRatio = 0.82f,
                    stiffness = Spring.StiffnessMediumLow
                ),
                initialOffsetX = { fullWidth -> if (onRightEdge) fullWidth else -fullWidth }
            ) + fadeIn(),
            exit = slideOutHorizontally(
                animationSpec = spring(
                    dampingRatio = 0.9f,
                    stiffness = Spring.StiffnessMedium
                ),
                targetOffsetX = { fullWidth -> if (onRightEdge) fullWidth else -fullWidth }
            ) + fadeOut(),
            modifier = Modifier.align(if (onRightEdge) Alignment.CenterEnd else Alignment.CenterStart)
        ) {
            val sideInset = if (onRightEdge) {
                WindowInsetsSides.Vertical + WindowInsetsSides.End
            } else {
                WindowInsetsSides.Vertical + WindowInsetsSides.Start
            }

            val dockBrush = Brush.verticalGradient(
                colors = listOf(
                    GlassSurface.copy(alpha = 0.96f),
                    ObsidianDeep.copy(alpha = 0.96f),
                    GlassSurface.copy(alpha = 0.95f)
                )
            )

            Box(
                modifier = Modifier
                    .windowInsetsPadding(WindowInsets.systemBars.only(sideInset))
                    .padding(12.dp)
                    .width(272.dp)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(24.dp))
                    .background(dockBrush)
                    .border(
                        width = 1.dp,
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                CoolIndigoBright.copy(alpha = 0.55f),
                                GlassBorderHighlight.copy(alpha = 0.65f),
                                IceCyan.copy(alpha = 0.45f)
                            )
                        ),
                        shape = RoundedCornerShape(24.dp)
                    )
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 14.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        IconicFoldToggleButton(
                            isExpanded = true,
                            onClick = onDismiss
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = stringResource(R.string.app_name),
                                style = MaterialTheme.typography.titleMedium,
                                color = OnObsidianPrimary
                            )
                            Surface(
                                color = CoolIndigoContainer.copy(alpha = 0.7f),
                                shape = RoundedCornerShape(6.dp)
                            ) {
                                Text(
                                    text = stringResource(R.string.mode_unfolded_4_3),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = IceCyan,
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                )
                            }
                        }
                        IconButton(
                            onClick = onSwapEdge,
                            modifier = Modifier
                                .size(48.dp)
                                .testTag("dock_swap_edge_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.SwapHoriz,
                                contentDescription = stringResource(R.string.action_swap_handle_side),
                                tint = IceCyan
                            )
                        }
                    }

                    DarkGlassLiveStatusCard(
                        uiState = uiState,
                        onToggleKeepAlive = onToggleKeepAlive,
                        onRequestNotificationPermission = onRequestNotificationPermission,
                        onOpenNowBarSettings = onOpenNowBarSettings
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(GlassSurfaceElevated.copy(alpha = 0.85f))
                            .border(1.dp, GlassBorder, RoundedCornerShape(14.dp))
                            .padding(horizontal = 4.dp, vertical = 2.dp),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(
                            onClick = { onBack(); onDismiss() },
                            enabled = uiState.canGoBack,
                            modifier = Modifier.size(48.dp).testTag("rail_exp_back_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.action_back),
                                tint = if (uiState.canGoBack) OnObsidianPrimary else OnObsidianMuted
                            )
                        }
                        IconButton(
                            onClick = { onForward(); onDismiss() },
                            enabled = uiState.canGoForward,
                            modifier = Modifier.size(48.dp).testTag("rail_exp_forward_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                                contentDescription = stringResource(R.string.action_forward),
                                tint = if (uiState.canGoForward) OnObsidianPrimary else OnObsidianMuted
                            )
                        }
                        IconButton(
                            onClick = { onReload(); onDismiss() },
                            modifier = Modifier.size(48.dp).testTag("rail_exp_reload_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = stringResource(R.string.action_reload),
                                tint = OnObsidianPrimary
                            )
                        }
                        IconButton(
                            onClick = { onHome(); onDismiss() },
                            modifier = Modifier.size(48.dp).testTag("rail_exp_home_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Home,
                                contentDescription = stringResource(R.string.action_home),
                                tint = CoolIndigoBright
                            )
                        }
                    }

                    RecentReplyAlertsSection(
                        alerts = uiState.recentAlerts,
                        onClear = onClearAlerts,
                        onAlertTap = onDismiss
                    )

                    Spacer(modifier = Modifier.weight(1f, fill = false))

                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        RailActionTile(
                            icon = Icons.Rounded.DesktopWindows,
                            label = stringResource(R.string.setting_desktop_ua_title),
                            active = uiState.preferences.desktopModeEnabled,
                            testTag = "rail_desktop_mode_tile",
                            onClick = { onToggleDesktopMode(!uiState.preferences.desktopModeEnabled) }
                        )
                        RailActionTile(
                            icon = Icons.Rounded.NotificationsActive,
                            label = stringResource(R.string.test_nowbar_alert),
                            active = false,
                            testTag = "rail_test_nowbar_tile",
                            onClick = onTestNowBar
                        )
                        RailActionTile(
                            icon = Icons.Rounded.Settings,
                            label = stringResource(R.string.action_settings),
                            active = false,
                            testTag = "rail_exp_settings_tile",
                            onClick = {
                                onDismiss()
                                onOpenSettings()
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun IconicFoldToggleButton(
    isExpanded: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val openFactor by animateFloatAsState(
        targetValue = if (isExpanded) 1f else 0f,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 380f),
        label = "iconic_fold_angle"
    )
    val toggleLabel = if (isExpanded) {
        stringResource(R.string.rail_toggle_collapse)
    } else {
        stringResource(R.string.rail_toggle_expand)
    }

    Box(
        modifier = modifier
            .size(48.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(
                Brush.linearGradient(
                    colors = listOf(
                        CoolIndigoContainer.copy(alpha = 0.85f),
                        GlassSurfaceElevated.copy(alpha = 0.95f)
                    )
                )
            )
            .border(
                width = 1.dp,
                brush = Brush.linearGradient(
                    colors = listOf(
                        CoolIndigoBright.copy(alpha = 0.75f),
                        IceCyan.copy(alpha = 0.55f)
                    )
                ),
                shape = RoundedCornerShape(15.dp)
            )
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = toggleLabel }
            .testTag("fold_dock_collapse_button"),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.size(24.dp)) {
            val w = size.width
            val h = size.height
            val cx = w * 0.5f
            val cy = h * 0.5f

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        IceCyan.copy(alpha = 0.42f),
                        CoolIndigo.copy(alpha = 0.12f),
                        Color.Transparent
                    ),
                    center = Offset(cx, cy),
                    radius = w * 0.48f
                ),
                radius = w * 0.48f,
                center = Offset(cx, cy)
            )

            val wingSpread = w * (0.29f + 0.12f * openFactor)
            val creaseIndent = h * (0.14f - 0.06f * openFactor)
            val topY = h * 0.16f
            val bottomY = h * 0.84f

            val leftWing = Path().apply {
                moveTo(cx - wingSpread, topY)
                lineTo(cx - w * 0.05f, topY + creaseIndent)
                lineTo(cx - w * 0.05f, bottomY)
                lineTo(cx - wingSpread, bottomY - creaseIndent)
                close()
            }

            val rightWing = Path().apply {
                moveTo(cx + wingSpread, topY)
                lineTo(cx + w * 0.05f, topY + creaseIndent)
                lineTo(cx + w * 0.05f, bottomY)
                lineTo(cx + wingSpread, bottomY - creaseIndent)
                close()
            }

            drawPath(leftWing, color = CoolIndigo.copy(alpha = 0.35f + 0.15f * openFactor))
            drawPath(rightWing, color = IceCyan.copy(alpha = 0.25f + 0.18f * openFactor))

            val stroke = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            drawPath(leftWing, color = CoolIndigoBright, style = stroke)
            drawPath(rightWing, color = IceCyan, style = stroke)

            val arrowXOffset = (if (isExpanded) -1.5f else 1.5f) * (w * 0.04f)
            drawLine(
                color = OnObsidianPrimary,
                start = Offset(cx + arrowXOffset, cy - h * 0.13f),
                end = Offset(cx + arrowXOffset, cy + h * 0.13f),
                strokeWidth = 1.7.dp.toPx(),
                cap = StrokeCap.Round
            )
        }
    }
}

@Composable
private fun RailActionTile(
    icon: ImageVector,
    label: String,
    active: Boolean,
    testTag: String,
    onClick: () -> Unit
) {
    val containerColor = if (active) CoolIndigoContainer.copy(alpha = 0.8f) else GlassSurfaceVariant.copy(alpha = 0.65f)
    val borderColor = if (active) CoolIndigo.copy(alpha = 0.75f) else GlassBorder
    val contentTint = if (active) IceCyan else OnObsidianPrimary

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(containerColor)
            .border(1.dp, borderColor, RoundedCornerShape(14.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = contentTint,
            modifier = Modifier.size(18.dp)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = contentTint,
            modifier = Modifier.weight(1f)
        )
    }
}
