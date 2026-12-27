package app.pocketrisu.fold.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import app.pocketrisu.fold.R
import app.pocketrisu.fold.model.RisuUiState
import app.pocketrisu.fold.ui.theme.CoolIndigo
import app.pocketrisu.fold.ui.theme.CoolIndigoBright
import app.pocketrisu.fold.ui.theme.CoolIndigoContainer
import app.pocketrisu.fold.ui.theme.GlassBorder
import app.pocketrisu.fold.ui.theme.GlassSurface
import app.pocketrisu.fold.ui.theme.GlassSurfaceElevated
import app.pocketrisu.fold.ui.theme.GlassSurfaceVariant
import app.pocketrisu.fold.ui.theme.IceCyan
import app.pocketrisu.fold.ui.theme.OnObsidianMuted
import app.pocketrisu.fold.ui.theme.OnObsidianPrimary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CoverQuickMenuSheet(
    uiState: RisuUiState,
    onDismiss: () -> Unit,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onReload: () -> Unit,
    onHome: () -> Unit,
    onToggleKeepAlive: (Boolean) -> Unit,
    onOpenSettings: () -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onOpenNowBarSettings: () -> Unit,
    onTestNowBar: () -> Unit,
    onClearAlerts: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = GlassSurface,
        contentColor = OnObsidianPrimary,
        scrimColor = GlassSurface.copy(alpha = 0.55f),
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = stringResource(R.string.app_name),
                        style = MaterialTheme.typography.headlineSmall,
                        color = OnObsidianPrimary
                    )
                    Surface(
                        color = CoolIndigoContainer.copy(alpha = 0.75f),
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        Text(
                            text = stringResource(R.string.mode_cover_16_10),
                            style = MaterialTheme.typography.labelSmall,
                            color = IceCyan,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                }

                IconButton(
                    onClick = {
                        onDismiss()
                        onOpenSettings()
                    },
                    modifier = Modifier.size(48.dp).testTag("cover_sheet_settings_button")
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Settings,
                        contentDescription = stringResource(R.string.action_settings),
                        tint = OnObsidianPrimary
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
                    .clip(RoundedCornerShape(16.dp))
                    .background(GlassSurfaceElevated)
                    .border(1.dp, GlassBorder, RoundedCornerShape(16.dp))
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = { onBack(); onDismiss() },
                    enabled = uiState.canGoBack,
                    modifier = Modifier.size(48.dp).testTag("cover_back_button")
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
                    modifier = Modifier.size(48.dp).testTag("cover_forward_button")
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = stringResource(R.string.action_forward),
                        tint = if (uiState.canGoForward) OnObsidianPrimary else OnObsidianMuted
                    )
                }
                IconButton(
                    onClick = { onReload(); onDismiss() },
                    modifier = Modifier.size(48.dp).testTag("cover_reload_button")
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = stringResource(R.string.action_reload),
                        tint = OnObsidianPrimary
                    )
                }
                IconButton(
                    onClick = { onHome(); onDismiss() },
                    modifier = Modifier.size(48.dp).testTag("cover_home_button")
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

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(GlassSurfaceVariant)
                    .border(1.dp, CoolIndigo.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
                    .clickable(onClick = onTestNowBar)
                    .padding(horizontal = 14.dp)
                    .testTag("cover_test_nowbar_button"),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.NotificationsActive,
                    contentDescription = null,
                    tint = IceCyan,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = stringResource(R.string.test_nowbar_alert),
                    style = MaterialTheme.typography.titleSmall,
                    color = OnObsidianPrimary
                )
            }
        }
    }
}
