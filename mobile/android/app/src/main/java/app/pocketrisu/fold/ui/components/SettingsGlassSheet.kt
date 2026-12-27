package app.pocketrisu.fold.ui.components

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BatteryChargingFull
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.pocketrisu.fold.R
import app.pocketrisu.fold.model.LiveNotificationTemplate
import app.pocketrisu.fold.model.RisuUiState
import app.pocketrisu.fold.model.ServerProfile
import app.pocketrisu.fold.ui.theme.CoolIndigo
import app.pocketrisu.fold.ui.theme.CoolIndigoBright
import app.pocketrisu.fold.ui.theme.CoolIndigoContainer
import app.pocketrisu.fold.ui.theme.GlassBorder
import app.pocketrisu.fold.ui.theme.GlassBorderHighlight
import app.pocketrisu.fold.ui.theme.GlassSurface
import app.pocketrisu.fold.ui.theme.GlassSurfaceElevated
import app.pocketrisu.fold.ui.theme.GlassSurfaceVariant
import app.pocketrisu.fold.ui.theme.IceCyan
import app.pocketrisu.fold.ui.theme.OnObsidianMuted
import app.pocketrisu.fold.ui.theme.OnObsidianPrimary
import app.pocketrisu.fold.ui.theme.OnObsidianSecondary
import app.pocketrisu.fold.ui.theme.StatusAmber
import app.pocketrisu.fold.ui.theme.StatusEmerald
import app.pocketrisu.fold.ui.theme.StatusRose
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsGlassSheet(
    uiState: RisuUiState,
    onDismiss: () -> Unit,
    onSelectServerProfile: (ServerProfile) -> Unit,
    onAddServerProfile: (name: String, url: String) -> String?,
    onRemoveServerProfile: (String) -> Unit,
    onToggleKeepAlive: (Boolean) -> Unit,
    onToggleNowBarLive: (Boolean) -> Unit,
    onToggleNowBarAvatar: (Boolean) -> Unit,
    onToggleReplyAlerts: (Boolean) -> Unit,
    onToggleDesktopMode: (Boolean) -> Unit,
    onChangeTextZoom: (Int) -> Unit,
    onSelectLiveTemplate: (LiveNotificationTemplate) -> Unit,
    onSelectHandleRightEdge: (Boolean) -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onOpenNowBarSettings: () -> Unit,
    onOpenDeveloperOptions: () -> Unit,
    onOpenBatterySettings: () -> Unit,
    onTestNowBar: () -> Unit,
    onResetCacheAndPrefs: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val prefs = uiState.preferences
    val diag = uiState.nowBarDiagnostics

    var showAddServerForm by remember { mutableStateOf(false) }
    var draftName by remember { mutableStateOf("") }
    var draftUrl by remember { mutableStateOf("") }
    var serverFormError by remember { mutableStateOf<String?>(null) }
    var showResetConfirm by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = GlassSurface,
        contentColor = OnObsidianPrimary,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.action_settings),
                        style = MaterialTheme.typography.headlineSmall,
                        color = OnObsidianPrimary
                    )
                    Text(
                        text = prefs.activeServerUrl,
                        style = MaterialTheme.typography.labelMedium,
                        color = IceCyan,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.size(48.dp).testTag("settings_close_button")
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.action_close),
                        tint = OnObsidianSecondary
                    )
                }
            }

            // Section: Server Profiles
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = stringResource(R.string.section_server_profiles),
                    style = MaterialTheme.typography.labelMedium,
                    color = CoolIndigoBright
                )
                Surface(
                    color = CoolIndigoContainer.copy(alpha = 0.65f),
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, CoolIndigo.copy(alpha = 0.55f)),
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .clickable {
                            showAddServerForm = !showAddServerForm
                            serverFormError = null
                        }
                        .testTag("settings_toggle_add_server_button")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            tint = IceCyan,
                            modifier = Modifier.size(14.dp)
                        )
                        Text(
                            text = stringResource(R.string.server_add_title),
                            style = MaterialTheme.typography.labelSmall,
                            color = OnObsidianPrimary
                        )
                    }
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(GlassSurfaceElevated)
                    .border(1.dp, GlassBorder, RoundedCornerShape(18.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                prefs.serverProfiles.forEach { profile ->
                    val isActive = profile.url.equals(prefs.activeServerUrl, ignoreCase = true)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(
                                if (isActive) CoolIndigoContainer.copy(alpha = 0.65f)
                                else GlassSurfaceVariant.copy(alpha = 0.5f)
                            )
                            .border(
                                1.dp,
                                if (isActive) CoolIndigoBright else GlassBorder,
                                RoundedCornerShape(12.dp)
                            )
                            .clickable { onSelectServerProfile(profile) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = if (isActive) Icons.Rounded.CheckCircle else Icons.Rounded.Dns,
                            contentDescription = null,
                            tint = if (isActive) IceCyan else OnObsidianMuted,
                            modifier = Modifier.size(18.dp)
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = profile.name,
                                style = MaterialTheme.typography.titleSmall,
                                color = OnObsidianPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = profile.url,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (isActive) IceCyan else OnObsidianSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        if (prefs.serverProfiles.size > 1) {
                            IconButton(
                                onClick = { onRemoveServerProfile(profile.id) },
                                modifier = Modifier.size(34.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.DeleteOutline,
                                    contentDescription = "서버 삭제",
                                    tint = OnObsidianMuted,
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                        }
                    }
                }

                if (showAddServerForm) {
                    HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                    val fieldColors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IceCyan,
                        unfocusedBorderColor = GlassBorder,
                        focusedTextColor = OnObsidianPrimary,
                        unfocusedTextColor = OnObsidianPrimary,
                        focusedLabelColor = IceCyan,
                        unfocusedLabelColor = OnObsidianSecondary,
                        cursorColor = IceCyan
                    )
                    OutlinedTextField(
                        value = draftName,
                        onValueChange = { draftName = it },
                        label = { Text(stringResource(R.string.server_name_hint)) },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = draftUrl,
                        onValueChange = {
                            draftUrl = it
                            serverFormError = null
                        },
                        label = { Text(stringResource(R.string.server_url_hint)) },
                        singleLine = true,
                        isError = serverFormError != null,
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (serverFormError != null) {
                        Text(
                            text = serverFormError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = StatusRose
                        )
                    }
                    Text(
                        text = stringResource(R.string.server_https_hint),
                        style = MaterialTheme.typography.labelSmall,
                        color = OnObsidianMuted
                    )
                    Button(
                        onClick = {
                            val err = onAddServerProfile(draftName, draftUrl)
                            if (err != null) {
                                serverFormError = err
                            } else {
                                draftName = ""
                                draftUrl = ""
                                serverFormError = null
                                showAddServerForm = false
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(46.dp),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CoolIndigo,
                            contentColor = OnObsidianPrimary
                        )
                    ) {
                        Text(
                            text = stringResource(R.string.server_add_action),
                            style = MaterialTheme.typography.titleSmall
                        )
                    }
                }
            }

            // Section: Background & Now Bar
            Text(
                text = stringResource(R.string.section_background_nowbar),
                style = MaterialTheme.typography.labelMedium,
                color = CoolIndigoBright
            )

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(GlassSurfaceElevated)
                    .border(1.dp, GlassBorder, RoundedCornerShape(18.dp))
                    .padding(horizontal = 14.dp, vertical = 6.dp)
            ) {
                SettingToggleRow(
                    title = stringResource(R.string.setting_keep_alive_title),
                    description = stringResource(R.string.setting_keep_alive_desc),
                    checked = prefs.keepAliveEnabled,
                    testTag = "setting_keep_alive_switch",
                    onCheckedChange = onToggleKeepAlive
                )
                HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                SettingToggleRow(
                    title = stringResource(R.string.setting_now_bar_title),
                    description = stringResource(R.string.setting_now_bar_desc),
                    checked = prefs.nowBarLiveEnabled,
                    testTag = "setting_nowbar_switch",
                    onCheckedChange = onToggleNowBarLive
                )
                HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                SettingToggleRow(
                    title = stringResource(R.string.setting_now_bar_avatar_title),
                    description = stringResource(R.string.setting_now_bar_avatar_desc),
                    checked = prefs.nowBarAvatarEnabled,
                    testTag = "setting_nowbar_avatar_switch",
                    onCheckedChange = onToggleNowBarAvatar
                )
                HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                SettingToggleRow(
                    title = stringResource(R.string.setting_reply_alert_title),
                    description = stringResource(R.string.setting_reply_alert_desc),
                    checked = prefs.replyAlertsEnabled,
                    testTag = "setting_reply_alerts_switch",
                    onCheckedChange = onToggleReplyAlerts
                )
                HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(onClick = onOpenBatterySettings)
                        .padding(vertical = 12.dp)
                        .testTag("settings_battery_opt_row"),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.BatteryChargingFull,
                        contentDescription = null,
                        tint = if (uiState.isBatteryOptimizationIgnored) StatusEmerald else StatusAmber,
                        modifier = Modifier.size(18.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.setting_battery_title),
                            style = MaterialTheme.typography.titleSmall,
                            color = OnObsidianPrimary
                        )
                        Text(
                            text = if (uiState.isBatteryOptimizationIgnored) {
                                stringResource(R.string.setting_battery_exempt)
                            } else {
                                stringResource(R.string.setting_battery_restricted)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (uiState.isBatteryOptimizationIgnored) StatusEmerald else StatusAmber
                        )
                    }
                    Icon(
                        imageVector = Icons.Rounded.OpenInNew,
                        contentDescription = null,
                        tint = IceCyan,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }

            // Live Updates Template Selector (ProgressStyle vs Android 17 MetricStyle)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(GlassSurfaceElevated)
                    .border(1.dp, GlassBorder, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = stringResource(R.string.nowbar_template_title),
                        style = MaterialTheme.typography.titleSmall,
                        color = OnObsidianPrimary
                    )
                    Text(
                        text = "API ${diag.apiLevel}",
                        style = MaterialTheme.typography.labelSmall,
                        color = IceCyan
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TemplateChoiceChip(
                        label = stringResource(R.string.nowbar_template_progress),
                        selected = prefs.liveTemplate == LiveNotificationTemplate.PROGRESS_STYLE,
                        testTag = "template_progress_chip",
                        onClick = { onSelectLiveTemplate(LiveNotificationTemplate.PROGRESS_STYLE) },
                        modifier = Modifier.weight(1f)
                    )
                    TemplateChoiceChip(
                        label = stringResource(R.string.nowbar_template_metric),
                        selected = prefs.liveTemplate == LiveNotificationTemplate.METRIC_STYLE,
                        testTag = "template_metric_chip",
                        onClick = { onSelectLiveTemplate(LiveNotificationTemplate.METRIC_STYLE) },
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    DiagnosticPill(
                        label = stringResource(R.string.diag_can_post),
                        ok = diag.canPostPromoted,
                        modifier = Modifier.weight(1f)
                    )
                    DiagnosticPill(
                        label = stringResource(R.string.diag_characteristics),
                        ok = diag.hasPromotableCharacteristics,
                        modifier = Modifier.weight(1f)
                    )
                    DiagnosticPill(
                        label = stringResource(R.string.diag_promoted_flag),
                        ok = diag.isActuallyPromoted,
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // One UI 9 (Android 17) Now Bar Policy Guide & Quick Shortcuts
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(CoolIndigoContainer.copy(alpha = 0.35f))
                    .border(1.dp, GlassBorderHighlight, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Info,
                        contentDescription = null,
                        tint = IceCyan,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = stringResource(R.string.nowbar_oneui9_guide_title),
                        style = MaterialTheme.typography.titleSmall,
                        color = OnObsidianPrimary
                    )
                }
                Text(
                    text = stringResource(R.string.nowbar_oneui9_guide_body),
                    style = MaterialTheme.typography.bodySmall,
                    color = OnObsidianSecondary
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (!uiState.hasNotificationPermission) {
                        Button(
                            onClick = onRequestNotificationPermission,
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .testTag("settings_grant_notif_button"),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = CoolIndigo)
                        ) {
                            Text(
                                text = stringResource(R.string.notif_permission_grant),
                                style = MaterialTheme.typography.labelMedium
                            )
                        }
                    } else {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(GlassSurfaceElevated)
                                .border(1.dp, CoolIndigo.copy(alpha = 0.55f), RoundedCornerShape(14.dp))
                                .clickable(onClick = onOpenNowBarSettings)
                                .padding(horizontal = 10.dp)
                                .testTag("settings_open_nowbar_sys_button"),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center
                        ) {
                            Text(
                                text = stringResource(R.string.nowbar_permission_open_settings),
                                style = MaterialTheme.typography.labelMedium,
                                color = OnObsidianPrimary
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Icon(
                                imageVector = Icons.Rounded.OpenInNew,
                                contentDescription = null,
                                tint = IceCyan,
                                modifier = Modifier.size(14.dp)
                            )
                        }
                    }

                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(GlassSurfaceElevated)
                            .border(1.dp, IceCyan.copy(alpha = 0.5f), RoundedCornerShape(14.dp))
                            .clickable(onClick = onOpenDeveloperOptions)
                            .padding(horizontal = 10.dp)
                            .testTag("settings_open_dev_options_button"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Build,
                            contentDescription = null,
                            tint = IceCyan,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.nowbar_open_dev_options),
                            style = MaterialTheme.typography.labelMedium,
                            color = OnObsidianPrimary
                        )
                    }
                }
            }

            // Web Display Settings
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(GlassSurfaceElevated)
                    .border(1.dp, GlassBorder, RoundedCornerShape(18.dp))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                SettingToggleRow(
                    title = stringResource(R.string.setting_desktop_ua_title),
                    description = stringResource(R.string.setting_desktop_ua_desc),
                    checked = prefs.desktopModeEnabled,
                    testTag = "setting_desktop_ua_switch",
                    onCheckedChange = onToggleDesktopMode
                )
                HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                Column(
                    modifier = Modifier.padding(vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = stringResource(R.string.setting_handle_side_title),
                        style = MaterialTheme.typography.titleSmall,
                        color = OnObsidianPrimary
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        TemplateChoiceChip(
                            label = stringResource(R.string.setting_handle_left),
                            selected = !prefs.handleOnRightEdge,
                            testTag = "handle_left_chip",
                            onClick = { onSelectHandleRightEdge(false) },
                            modifier = Modifier.weight(1f)
                        )
                        TemplateChoiceChip(
                            label = stringResource(R.string.setting_handle_right),
                            selected = prefs.handleOnRightEdge,
                            testTag = "handle_right_chip",
                            onClick = { onSelectHandleRightEdge(true) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
                HorizontalDivider(color = GlassBorder.copy(alpha = 0.6f))
                Column(modifier = Modifier.padding(vertical = 4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = stringResource(R.string.setting_text_zoom_title),
                            style = MaterialTheme.typography.titleSmall,
                            color = OnObsidianPrimary
                        )
                        Text(
                            text = "${prefs.textZoomPercent}%",
                            style = MaterialTheme.typography.labelMedium,
                            color = IceCyan
                        )
                    }
                    Slider(
                        value = prefs.textZoomPercent.toFloat(),
                        onValueChange = { value ->
                            val snapped = (value / 5f).roundToInt() * 5
                            onChangeTextZoom(snapped)
                        },
                        valueRange = 80f..140f,
                        steps = 11,
                        modifier = Modifier.testTag("setting_text_zoom_slider"),
                        colors = SliderDefaults.colors(
                            thumbColor = IceCyan,
                            activeTrackColor = CoolIndigo,
                            inactiveTrackColor = GlassSurfaceVariant
                        )
                    )
                }
            }

            Button(
                onClick = onTestNowBar,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .testTag("settings_test_nowbar_button"),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = CoolIndigo,
                    contentColor = OnObsidianPrimary
                )
            ) {
                Icon(
                    imageVector = Icons.Rounded.NotificationsActive,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = stringResource(R.string.test_nowbar_alert),
                    style = MaterialTheme.typography.titleSmall
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(GlassSurfaceVariant.copy(alpha = 0.55f))
                    .border(1.dp, GlassBorder, RoundedCornerShape(14.dp))
                    .clickable { showResetConfirm = true }
                    .padding(horizontal = 14.dp)
                    .testTag("settings_reset_cache_button"),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center
            ) {
                Text(
                    text = stringResource(R.string.reset_cache_and_prefs),
                    style = MaterialTheme.typography.labelMedium,
                    color = OnObsidianSecondary
                )
            }
        }
    }

    if (showResetConfirm) {
        AlertDialog(
            onDismissRequest = { showResetConfirm = false },
            containerColor = GlassSurfaceElevated,
            titleContentColor = OnObsidianPrimary,
            textContentColor = OnObsidianSecondary,
            title = { Text(stringResource(R.string.reset_confirm_title)) },
            text = { Text(stringResource(R.string.reset_confirm_message, prefs.serverProfiles.size)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showResetConfirm = false
                        onResetCacheAndPrefs()
                    },
                    modifier = Modifier.testTag("settings_reset_confirm_button")
                ) {
                    Text(stringResource(R.string.reset_confirm_action), color = StatusRose)
                }
            },
            dismissButton = {
                TextButton(onClick = { showResetConfirm = false }) {
                    Text(stringResource(R.string.reset_confirm_cancel), color = OnObsidianPrimary)
                }
            }
        )
    }
}

@Composable
private fun TemplateChoiceChip(
    label: String,
    selected: Boolean,
    testTag: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        color = if (selected) CoolIndigoContainer else GlassSurfaceVariant.copy(alpha = 0.6f),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(
            1.dp,
            if (selected) CoolIndigoBright else GlassBorder
        ),
        modifier = modifier
            .height(48.dp)
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .testTag(testTag)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = if (selected) IceCyan else OnObsidianSecondary
            )
        }
    }
}

@Composable
private fun DiagnosticPill(
    label: String,
    ok: Boolean,
    modifier: Modifier = Modifier
) {
    val tint = if (ok) StatusEmerald else StatusAmber
    Surface(
        color = tint.copy(alpha = 0.12f),
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, tint.copy(alpha = 0.35f)),
        modifier = modifier
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = if (ok) StatusEmerald else OnObsidianMuted,
                modifier = Modifier.size(13.dp)
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = if (ok) OnObsidianPrimary else OnObsidianSecondary
            )
        }
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    description: String,
    checked: Boolean,
    testTag: String,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = OnObsidianPrimary
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = OnObsidianSecondary
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            modifier = Modifier.testTag(testTag),
            colors = SwitchDefaults.colors(
                checkedThumbColor = OnObsidianPrimary,
                checkedTrackColor = CoolIndigo,
                uncheckedThumbColor = OnObsidianSecondary,
                uncheckedTrackColor = GlassSurfaceVariant,
                uncheckedBorderColor = GlassBorder
            )
        )
    }
}
