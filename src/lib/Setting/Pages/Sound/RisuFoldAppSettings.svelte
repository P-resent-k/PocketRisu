<script module lang="ts">
    export interface RisuFoldAppState {
        versionName: string;
        activeServerUrl: string;
        keepAliveEnabled: boolean;
        nowBarLiveEnabled: boolean;
        nowBarAvatarEnabled: boolean;
        replyAlertsEnabled: boolean;
        desktopModeEnabled: boolean;
        textZoomPercent: number;
        hasNotificationPermission: boolean;
        canPostPromotedNowBar: boolean;
        isBatteryOptimizationIgnored: boolean;
        isKeepAliveServiceRunning: boolean;
    }
</script>

<script lang="ts">
    import { onMount } from 'svelte';
    import ShSwitch from 'src/lib/UI/GUI/ShSwitch.svelte';
    import SoundGroup from './SoundGroup.svelte';
    import SoundRow from './SoundRow.svelte';
    import { uiMode, setUiModePreference } from 'src/lib/NewUI/uiMode.svelte';

    interface RisuFoldAppBridge {
        getState(): RisuFoldAppState | null;
        subscribe(listener: (state: RisuFoldAppState) => void): () => void;
        requestState(): void;
        setPref(
            key:
                | 'keepAliveEnabled'
                | 'nowBarLiveEnabled'
                | 'nowBarAvatarEnabled'
                | 'replyAlertsEnabled'
                | 'desktopModeEnabled'
                | 'textZoomPercent',
            value: boolean | number
        ): void;
        openNativeSettings(): void;
        testNowBar(): void;
        reloadPage(): void;
    }

    function getBridge(): RisuFoldAppBridge | null {
        if (typeof window === 'undefined') return null;
        const candidate = (window as unknown as { __risuFoldApp?: RisuFoldAppBridge }).__risuFoldApp;
        if (!candidate || typeof candidate.setPref !== 'function') return null;
        return candidate;
    }

    const DEFAULT_STATE: RisuFoldAppState = {
        versionName: '',
        activeServerUrl: '',
        keepAliveEnabled: true,
        nowBarLiveEnabled: true,
        nowBarAvatarEnabled: true,
        replyAlertsEnabled: true,
        desktopModeEnabled: false,
        textZoomPercent: 100,
        hasNotificationPermission: true,
        canPostPromotedNowBar: false,
        isBatteryOptimizationIgnored: false,
        isKeepAliveServiceRunning: false,
    };

    const initialBridge = getBridge();
    let bridge = $state<RisuFoldAppBridge | null>(initialBridge);
    let appState = $state<RisuFoldAppState>(initialBridge?.getState() ?? DEFAULT_STATE);

    onMount(() => {
        const b = getBridge();
        bridge = b;
        if (!b) return;
        const initial = b.getState();
        if (initial) appState = initial;
        const unsub = b.subscribe((next) => {
            if (next) appState = { ...appState, ...next };
        });
        b.requestState();
        return () => {
            try { unsub(); } catch {}
        };
    });

    function togglePref(
        key:
            | 'keepAliveEnabled'
            | 'nowBarLiveEnabled'
            | 'nowBarAvatarEnabled'
            | 'replyAlertsEnabled'
            | 'desktopModeEnabled',
        value: boolean
    ) {
        if (!bridge) return;
        appState = { ...appState, [key]: value };
        bridge.setPref(key, value);
    }

    function adjustZoom(delta: number) {
        if (!bridge) return;
        const next = Math.max(80, Math.min(140, appState.textZoomPercent + delta));
        if (next === appState.textZoomPercent) return;
        appState = { ...appState, textZoomPercent: next };
        bridge.setPref('textZoomPercent', next);
    }

    function formatHost(url: string): string {
        if (!url) return '';
        try {
            return new URL(url).host;
        } catch {
            return url;
        }
    }
</script>

{#if bridge}
    <SoundGroup title="RisuFold 앱 (Android)">
        <div class="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-textcolor2">
            {#if appState.activeServerUrl}
                <span class="rounded-md border border-darkborderc bg-darkbg px-2 py-0.5 text-textcolor">
                    {formatHost(appState.activeServerUrl)}
                </span>
            {/if}
            <span class="rounded-md border border-darkborderc bg-darkbg px-2 py-0.5">
                알림 권한: {appState.hasNotificationPermission ? '허용됨' : '필요'}
            </span>
            <span class="rounded-md border border-darkborderc bg-darkbg px-2 py-0.5">
                Now Bar: {appState.canPostPromotedNowBar ? '승격 가능' : '일반 알림'}
            </span>
            <span class="rounded-md border border-darkborderc bg-darkbg px-2 py-0.5">
                배터리 예외: {appState.isBatteryOptimizationIgnored ? '설정됨' : '미설정'}
            </span>
        </div>

        <SoundRow
            label="백그라운드 연결 유지 (Keep-Alive)"
            description="앱 전환·화면 꺼짐 중에도 생성 스트림과 알림 추적을 유지합니다."
        >
            <ShSwitch
                checked={appState.keepAliveEnabled}
                onCheckedChange={(v) => togglePref('keepAliveEnabled', v)}
            />
        </SoundRow>

        <SoundRow
            label="Now Bar 실시간 진행 표시"
            description="생성 단계와 진행률을 잠금화면·상단바 라이브 알림으로 표시합니다."
            dimmed={!appState.keepAliveEnabled}
        >
            <ShSwitch
                checked={appState.nowBarLiveEnabled}
                onCheckedChange={(v) => togglePref('nowBarLiveEnabled', v)}
            />
        </SoundRow>

        <SoundRow
            label="Now Bar 캐릭터 아바타"
            description="라이브 알림과 완료 알림에 캐릭터 썸네일을 표시합니다."
            dimmed={!appState.keepAliveEnabled || !appState.nowBarLiveEnabled}
        >
            <ShSwitch
                checked={appState.nowBarAvatarEnabled}
                onCheckedChange={(v) => togglePref('nowBarAvatarEnabled', v)}
            />
        </SoundRow>

        <SoundRow
            label="답변 완료 알림"
            description="백그라운드에서 응답이 끝나면 알림을 띄웁니다."
        >
            <ShSwitch
                checked={appState.replyAlertsEnabled}
                onCheckedChange={(v) => togglePref('replyAlertsEnabled', v)}
            />
        </SoundRow>

        <SoundRow
            label="모바일·폴더블 반응형 UI"
            description="RisuPost식 3단계 반응형 화면(홈·48px 상단바·채팅 패널)을 사용합니다. 끄면 클래식 UI로 전환됩니다."
        >
            <ShSwitch
                checked={uiMode.effective === 'new'}
                onCheckedChange={(v) => setUiModePreference(v ? 'new' : 'classic')}
            />
        </SoundRow>

        <SoundRow
            label="데스크톱 모드"
            description="넓은 데스크톱 레이아웃 User-Agent로 페이지를 표시합니다."
        >
            <ShSwitch
                checked={appState.desktopModeEnabled}
                onCheckedChange={(v) => togglePref('desktopModeEnabled', v)}
            />
        </SoundRow>

        <SoundRow
            label="텍스트 크기 배율"
            description="WebView 기본 글자 크기를 조절합니다 (80%–140%)."
        >
            <div class="flex items-center gap-1.5">
                <button
                    type="button"
                    class="rounded-md border border-darkborderc bg-darkbg px-2.5 py-1 text-xs text-textcolor hover:border-borderc disabled:opacity-40"
                    disabled={appState.textZoomPercent <= 80}
                    onclick={() => adjustZoom(-5)}
                >
                    −
                </button>
                <span class="min-w-11 text-center text-xs font-medium text-textcolor">
                    {appState.textZoomPercent}%
                </span>
                <button
                    type="button"
                    class="rounded-md border border-darkborderc bg-darkbg px-2.5 py-1 text-xs text-textcolor hover:border-borderc disabled:opacity-40"
                    disabled={appState.textZoomPercent >= 140}
                    onclick={() => adjustZoom(5)}
                >
                    +
                </button>
            </div>
        </SoundRow>

        <div class="mt-3 flex flex-wrap gap-2">
            <button
                type="button"
                class="rounded-md border border-darkborderc bg-darkbg px-3 py-1.5 text-xs font-medium text-textcolor hover:border-borderc"
                onclick={() => bridge?.openNativeSettings()}
            >
                서버·권한·고급 설정 열기
            </button>
            <button
                type="button"
                class="rounded-md border border-darkborderc bg-darkbg px-3 py-1.5 text-xs text-textcolor2 hover:border-borderc hover:text-textcolor"
                onclick={() => bridge?.testNowBar()}
            >
                Now Bar 테스트
            </button>
            <button
                type="button"
                class="rounded-md border border-darkborderc bg-darkbg px-3 py-1.5 text-xs text-textcolor2 hover:border-borderc hover:text-textcolor"
                onclick={() => bridge?.reloadPage()}
            >
                새로고침
            </button>
        </div>
    </SoundGroup>
{/if}
