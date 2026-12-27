package app.pocketrisu.fold.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.pocketrisu.fold.R
import app.pocketrisu.fold.model.GenerationStage
import app.pocketrisu.fold.model.ReplyAlertItem
import app.pocketrisu.fold.model.RisuUiState
import app.pocketrisu.fold.model.SessionLiveStatus
import app.pocketrisu.fold.ui.theme.CoolIndigo
import app.pocketrisu.fold.ui.theme.CoolIndigoBright
import app.pocketrisu.fold.ui.theme.CoolIndigoContainer
import app.pocketrisu.fold.ui.theme.GlassBorder
import app.pocketrisu.fold.ui.theme.GlassBorderHighlight
import app.pocketrisu.fold.ui.theme.GlassSurfaceElevated
import app.pocketrisu.fold.ui.theme.GlassSurfaceVariant
import app.pocketrisu.fold.ui.theme.IceCyan
import app.pocketrisu.fold.ui.theme.OnObsidianMuted
import app.pocketrisu.fold.ui.theme.OnObsidianPrimary
import app.pocketrisu.fold.ui.theme.OnObsidianSecondary
import app.pocketrisu.fold.ui.theme.StatusAmber
import app.pocketrisu.fold.ui.theme.StatusEmerald
import app.pocketrisu.fold.ui.theme.StatusRose
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun LivePulseDot(
    status: SessionLiveStatus,
    modifier: Modifier = Modifier
) {
    val baseColor by animateColorAsState(
        targetValue = when (status) {
            SessionLiveStatus.CONNECTED -> StatusEmerald
            SessionLiveStatus.GENERATING -> IceCyan
            SessionLiveStatus.REPLY_ARRIVED -> CoolIndigoBright
            SessionLiveStatus.OFFLINE -> StatusRose
            SessionLiveStatus.STANDBY -> OnObsidianMuted
        },
        label = "live_status_color"
    )

    val shouldPulse = status == SessionLiveStatus.CONNECTED ||
        status == SessionLiveStatus.GENERATING ||
        status == SessionLiveStatus.REPLY_ARRIVED

    val infiniteTransition = rememberInfiniteTransition(label = "pulse_transition")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = if (shouldPulse) 0.25f else 0f,
        targetValue = if (shouldPulse) 0.85f else 0f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = if (status == SessionLiveStatus.GENERATING) 700 else 1500,
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse_alpha"
    )

    Box(
        modifier = modifier.size(14.dp),
        contentAlignment = Alignment.Center
    ) {
        if (shouldPulse) {
            Box(
                modifier = Modifier
                    .size(14.dp)
                    .clip(CircleShape)
                    .background(baseColor.copy(alpha = pulseAlpha * 0.45f))
            )
        }
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(CircleShape)
                .background(baseColor)
        )
    }
}

@Composable
fun DarkGlassLiveStatusCard(
    uiState: RisuUiState,
    onToggleKeepAlive: (Boolean) -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onOpenNowBarSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    val stage = uiState.generationStage
    val statusLabel = when {
        stage == GenerationStage.AUXILIARY_MODELS -> {
            val auxInfo = if (uiState.auxTotalCount > 0) {
                " (${uiState.auxCompletedCount}/${uiState.auxTotalCount})"
            } else ""
            "${stage.labelKo}$auxInfo"
        }
        stage.isActiveTurn -> {
            val sec = uiState.streamElapsedSeconds
            if (sec > 0) "${stage.labelKo} · ${sec}s" else stage.labelKo
        }
        uiState.liveStatus == SessionLiveStatus.CONNECTED -> stringResource(R.string.status_connected)
        uiState.liveStatus == SessionLiveStatus.REPLY_ARRIVED -> stringResource(R.string.status_reply_arrived)
        uiState.liveStatus == SessionLiveStatus.OFFLINE -> stringResource(R.string.status_offline)
        else -> stringResource(R.string.status_standby)
    }

    val glassGradient = Brush.linearGradient(
        colors = listOf(
            GlassSurfaceElevated.copy(alpha = 0.94f),
            CoolIndigoContainer.copy(alpha = 0.42f)
        )
    )

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(glassGradient)
            .border(1.dp, GlassBorderHighlight.copy(alpha = 0.7f), RoundedCornerShape(18.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.weight(1f)
            ) {
                LivePulseDot(status = uiState.liveStatus)
                Column {
                    Text(
                        text = statusLabel,
                        style = MaterialTheme.typography.titleSmall,
                        color = OnObsidianPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = if (uiState.isKeepAliveServiceRunning) "Now Bar 포그라운드 활성"
                        else "포그라운드 유지 대기",
                        style = MaterialTheme.typography.labelSmall,
                        color = OnObsidianSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            Switch(
                checked = uiState.preferences.keepAliveEnabled,
                onCheckedChange = onToggleKeepAlive,
                modifier = Modifier.testTag("keep_alive_quick_switch"),
                colors = SwitchDefaults.colors(
                    checkedThumbColor = OnObsidianPrimary,
                    checkedTrackColor = CoolIndigo,
                    uncheckedThumbColor = OnObsidianSecondary,
                    uncheckedTrackColor = GlassSurfaceVariant,
                    uncheckedBorderColor = GlassBorder
                )
            )
        }

        if (stage != GenerationStage.IDLE) {
            val steps = listOf(
                stringResource(R.string.stage_before_request),
                stringResource(R.string.stage_request_started),
                stringResource(R.string.stage_thinking),
                stringResource(R.string.stage_responding),
                stringResource(R.string.stage_aux_models)
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                steps.forEachIndexed { idx, label ->
                    val stepNum = idx + 1
                    val completed = stage.stepIndex > stepNum || stage == GenerationStage.COMPLETED
                    val active = stage.stepIndex == stepNum
                    val barColor = when {
                        completed -> StatusEmerald
                        active -> IceCyan
                        else -> GlassBorder
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(4.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(barColor)
                        )
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall,
                            color = when {
                                active -> IceCyan
                                completed -> OnObsidianPrimary
                                else -> OnObsidianMuted
                            },
                            maxLines = 1
                        )
                    }
                }
            }

            if (stage.isActiveTurn && (uiState.liveThinkTokens > 0 || uiState.liveOutputTokens > 0 || uiState.liveTokPerSec.isNotBlank() || uiState.liveHudRoleLabel.isNotBlank())) {
                val telemetryParts = buildList {
                    if (uiState.liveHudRoleLabel.isNotBlank()) add(uiState.liveHudRoleLabel)
                    if (uiState.liveThinkTokens > 0) add("사고 ${"%,d".format(uiState.liveThinkTokens)}")
                    if (uiState.liveOutputTokens > 0) add("출력 ${"%,d".format(uiState.liveOutputTokens)}")
                    if (uiState.liveTokPerSec.isNotBlank()) add("${uiState.liveTokPerSec} tok/s")
                }
                if (telemetryParts.isNotEmpty()) {
                    Text(
                        text = telemetryParts.joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                        color = IceCyan,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        if (!uiState.hasNotificationPermission) {
            Surface(
                color = StatusAmber.copy(alpha = 0.14f),
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, StatusAmber.copy(alpha = 0.4f)),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(onClick = onRequestNotificationPermission)
                    .testTag("grant_notif_permission_chip")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.NotificationsActive,
                        contentDescription = null,
                        tint = StatusAmber,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = stringResource(R.string.notif_permission_needed),
                        style = MaterialTheme.typography.labelMedium,
                        color = StatusAmber,
                        modifier = Modifier.weight(1f)
                    )
                    Text(
                        text = stringResource(R.string.notif_permission_grant),
                        style = MaterialTheme.typography.labelMedium,
                        color = OnObsidianPrimary
                    )
                }
            }
        } else {
            val diag = uiState.nowBarDiagnostics
            val actuallyPromoted = diag.isActuallyPromoted
            val specReady = diag.canPostPromoted && diag.hasPromotableCharacteristics
            val accent = when {
                actuallyPromoted -> StatusEmerald
                specReady -> IceCyan
                else -> CoolIndigoBright
            }
            val badgeText = when {
                actuallyPromoted -> "Now Bar 승격 활성"
                specReady -> stringResource(R.string.nowbar_permission_ready)
                else -> stringResource(R.string.nowbar_permission_needed)
            }
            Surface(
                color = accent.copy(alpha = 0.12f),
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, accent.copy(alpha = 0.35f)),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(onClick = onOpenNowBarSettings)
                    .testTag("nowbar_status_chip")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = if (actuallyPromoted || specReady) {
                            Icons.Rounded.CheckCircle
                        } else {
                            Icons.Rounded.Bolt
                        },
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = badgeText,
                        style = MaterialTheme.typography.labelMedium,
                        color = OnObsidianPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Icon(
                        imageVector = Icons.Rounded.Tune,
                        contentDescription = stringResource(R.string.nowbar_permission_open_settings),
                        tint = accent,
                        modifier = Modifier.size(14.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun RecentReplyAlertsSection(
    alerts: List<ReplyAlertItem>,
    onClear: () -> Unit,
    onAlertTap: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = stringResource(R.string.recent_alerts_title),
                style = MaterialTheme.typography.labelMedium,
                color = OnObsidianSecondary
            )
            if (alerts.isNotEmpty()) {
                IconButton(
                    onClick = onClear,
                    modifier = Modifier
                        .size(32.dp)
                        .testTag("clear_alerts_button")
                ) {
                    Icon(
                        imageVector = Icons.Outlined.DeleteOutline,
                        contentDescription = stringResource(R.string.clear_alerts),
                        tint = OnObsidianMuted,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }

        if (alerts.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(GlassSurfaceVariant.copy(alpha = 0.55f))
                    .border(1.dp, GlassBorder.copy(alpha = 0.6f), RoundedCornerShape(14.dp))
                    .padding(12.dp)
            ) {
                Text(
                    text = stringResource(R.string.recent_alerts_empty),
                    style = MaterialTheme.typography.bodySmall,
                    color = OnObsidianMuted
                )
            }
        } else {
            val timeFormatter = SimpleDateFormat("HH:mm", Locale.getDefault())
            alerts.take(4).forEach { item ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(GlassSurfaceElevated.copy(alpha = 0.85f))
                        .border(1.dp, GlassBorder.copy(alpha = 0.7f), RoundedCornerShape(14.dp))
                        .clickable(onClick = onAlertTap)
                        .padding(horizontal = 12.dp, vertical = 9.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = item.title,
                            style = MaterialTheme.typography.titleSmall,
                            color = CoolIndigoBright,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = timeFormatter.format(Date(item.timestampMs)),
                            style = MaterialTheme.typography.labelSmall,
                            color = OnObsidianMuted
                        )
                    }
                    Spacer(modifier = Modifier.height(3.dp))
                    Text(
                        text = item.preview,
                        style = MaterialTheme.typography.bodySmall,
                        color = OnObsidianSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}
