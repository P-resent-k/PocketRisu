package app.pocketrisu.fold.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.pocketrisu.fold.R
import app.pocketrisu.fold.model.ServerUrlValidator
import app.pocketrisu.fold.ui.theme.CoolIndigo
import app.pocketrisu.fold.ui.theme.CoolIndigoBright
import app.pocketrisu.fold.ui.theme.GlassBorderHighlight
import app.pocketrisu.fold.ui.theme.GlassSurfaceElevated
import app.pocketrisu.fold.ui.theme.IceCyan
import app.pocketrisu.fold.ui.theme.ObsidianCanvas
import app.pocketrisu.fold.ui.theme.OnObsidianPrimary
import app.pocketrisu.fold.ui.theme.OnObsidianSecondary
import app.pocketrisu.fold.ui.theme.StatusRose

@Composable
fun LuminousTopProgressBar(
    isLoading: Boolean,
    progress: Int,
    modifier: Modifier = Modifier
) {
    AnimatedVisibility(
        visible = isLoading && progress in 1..99,
        enter = fadeIn(),
        exit = fadeOut(),
        modifier = modifier
    ) {
        val fraction = (progress / 100f).coerceIn(0.05f, 1f)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(2.5.dp)
                .background(ObsidianCanvas.copy(alpha = 0.6f))
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction)
                    .height(2.5.dp)
                    .background(Brush.horizontalGradient(colors = listOf(CoolIndigo, IceCyan)))
            )
        }
    }
}

@Composable
fun DarkGlassSplashOverlay(
    visible: Boolean,
    serverUrl: String,
    modifier: Modifier = Modifier
) {
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(animationSpec = tween(180)),
        exit = fadeOut(animationSpec = tween(260)),
        modifier = modifier
    ) {
        val warmCream = Color(0xFFF9F5EC)
        val warmHoney = Color(0xFFD99B66)
        val infiniteTransition = rememberInfiniteTransition(label = "splash_sweep")
        val sweepOffset by infiniteTransition.animateFloat(
            initialValue = -0.35f,
            targetValue = 1.0f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1200, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Restart
            ),
            label = "splash_bar_offset"
        )

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianCanvas),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier.padding(horizontal = 32.dp)
            ) {
                Box(
                    modifier = Modifier
                        .width(228.dp)
                        .height(172.dp)
                        .clip(RoundedCornerShape(32.dp))
                        .background(warmCream)
                        .border(
                            width = 1.dp,
                            color = Color.White.copy(alpha = 0.14f),
                            shape = RoundedCornerShape(32.dp)
                        )
                        .padding(10.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.img_risufold_splash_irasutoya),
                        contentDescription = stringResource(R.string.app_name),
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize()
                    )
                }

                Spacer(modifier = Modifier.height(22.dp))

                Text(
                    text = stringResource(R.string.app_name),
                    style = MaterialTheme.typography.headlineMedium.copy(
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = (-0.5).sp
                    ),
                    color = OnObsidianPrimary
                )

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = ServerUrlValidator.displayHost(serverUrl),
                    style = MaterialTheme.typography.bodySmall.copy(letterSpacing = 0.2.sp),
                    color = OnObsidianSecondary.copy(alpha = 0.72f)
                )

                Spacer(modifier = Modifier.height(20.dp))

                Box(
                    modifier = Modifier
                        .width(96.dp)
                        .height(3.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.08f))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .width(38.dp)
                            .offset(x = (96.dp * sweepOffset))
                            .clip(CircleShape)
                            .background(
                                Brush.horizontalGradient(
                                    colors = listOf(
                                        warmHoney.copy(alpha = 0.2f),
                                        warmHoney,
                                        warmCream.copy(alpha = 0.9f)
                                    )
                                )
                            )
                    )
                }
            }
        }
    }
}

@Composable
fun OfflineErrorGlassOverlay(
    errorMessage: String?,
    serverUrl: String,
    onRetry: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    if (errorMessage == null) return

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(ObsidianCanvas.copy(alpha = 0.94f))
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 420.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(GlassSurfaceElevated)
                .border(1.dp, GlassBorderHighlight, RoundedCornerShape(24.dp))
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Icon(
                imageVector = Icons.Rounded.WifiOff,
                contentDescription = null,
                tint = StatusRose,
                modifier = Modifier.size(40.dp)
            )
            Text(
                text = stringResource(R.string.error_load_title),
                style = MaterialTheme.typography.titleMedium,
                color = OnObsidianPrimary,
                textAlign = TextAlign.Center
            )
            Text(
                text = errorMessage,
                style = MaterialTheme.typography.bodySmall,
                color = OnObsidianSecondary,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(4.dp))
            Button(
                onClick = onRetry,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .testTag("error_retry_button"),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = CoolIndigo,
                    contentColor = OnObsidianPrimary
                )
            ) {
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.size(8.dp))
                Text(
                    text = stringResource(R.string.error_load_retry),
                    style = MaterialTheme.typography.titleSmall
                )
            }
            OutlinedButton(
                onClick = onOpenSettings,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .testTag("error_settings_button"),
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Settings,
                    contentDescription = null,
                    tint = IceCyan,
                    modifier = Modifier.size(17.dp)
                )
                Spacer(modifier = Modifier.size(8.dp))
                Text(
                    text = "서버 변경 · 설정 열기",
                    style = MaterialTheme.typography.titleSmall,
                    color = OnObsidianPrimary
                )
            }
            Text(
                text = serverUrl,
                style = MaterialTheme.typography.labelSmall,
                color = CoolIndigoBright
            )
        }
    }
}
