package app.pocketrisu.fold.notification

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.pocketrisu.fold.MainActivity
import app.pocketrisu.fold.R
import app.pocketrisu.fold.model.GenerationStage
import app.pocketrisu.fold.model.LiveNotificationTemplate
import app.pocketrisu.fold.model.NowBarDiagnostics
import app.pocketrisu.fold.model.SessionLiveStatus
import app.pocketrisu.fold.service.KeepAliveForegroundService

/** Everything the live notification shows; the newest instance always wins. */
class LiveNotificationContent(
    val status: SessionLiveStatus = SessionLiveStatus.CONNECTED,
    val stage: GenerationStage = GenerationStage.IDLE,
    val characterName: String? = null,
    val previewText: String? = null,
    val progress: Int = 0,
    val auxCompleted: Int = 0,
    val auxTotal: Int = 0,
    val elapsedSeconds: Int = 0,
    val unreadCount: Int = 0,
    val promotedEnabled: Boolean = true,
    val template: LiveNotificationTemplate = LiveNotificationTemplate.PROGRESS_STYLE,
    val thinkTokens: Int = 0,
    val outputTokens: Int = 0,
    val tokPerSec: String = "",
    val hudRoleLabel: String = "",
    val avatarBytes: ByteArray? = null
)

/**
 * Manages 5-stage PocketRisu Live Updates (Android 16/17 ProgressStyle & Android 17 MetricStyle)
 * for Samsung One UI 8/9 Now Bar and high-priority chat completion notifications.
 *
 * Preserves SM_F971N verified Now Bar invariants:
 * - setShowWhen(false), setUsesChronometer(false), no duplicate setSubText
 * - Single continuous Segment(100) with stage accent color (no ProgressPoints / no tracker icon)
 * - Concise title + uniform-font elapsed time in body text
 * - Optional circular character portrait via setLargeIcon
 */
class NowBarLiveNotifier(private val context: Context) {

    companion object {
        const val CHANNEL_LIVE_NOW_BAR = "risufold_rev2_nowbar_live_v1"
        const val CHANNEL_CHAT_REPLIES = "risufold_rev2_chat_replies_v1"

        const val NOTIFICATION_ID_LIVE = 4102
        const val NOTIFICATION_ID_REPLY_BASE = 4250
    }

    private val notificationManager: NotificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun ensureChannels() {
        val liveChannel = NotificationChannel(
            CHANNEL_LIVE_NOW_BAR,
            context.getString(R.string.notif_channel_live_name),
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = context.getString(R.string.notif_channel_live_desc)
            setSound(null, null)
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        val replyChannel = NotificationChannel(
            CHANNEL_CHAT_REPLIES,
            context.getString(R.string.notif_channel_reply_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = context.getString(R.string.notif_channel_reply_desc)
            enableVibration(true)
            enableLights(true)
            lightColor = Color.parseColor("#6C7CFF")
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        notificationManager.createNotificationChannel(liveChannel)
        notificationManager.createNotificationChannel(replyChannel)
    }

    fun hasNotificationPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }
    }

    fun hasAudioPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun isBatteryOptimizationIgnored(): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return runCatching { pm.isIgnoringBatteryOptimizations(context.packageName) }.getOrDefault(false)
    }

    fun createBatteryOptimizationIntent(): Intent {
        val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (direct.resolveActivity(context.packageManager) != null) {
            return direct
        }
        return Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun isPromotedApiSupported(): Boolean = Build.VERSION.SDK_INT >= 36

    fun isMetricStyleSupported(): Boolean {
        if (Build.VERSION.SDK_INT < 37) return false
        return runCatching {
            Class.forName("android.app.Notification\$MetricStyle")
            true
        }.getOrDefault(false)
    }

    fun canPostPromotedNowBar(): Boolean {
        if (Build.VERSION.SDK_INT >= 36) {
            return runCatching {
                notificationManager.canPostPromotedNotifications()
            }.getOrDefault(false)
        }
        return hasNotificationPermission()
    }

    fun inspectDiagnostics(
        template: LiveNotificationTemplate = LiveNotificationTemplate.PROGRESS_STYLE
    ): NowBarDiagnostics {
        val supported = isPromotedApiSupported()
        val metricSupported = isMetricStyleSupported()
        val canPost = canPostPromotedNowBar()

        if (!supported) {
            return NowBarDiagnostics(
                apiLevel = Build.VERSION.SDK_INT,
                isPromotedApiSupported = false,
                isMetricStyleSupported = false,
                canPostPromoted = canPost,
                hasPromotableCharacteristics = false,
                isActuallyPromoted = false
            )
        }

        val activeLiveNotif = runCatching {
            notificationManager.activeNotifications
                .firstOrNull { it.id == NOTIFICATION_ID_LIVE }
                ?.notification
        }.getOrNull()

        val probeNotif = activeLiveNotif ?: runCatching {
            buildLiveNotification(
                status = SessionLiveStatus.CONNECTED,
                stage = GenerationStage.IDLE,
                promotedEnabled = true,
                template = template
            )
        }.getOrNull()

        val hasCharacteristics = if (Build.VERSION.SDK_INT >= 36 && probeNotif != null) {
            runCatching { probeNotif.hasPromotableCharacteristics() }.getOrDefault(false)
        } else {
            false
        }

        val isPromotedFlagSet = if (Build.VERSION.SDK_INT >= 36 && activeLiveNotif != null) {
            runCatching {
                (activeLiveNotif.flags and Notification.FLAG_PROMOTED_ONGOING) != 0
            }.getOrDefault(false)
        } else {
            false
        }

        return NowBarDiagnostics(
            apiLevel = Build.VERSION.SDK_INT,
            isPromotedApiSupported = true,
            isMetricStyleSupported = metricSupported,
            canPostPromoted = canPost,
            hasPromotableCharacteristics = hasCharacteristics,
            isActuallyPromoted = isPromotedFlagSet
        )
    }

    fun createPromotedSettingsIntent(): Intent {
        if (Build.VERSION.SDK_INT >= 36) {
            val promotedIntent = Intent("android.settings.MANAGE_APP_PROMOTED_NOTIFICATIONS").apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (promotedIntent.resolveActivity(context.packageManager) != null) {
                return promotedIntent
            }
        }
        return Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun createDeveloperOptionsIntent(): Intent {
        val devIntent = Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (devIntent.resolveActivity(context.packageManager) != null) {
            return devIntent
        }
        return Intent(Settings.ACTION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun decodeCircularAvatar(jpegBytes: ByteArray?): Bitmap? {
        if (jpegBytes == null || jpegBytes.isEmpty()) return null
        return runCatching {
            val raw = BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.size) ?: return null
            val size = minOf(raw.width, raw.height).coerceAtLeast(1)
            val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            val rect = Rect(0, 0, size, size)
            val srcX = (raw.width - size) / 2
            val srcY = (raw.height - size) / 2
            val srcRect = Rect(srcX, srcY, srcX + size, srcY + size)
            canvas.drawARGB(0, 0, 0, 0)
            canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(raw, srcRect, rect, paint)
            if (output != raw) raw.recycle()
            output
        }.getOrNull()
    }

    fun buildLiveNotification(
        status: SessionLiveStatus,
        stage: GenerationStage = GenerationStage.IDLE,
        characterName: String? = null,
        previewText: String? = null,
        progress: Int = 0,
        auxCompleted: Int = 0,
        auxTotal: Int = 0,
        elapsedSeconds: Int = 0,
        unreadCount: Int = 0,
        promotedEnabled: Boolean = true,
        template: LiveNotificationTemplate = LiveNotificationTemplate.PROGRESS_STYLE,
        thinkTokens: Int = 0,
        outputTokens: Int = 0,
        tokPerSec: String = "",
        hudRoleLabel: String = "",
        avatarBitmap: Bitmap? = null
    ): Notification {
        ensureChannels()

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_FROM_NOTIFICATION, true)
        }
        val openPendingIntent = PendingIntent.getActivity(
            context,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(context, KeepAliveForegroundService::class.java).apply {
            action = KeepAliveForegroundService.ACTION_STOP_SERVICE
        }
        val stopPendingIntent = PendingIntent.getService(
            context,
            101,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val charPrefix = characterName?.takeIf { it.isNotBlank() }?.let { "$it · " } ?: ""
        val cleanRole = hudRoleLabel.trim()
        val speedPart = tokPerSec.takeIf { it.isNotBlank() }?.let { "$it tok/s" }
        val elapsedPart = if (elapsedSeconds > 0) formatElapsedMmSs(elapsedSeconds) else null

        val stageTitleShort = when (stage) {
            GenerationStage.BEFORE_REQUEST -> "전처리 중"
            GenerationStage.REQUEST_STARTED -> "요청 대기 중"
            GenerationStage.THINKING -> "추론 중"
            GenerationStage.RESPONDING -> "응답 중"
            GenerationStage.AUXILIARY_MODELS -> "보조모델"
            GenerationStage.COMPLETED -> "응답 완료"
            GenerationStage.IDLE -> "연결 유지 중"
        }

        val title = when {
            status == SessionLiveStatus.REPLY_ARRIVED || stage == GenerationStage.COMPLETED -> {
                if (charPrefix.isNotEmpty()) "${charPrefix}응답 완료"
                else context.getString(R.string.notif_live_title_arrived)
            }
            stage == GenerationStage.AUXILIARY_MODELS -> {
                val roleTag = if (cleanRole.isNotEmpty() && cleanRole != "메인") cleanRole else "보조모델"
                val auxLabel = if (auxTotal > 0) "$roleTag $auxCompleted/$auxTotal" else "$roleTag 중"
                "${charPrefix}$auxLabel"
            }
            stage.isActiveTurn -> "${charPrefix}$stageTitleShort"
            else -> context.getString(R.string.notif_live_title_connected)
        }

        val contentText = when {
            status == SessionLiveStatus.REPLY_ARRIVED || stage == GenerationStage.COMPLETED -> {
                previewText?.take(120) ?: context.getString(R.string.notif_default_reply_preview)
            }
            stage == GenerationStage.BEFORE_REQUEST -> {
                val roleHint = if (cleanRole.isNotEmpty() && cleanRole != "메인") " ($cleanRole)" else ""
                buildList {
                    add("1/5 · 전처리 실행 중$roleHint")
                    if (elapsedPart != null) add(elapsedPart)
                }.joinToString(" · ")
            }
            stage == GenerationStage.REQUEST_STARTED -> {
                buildList {
                    add("2/5 · 메인 응답 대기 중")
                    if (elapsedPart != null) add(elapsedPart)
                }.joinToString(" · ")
            }
            stage == GenerationStage.THINKING -> {
                buildList {
                    add("3/5")
                    if (thinkTokens > 0) add("사고 ${"%,d".format(thinkTokens)}")
                    if (speedPart != null) add(speedPart)
                    if (thinkTokens == 0 && speedPart == null) add("추론 진행 중")
                    if (elapsedPart != null) add(elapsedPart)
                }.joinToString(" · ")
            }
            stage == GenerationStage.RESPONDING -> {
                buildList {
                    add("4/5")
                    if (outputTokens > 0) add("출력 ${"%,d".format(outputTokens)}")
                    if (thinkTokens > 0) add("사고 ${"%,d".format(thinkTokens)}")
                    if (speedPart != null) add(speedPart)
                    if (outputTokens == 0 && speedPart == null) add("본문 스트리밍 중")
                    if (elapsedPart != null) add(elapsedPart)
                }.joinToString(" · ")
            }
            stage == GenerationStage.AUXILIARY_MODELS -> {
                buildList {
                    add("5/5")
                    val roleTag = if (cleanRole.isNotEmpty() && cleanRole != "메인") cleanRole else "보조"
                    if (auxTotal > 0) add("$roleTag $auxCompleted/$auxTotal") else add("$roleTag 처리 중")
                    if (thinkTokens > 0 && outputTokens == 0) add("사고 ${"%,d".format(thinkTokens)}")
                    if (outputTokens > 0) add("출력 ${"%,d".format(outputTokens)}")
                    if (speedPart != null) add(speedPart)
                    if (elapsedPart != null && outputTokens == 0 && thinkTokens == 0) add(elapsedPart)
                }.joinToString(" · ")
            }
            else -> context.getString(R.string.notif_live_text_connected)
        }

        // Status chip text strictly <= 7 chars for Android 16/17 & One UI Now Bar pill
        val compactSpeed = tokPerSec.substringBefore('.').takeIf { it.isNotBlank() && it.length <= 3 }
        val shortChipText = when {
            status == SessionLiveStatus.REPLY_ARRIVED || stage == GenerationStage.COMPLETED ->
                context.getString(R.string.chip_reply_arrived)
            stage == GenerationStage.AUXILIARY_MODELS && auxTotal > 0 ->
                "보조$auxCompleted/$auxTotal"
            stage == GenerationStage.RESPONDING && compactSpeed != null ->
                "${compactSpeed}t/s"
            stage == GenerationStage.THINKING && compactSpeed != null ->
                "사고${compactSpeed}t"
            stage.isActiveTurn -> stage.chipText
            else -> context.getString(R.string.chip_connected)
        }

        val resolvedProgress = when {
            status == SessionLiveStatus.REPLY_ARRIVED || stage == GenerationStage.COMPLETED -> 100
            progress in 1..100 -> progress
            stage.isActiveTurn -> stage.baseProgress
            else -> 0
        }

        if (Build.VERSION.SDK_INT >= 36) {
            val openAction = Notification.Action.Builder(
                Icon.createWithResource(context, R.drawable.ic_risufold_notif),
                context.getString(R.string.notif_action_open),
                openPendingIntent
            ).build()

            val stopAction = Notification.Action.Builder(
                Icon.createWithResource(context, android.R.drawable.ic_menu_close_clear_cancel),
                context.getString(R.string.notif_action_stop),
                stopPendingIntent
            ).build()

            val metricStyle: Notification.Style? =
                if (template == LiveNotificationTemplate.METRIC_STYLE && isMetricStyleSupported()) {
                    buildAndroid17MetricStyleOrNull(
                        status = status,
                        stage = stage,
                        characterName = characterName,
                        auxCompleted = auxCompleted,
                        auxTotal = auxTotal,
                        elapsedSeconds = elapsedSeconds,
                        unreadCount = unreadCount,
                        thinkTokens = thinkTokens,
                        outputTokens = outputTokens,
                        tokPerSec = tokPerSec
                    )
                } else {
                    null
                }

            // Sleek continuous single-bar ProgressStyle (no chunky square Points or overlapping tracker icon)
            val barAccentColor = when {
                status == SessionLiveStatus.REPLY_ARRIVED || stage == GenerationStage.COMPLETED ->
                    Color.parseColor("#34D399")
                stage == GenerationStage.BEFORE_REQUEST ->
                    Color.parseColor("#7C8CFF")
                stage == GenerationStage.REQUEST_STARTED ->
                    Color.parseColor("#6E85FF")
                stage == GenerationStage.THINKING ->
                    Color.parseColor("#A78BFA")
                stage == GenerationStage.RESPONDING ->
                    Color.parseColor("#38BDF8")
                stage == GenerationStage.AUXILIARY_MODELS ->
                    Color.parseColor("#34D399")
                else ->
                    Color.parseColor("#64748B")
            }

            val resolvedStyle: Notification.Style = metricStyle ?: Notification.ProgressStyle()
                .setStyledByProgress(true)
                .setProgressSegments(
                    listOf(
                        Notification.ProgressStyle.Segment(100).setColor(barAccentColor)
                    )
                )
                .setProgress(resolvedProgress.coerceIn(0, 100))

            val platformBuilder = Notification.Builder(context, CHANNEL_LIVE_NOW_BAR)
                .setSmallIcon(R.drawable.ic_risufold_notif)
                .setContentTitle(title)
                .setContentText(contentText)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setUsesChronometer(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_PROGRESS)
                .setContentIntent(openPendingIntent)
                .setStyle(resolvedStyle)
                .addAction(openAction)
                .addAction(stopAction)

            if (avatarBitmap != null && !avatarBitmap.isRecycled) {
                platformBuilder.setLargeIcon(avatarBitmap)
            }

            if (promotedEnabled) {
                runCatching {
                    val method = Notification.Builder::class.java.getMethod(
                        "setRequestPromotedOngoing",
                        Boolean::class.javaPrimitiveType
                    )
                    method.invoke(platformBuilder, true)
                }
                platformBuilder.setShortCriticalText(shortChipText)
                platformBuilder.addExtras(
                    Bundle().apply {
                        putBoolean(Notification.EXTRA_REQUEST_PROMOTED_ONGOING, true)
                    }
                )
            }

            return platformBuilder.build()
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_LIVE_NOW_BAR)
            .setSmallIcon(R.drawable.ic_risufold_notif)
            .setContentTitle(title)
            .setContentText(contentText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setUsesChronometer(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setContentIntent(openPendingIntent)
            .addAction(
                R.drawable.ic_risufold_notif,
                context.getString(R.string.notif_action_open),
                openPendingIntent
            )
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                context.getString(R.string.notif_action_stop),
                stopPendingIntent
            )

        if (avatarBitmap != null && !avatarBitmap.isRecycled) {
            builder.setLargeIcon(avatarBitmap)
        }

        if (stage.isActiveTurn || status == SessionLiveStatus.REPLY_ARRIVED) {
            builder.setProgress(100, resolvedProgress.coerceIn(0, 100), false)
        } else {
            builder.setProgress(0, 0, false)
        }

        if (promotedEnabled) {
            builder
                .setRequestPromotedOngoing(true)
                .setShortCriticalText(shortChipText)
        }

        return builder.build()
    }

    private fun formatElapsedMmSs(totalSeconds: Int): String {
        val safe = totalSeconds.coerceAtLeast(0)
        val mins = safe / 60
        val secs = safe % 60
        return "%02d:%02d".format(mins, secs)
    }

    private fun buildAndroid17MetricStyleOrNull(
        status: SessionLiveStatus,
        stage: GenerationStage,
        characterName: String?,
        auxCompleted: Int,
        auxTotal: Int,
        elapsedSeconds: Int,
        unreadCount: Int,
        thinkTokens: Int = 0,
        outputTokens: Int = 0,
        tokPerSec: String = ""
    ): Notification.Style? {
        return runCatching {
            val metricStyleClass = Class.forName("android.app.Notification\$MetricStyle")
            val metricClass = Class.forName("android.app.Notification\$Metric")
            val metricValueClass = Class.forName("android.app.Notification\$Metric\$MetricValue")
            val fixedTextClass = Class.forName("android.app.Notification\$Metric\$FixedText")
            val fixedIntClass = Class.forName("android.app.Notification\$Metric\$FixedInt")

            val fixedTextCtor = fixedTextClass.getConstructor(CharSequence::class.java)
            val fixedIntCtor = fixedIntClass.getConstructor(Int::class.javaPrimitiveType)
            val metricCtor = metricClass.getConstructor(
                metricValueClass,
                CharSequence::class.java,
                CharSequence::class.java
            )

            val stageText = when {
                status == SessionLiveStatus.REPLY_ARRIVED || stage == GenerationStage.COMPLETED -> "완료"
                stage == GenerationStage.AUXILIARY_MODELS && auxTotal > 0 -> "보조 $auxCompleted/$auxTotal"
                else -> stage.chipText
            }

            val m1 = when {
                stage == GenerationStage.RESPONDING && outputTokens > 0 -> metricCtor.newInstance(
                    fixedIntCtor.newInstance(outputTokens),
                    "출력",
                    "tok"
                )
                stage == GenerationStage.THINKING && thinkTokens > 0 -> metricCtor.newInstance(
                    fixedIntCtor.newInstance(thinkTokens),
                    "사고",
                    "tok"
                )
                else -> metricCtor.newInstance(
                    fixedTextCtor.newInstance(stageText),
                    "단계",
                    null
                )
            }

            val m2 = when {
                stage.isActiveTurn && tokPerSec.isNotBlank() -> metricCtor.newInstance(
                    fixedTextCtor.newInstance(tokPerSec),
                    "속도",
                    "tok/s"
                )
                stage.isActiveTurn -> metricCtor.newInstance(
                    fixedIntCtor.newInstance(elapsedSeconds.coerceAtLeast(1)),
                    "경과",
                    "초"
                )
                else -> metricCtor.newInstance(
                    fixedIntCtor.newInstance(unreadCount),
                    "미확인",
                    "건"
                )
            }

            val m3 = when {
                stage == GenerationStage.RESPONDING && thinkTokens > 0 -> metricCtor.newInstance(
                    fixedIntCtor.newInstance(thinkTokens),
                    "사고",
                    "tok"
                )
                else -> metricCtor.newInstance(
                    fixedTextCtor.newInstance((characterName?.take(8) ?: "RisuAI")),
                    "세션",
                    null
                )
            }

            val style = metricStyleClass.getConstructor().newInstance()
            val addMetricMethod = metricStyleClass.getMethod("addMetric", metricClass)
            addMetricMethod.invoke(style, m1)
            addMetricMethod.invoke(style, m2)
            addMetricMethod.invoke(style, m3)

            runCatching {
                val setCritical = metricStyleClass.getMethod(
                    "setCriticalMetric",
                    Int::class.javaPrimitiveType
                )
                setCritical.invoke(style, 0)
            }

            style as Notification.Style
        }.getOrNull()
    }

    fun buildLiveNotification(content: LiveNotificationContent): Notification = buildLiveNotification(
        status = content.status,
        stage = content.stage,
        characterName = content.characterName,
        previewText = content.previewText,
        progress = content.progress,
        auxCompleted = content.auxCompleted,
        auxTotal = content.auxTotal,
        elapsedSeconds = content.elapsedSeconds,
        unreadCount = content.unreadCount,
        promotedEnabled = content.promotedEnabled,
        template = content.template,
        thinkTokens = content.thinkTokens,
        outputTokens = content.outputTokens,
        tokPerSec = content.tokPerSec,
        hudRoleLabel = content.hudRoleLabel,
        avatarBitmap = decodeCircularAvatar(content.avatarBytes)
    )

    fun postLiveNotification(content: LiveNotificationContent) {
        if (!hasNotificationPermission()) return
        val notification = buildLiveNotification(content)
        runCatching {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID_LIVE, notification)
        }
    }

    fun cancelLiveNotification() {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID_LIVE)
    }

    fun postChatReplyNotification(title: String, preview: String, avatarBitmap: Bitmap? = null) {
        if (!hasNotificationPermission()) return
        ensureChannels()

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_FROM_NOTIFICATION, true)
        }
        val openPendingIntent = PendingIntent.getActivity(
            context,
            200,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val safeTitle = title.ifBlank { context.getString(R.string.notif_live_title_arrived) }
        val safePreview = preview.ifBlank { context.getString(R.string.notif_default_reply_preview) }

        val builder = NotificationCompat.Builder(context, CHANNEL_CHAT_REPLIES)
            .setSmallIcon(R.drawable.ic_risufold_notif)
            .setContentTitle(safeTitle)
            .setContentText(safePreview)
            .setStyle(NotificationCompat.BigTextStyle().bigText(safePreview))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openPendingIntent)

        if (avatarBitmap != null && !avatarBitmap.isRecycled) {
            builder.setLargeIcon(avatarBitmap)
        }

        val notificationId = NOTIFICATION_ID_REPLY_BASE + ((System.currentTimeMillis() / 1000L) % 50).toInt()
        runCatching {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build())
        }
    }
}
