(function() {
    // Document-start scripts also run in same-origin iframes, whose messages native code ignores
    if (window !== window.top) return;
    if (window.__risuFoldBridgeV7Installed) {
        if (typeof window.__risuFoldRetryHooks === 'function') {
            window.__risuFoldRetryHooks();
        }
        return;
    }
    window.__risuFoldBridgeV7Installed = true;

    // Origin-scoped WebMessageListener adapter (preferred) with fallback for unit tests / legacy WebView
    var channel = window.RisuFoldChannel;
    var postChannel = function(payload) {
        try {
            if (channel && typeof channel.postMessage === 'function') {
                channel.postMessage(JSON.stringify(payload));
            }
        } catch (e) {}
    };
    var bridge = window.RisuNativeBridge || (channel ? {
        onDebugTrace: function(message) {
            postChannel({ type: 'debug-trace', message: message || '' });
        },
        onBridgeReady: function() {
            postChannel({ type: 'bridge-ready' });
        },
        onWebNotification: function(title, body) {
            postChannel({ type: 'web-notification', title: title || '', body: body || '' });
        },
        onStageChanged: function(stageName, characterName, auxCompleted, auxTotal) {
            postChannel({
                type: 'stage-changed',
                stageName: stageName || '',
                characterName: characterName || '',
                auxCompleted: auxCompleted || 0,
                auxTotal: auxTotal || 0
            });
            trySendPortrait(characterName);
        },
        onHudTelemetry: function(stageName, characterName, roleLabel, thinkTokens, outputTokens, tokPerSec, auxCompleted, auxTotal, forceOverride) {
            postChannel({
                type: 'hud-telemetry',
                stageName: stageName || '',
                characterName: characterName || '',
                roleLabel: roleLabel || '',
                thinkTokens: thinkTokens || 0,
                outputTokens: outputTokens || 0,
                tokPerSec: tokPerSec || '',
                auxCompleted: auxCompleted || 0,
                auxTotal: auxTotal || 0,
                forceOverride: !!forceOverride
            });
            trySendPortrait(characterName);
        },
        onTurnCompleted: function(characterName, preview, auxTotal) {
            postChannel({
                type: 'turn-completed',
                characterName: characterName || '',
                preview: preview || '',
                auxTotal: auxTotal || 0
            });
            trySendPortrait(characterName);
        },
        onTurnFailed: function(reason) {
            postChannel({ type: 'turn-failed', reason: reason || '' });
        },
        onBlobDownload: function(dataUrl, mimeType, fileName) {
            postChannel({
                type: 'blob-download',
                dataUrl: dataUrl || '',
                mimeType: mimeType || 'application/octet-stream',
                fileName: fileName || ''
            });
        },
        onCharacterAvatar: function(characterName, jpegBase64) {
            postChannel({
                type: 'character-avatar',
                characterName: characterName || '',
                jpeg: jpegBase64 || ''
            });
        },
        postDownloadChunked: function(payload) {
            postChannel(payload);
        }
    } : null);
    if (!bridge) return;

    // Portrait extraction for Now Bar Live Updates (same-origin / data: only, 48x48 JPEG <= 2KB)
    var lastPortraitKey = '';
    var portraitInFlight = false;
    function findPortraitSrc(title) {
        try {
            var rows = document.querySelectorAll('.risu-chat');
            var candidates = {};
            var count = 0;
            var single = null;
            for (var i = 0; i < rows.length; i++) {
                var row = rows[i];
                var icon = row.querySelector('.shadow-lg.bg-textcolor2[style], [data-character-avatar], img[alt*="char" i]');
                if (!icon || icon.closest('.chattext') || !icon.getClientRects || !icon.getClientRects().length) continue;
                var label = row.querySelector('.chat-width.text-xl > span, span.text-lg, span.text-xl, h2');
                var name = label ? String(label.textContent || '').trim() : '';
                if (title && name && name !== title) continue;
                var isChar = (row.dataset && (row.dataset.role === 'char' || row.dataset.chatIndex === '-1')) ||
                    !!row.querySelector('.button-icon-reroll, .rounded-tl-none') || (title && name === title);
                if (!isChar || (row.dataset && row.dataset.role === 'user') || row.querySelector('.rounded-tr-none')) continue;
                var css = (typeof window.getComputedStyle === 'function') ? window.getComputedStyle(icon).backgroundImage : '';
                var match = /^url\(["']?(.*?)["']?\)$/.exec(css || '');
                var src = icon.currentSrc || icon.src || (match && match[1]);
                if (!src || src.indexOf('/none.webp') !== -1) continue;
                var url = new URL(src, location.href);
                if (url.origin === location.origin || url.protocol === 'data:') {
                    if (!candidates[url.href]) {
                        candidates[url.href] = true;
                        count += 1;
                        single = url.href;
                    }
                }
            }
            return count === 1 ? single : null;
        } catch (e) {
            return null;
        }
    }

    function trySendPortrait(characterName) {
        try {
            if (!characterName || characterName === 'RisuAI' || portraitInFlight) return;
            var src = findPortraitSrc(characterName);
            if (!src) return;
            var key = characterName + '|' + src.slice(0, 128);
            if (key === lastPortraitKey) return;
            portraitInFlight = true;
            var img = new Image();
            img.onload = function() {
                try {
                    var side = Math.min(img.naturalWidth || 0, img.naturalHeight || 0);
                    if (!side) return;
                    var canvas = document.createElement('canvas');
                    canvas.width = 48;
                    canvas.height = 48;
                    var ctx = canvas.getContext('2d');
                    if (!ctx) return;
                    ctx.drawImage(
                        img,
                        ((img.naturalWidth - side) / 2),
                        ((img.naturalHeight - side) / 2),
                        side, side, 0, 0, 48, 48
                    );
                    var qualities = [0.72, 0.5, 0.32];
                    for (var q = 0; q < qualities.length; q++) {
                        var jpeg = canvas.toDataURL('image/jpeg', qualities[q]).split(',')[1];
                        if (jpeg && jpeg.length <= 2800) {
                            lastPortraitKey = key;
                            if (typeof bridge.onCharacterAvatar === 'function') {
                                bridge.onCharacterAvatar(characterName, jpeg);
                            }
                            break;
                        }
                    }
                } catch (eDraw) {
                } finally {
                    portraitInFlight = false;
                }
            };
            img.onerror = function() { portraitInFlight = false; };
            img.src = src;
        } catch (e) {
            portraitInFlight = false;
        }
    }

    // SPA Back overlay closer. Native calls TryCloseOverlay, and if that answers 'pending' calls
    // ConfirmOverlayClosed shortly after, because Svelte updates the DOM asynchronously.
    var overlaySelectors = [
        '[role="dialog"]',
        '.modal-backdrop',
        '.fixed.inset-0.z-40',
        '.fixed.inset-0.z-50',
        '.fixed.inset-0.bg-black'
    ].join(',');
    var pendingBack = null;

    function isOpenOverlay(el) {
        if (!el || !el.isConnected || el.closest('[inert], [aria-hidden="true"], [data-state="closed"]')) return false;
        if (!el.getClientRects || el.getClientRects().length === 0) return false;
        var cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }

    function stackLevel(el) {
        var level = 0;
        for (var node = el; node && node.nodeType === 1; node = node.parentElement) {
            var z = parseInt(window.getComputedStyle(node).zIndex, 10);
            if (z > level) level = z;
        }
        return level;
    }

    function findTopOverlay() {
        var nodes = document.querySelectorAll(overlaySelectors);
        var top = null;
        var topLevel = -1;
        for (var i = 0; i < nodes.length; i++) {
            if (!isOpenOverlay(nodes[i])) continue;
            var level = stackLevel(nodes[i]);
            // Equal levels: the later element in the document paints on top
            if (level >= topLevel) {
                top = nodes[i];
                topLevel = level;
            }
        }
        return top;
    }

    window.__risuFoldTryCloseOverlay = function(requestId, deadlineMs) {
        try {
            if (deadlineMs && Date.now() > deadlineMs) return false;
            if (typeof window.__risupostBack === 'function' && window.__risupostBack() === true) {
                return true;
            }
            var overlay = findTopOverlay();
            if (!overlay) return false;
            pendingBack = { id: requestId, overlay: overlay };
            var closeBtn = overlay.querySelector('button[aria-label*="close" i], button[aria-label*="닫기"], button[title*="close" i], button[title*="닫기"]');
            if (closeBtn) {
                closeBtn.click();
            } else {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
            }
            return 'pending';
        } catch (e) {}
        return false;
    };

    // True if the overlay went away or something new (e.g. an "unsaved changes" prompt) covers it
    window.__risuFoldConfirmOverlayClosed = function(requestId) {
        if (!pendingBack || pendingBack.id !== requestId) return false;
        var overlay = pendingBack.overlay;
        pendingBack = null;
        try {
            return !isOpenOverlay(overlay) || findTopOverlay() !== overlay;
        } catch (e) {
            return false;
        }
    };

    function trace(msg) {
        try {
            if (typeof bridge.onDebugTrace === 'function') {
                bridge.onDebugTrace(msg);
            }
        } catch (e) {}
    }

    var STAGE_IDLE = 'IDLE';
    var STAGE_BEFORE = 'BEFORE_REQUEST';
    var STAGE_REQUEST = 'REQUEST_STARTED';
    var STAGE_THINKING = 'THINKING';
    var STAGE_RESPONDING = 'RESPONDING';
    var STAGE_AUX = 'AUXILIARY_MODELS';

    var processStageEverDetected = false;

    var rsCards = {
        everDetected: false,
        nextId: 1,
        tracked: {},
        syncScheduled: false
    };

    var hud = {
        lastTelemetryEmitMs: 0,
        lastTelemetryKey: '',
        lastAuxSig: ''
    };

    var hook = {
        attached: false,
        api: null,
        replacersAttached: false,
        sawBeforeRequest: false,
        sawMainBeforeRequest: false,
        lastPreHelperHookMs: 0,
        lastMainHookMs: 0,
        lastAuxHookMs: 0,
        pendingAuxHookHandles: [],
        reattachTimer: null
    };

    var turn = {
        active: false,
        stage: STAGE_IDLE,
        character: 'RisuAI',
        lastKnownCharacter: '',
        mainGateUnlocked: false,
        mainGateUnlockedAtMs: 0,
        isStandaloneHelper: false,
        preCardIds: {},
        mainCardId: null,
        mainCardActive: false,
        sawProcessStage: false,
        lastProcessStage: -1,
        highestProcessStage: -1,
        stage3EnteredAtMs: 0,
        stageVanishedAtMs: 0,
        userSendArmedAtMs: 0,
        sawEditInput: false,
        mainJobConfirmed: false,
        mainJobId: null,
        mainJobPending: false,
        mainRequestActive: false,
        hookMainInFlight: false,
        mainResponseFinished: false,
        mainFinishedAtMs: 0,
        finalOutputPreview: '',
        sawThinking: false,
        sawAnswerText: false,
        preHelperActiveCount: 0,
        preHelperJobIds: {},
        activeAuxJobs: {},
        auxActiveCount: 0,
        auxTotalCount: 0,
        auxCompletedCount: 0,
        lastUserMessageText: '',
        baselineDom: { count: 0, lastVisibleText: '', lastVisibleLen: 0, lastThoughtLen: 0 },
        settleTimer: null,
        beforeRequestTimeout: null,
        domWatchInterval: null,
        lastEmitKey: ''
    };

    function cleanText(raw) {
        if (!raw) return '';
        return String(raw).replace(/\s+/g, ' ').trim();
    }

    function stripThoughtsFromText(raw) {
        if (!raw) return '';
        return cleanText(
            String(raw)
                .replace(/<Thoughts>[\s\S]*?<\/Thoughts>/gi, ' ')
                .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
                .replace(/<thinking>[\s\S]*?<\/thinking>/gi, ' ')
        );
    }

    function parseCompactInt(str) {
        if (!str) return 0;
        var raw = String(str).replace(/,/g, '').trim().toLowerCase();
        if (raw.endsWith('k')) {
            var kf = parseFloat(raw.slice(0, -1));
            return isNaN(kf) ? 0 : Math.max(0, Math.round(kf * 1000));
        }
        var n = parseInt(raw, 10);
        return isNaN(n) ? 0 : Math.max(0, n);
    }

    function extractCharacterName() {
        try {
            var api = hook.api || window.__pluginApis__;
            if (api && typeof api.getChar === 'function') {
                var ch = api.getChar();
                if (ch && typeof ch.then !== 'function' && ch.name) {
                    var nm = cleanText(ch.name);
                    if (nm.length > 0 && nm.length <= 48) {
                        turn.lastKnownCharacter = nm;
                        return nm;
                    }
                }
            }
        } catch (e0) {}

        try {
            var selectors = [
                '[data-testid="char-name"]',
                '.risu-char-name',
                '.char-name',
                'header h1',
                'header h2',
                '.text-textcolor.font-bold'
            ];
            for (var i = 0; i < selectors.length; i++) {
                var el = document.querySelector(selectors[i]);
                if (el) {
                    var t = cleanText(el.textContent);
                    if (t.length > 0 && t.length <= 42 && t.toLowerCase() !== 'risuai' && t.toLowerCase() !== 'pocketrisu') {
                        turn.lastKnownCharacter = t;
                        return t;
                    }
                }
            }
            if (turn.lastKnownCharacter) return turn.lastKnownCharacter;
            var docTitle = cleanText(document.title);
            if (docTitle && docTitle.toLowerCase() !== 'risuai' && docTitle.toLowerCase() !== 'pocketrisu') {
                return docTitle.slice(0, 40);
            }
        } catch (e) {}
        return turn.lastKnownCharacter || 'RisuAI';
    }

    // =========================================================================
    // LAYER 0A: NATIVE POCKETRISU PIPELINE STAGE READER
    // Reads `<div class="loadmove chat-process-stage-{0..4}">`
    // mounted by DefaultChatScreen.svelte during active chat generation.
    // =========================================================================

    function readProcessStage() {
        try {
            var els = document.querySelectorAll('.loadmove');
            if (!els || els.length === 0) return -1;
            for (var i = 0; i < els.length; i++) {
                var el = els[i];
                if (!el || !el.isConnected) continue;
                try {
                    if (typeof window.getComputedStyle === 'function') {
                        var cs = window.getComputedStyle(el);
                        if (cs && cs.display === 'none') continue;
                    }
                } catch (eCs) {}
                var cls = String(el.className || '');
                var m = cls.match(/\bchat-process-stage-([0-4])\b/);
                if (m) {
                    processStageEverDetected = true;
                    return parseInt(m[1], 10);
                }
            }
        } catch (e) {}
        return -1;
    }

    function hasActivePocketRisuSpinner() {
        if (readProcessStage() >= 0) return true;
        try {
            var stopSelectors = [
                'button[aria-labelledby="cancel"]',
                'button[aria-label*="Stop" i]',
                'button[aria-label*="Abort" i]',
                'button[title*="Stop" i]',
                'button[title*="Abort" i]',
                '.loadmove'
            ];
            for (var i = 0; i < stopSelectors.length; i++) {
                var el = document.querySelector(stopSelectors[i]);
                if (el && el.isConnected) return true;
            }
        } catch (e) {}
        return false;
    }

    function queryChatMessageElements() {
        try {
            var nodes = document.querySelectorAll(
                '.risu-chat .chattext, .chattext, [data-chat-index] .prose, .chat-message-container .prose'
            );
            if (nodes && nodes.length > 0) return nodes;
            return document.querySelectorAll('.prose');
        } catch (e) {
            return [];
        }
    }

    function captureChatDomSnapshot() {
        var snap = { count: 0, lastVisibleText: '', lastVisibleLen: 0, lastThoughtLen: 0 };
        try {
            var nodes = queryChatMessageElements();
            if (!nodes || nodes.length === 0) return snap;
            snap.count = nodes.length;
            var lastEl = nodes[nodes.length - 1];
            if (!lastEl) return snap;

            var thoughtLen = 0;
            try {
                var thoughtNodes = lastEl.querySelectorAll('details, .thought, .thoughts, [class*="thought"]');
                for (var j = 0; j < thoughtNodes.length; j++) {
                    thoughtLen += cleanText(thoughtNodes[j].innerText || thoughtNodes[j].textContent).length;
                }
            } catch (e1) {}
            var rawAll = String(lastEl.innerText || lastEl.textContent || '');
            var tagThoughtMatches = rawAll.match(/<(?:Thoughts|think|thinking)>[\s\S]*?(?:<\/(?:Thoughts|think|thinking)>|$)/gi);
            if (tagThoughtMatches) {
                for (var k = 0; k < tagThoughtMatches.length; k++) {
                    thoughtLen = Math.max(thoughtLen, tagThoughtMatches[k].length);
                }
            }
            snap.lastThoughtLen = thoughtLen;

            var clone = lastEl.cloneNode(true);
            try {
                var rm = clone.querySelectorAll('details, .thought, .thoughts, [class*="thought"]');
                for (var m = 0; m < rm.length; m++) {
                    rm[m].remove();
                }
            } catch (e2) {}
            var visibleFull = stripThoughtsFromText(clone.innerText || clone.textContent);
            snap.lastVisibleLen = visibleFull.length;
            snap.lastVisibleText = visibleFull.slice(0, 260);
        } catch (e) {}
        return snap;
    }

    function isSameAsUserMessage(text) {
        if (!text || !turn.lastUserMessageText) return false;
        var a = text.slice(0, 120);
        var b = turn.lastUserMessageText.slice(0, 120);
        return a === b || (b.length >= 8 && a.indexOf(b) === 0);
    }

    function extractLatestAssistantSnippet() {
        if (turn.finalOutputPreview && turn.finalOutputPreview.length >= 2) {
            return turn.finalOutputPreview.slice(0, 240);
        }
        var snap = captureChatDomSnapshot();
        if (snap.lastVisibleText.length >= 2 && !isSameAsUserMessage(snap.lastVisibleText)) {
            return snap.lastVisibleText.slice(0, 240);
        }
        return '';
    }

    function hasThoughtDomGrown() {
        var snap = captureChatDomSnapshot();
        if (snap.count > turn.baselineDom.count && snap.lastThoughtLen > 4) return true;
        if (snap.count === turn.baselineDom.count && snap.lastThoughtLen > turn.baselineDom.lastThoughtLen + 4) return true;
        return false;
    }

    function hasVisibleAnswerGrown() {
        var snap = captureChatDomSnapshot();
        if (!snap.lastVisibleText || isSameAsUserMessage(snap.lastVisibleText)) return false;
        // Guard against Svelte/AOS hydration where baseline was 0 on the same message count (e.g. cnt 8->8, len 0->5019)
        if (snap.count === turn.baselineDom.count && turn.baselineDom.lastVisibleLen === 0) {
            turn.baselineDom = snap;
            return false;
        }
        if (snap.count > turn.baselineDom.count && snap.lastVisibleLen >= 2) return true;
        if (turn.baselineDom.lastVisibleLen > 0 && snap.lastVisibleLen > turn.baselineDom.lastVisibleLen + 4) return true;
        return false;
    }

    function refreshBaselineDomForRequest() {
        turn.baselineDom = captureChatDomSnapshot();
    }

    function hasMainChatDomChanged() {
        return hasVisibleAnswerGrown() || hasThoughtDomGrown();
    }

    function stopDomProgressWatcher() {
        if (turn.domWatchInterval) {
            clearInterval(turn.domWatchInterval);
            turn.domWatchInterval = null;
        }
    }

    function startDomProgressWatcher() {
        if (turn.domWatchInterval) return;
        turn.domWatchInterval = setInterval(function() {
            if (!turn.active || !turn.mainGateUnlocked || turn.mainResponseFinished) {
                stopDomProgressWatcher();
                return;
            }
            // Never let DOM watcher override active `.rs-card` or race with an imminent `.rs-card` mount
            if (turn.mainCardActive || rsCards.everDetected) return;
            if (turn.mainJobConfirmed && (Date.now() - (turn.mainGateUnlockedAtMs || 0)) < 1500) return;
            if (hasVisibleAnswerGrown()) {
                turn.sawAnswerText = true;
                if (turn.stage !== STAGE_RESPONDING) {
                    var sNow = captureChatDomSnapshot();
                    trace('domWatch -> RESPONDING (cnt ' + turn.baselineDom.count + '->' + sNow.count + ', len ' + turn.baselineDom.lastVisibleLen + '->' + sNow.lastVisibleLen + ')');
                    emitStage(STAGE_RESPONDING);
                }
            } else if (hasThoughtDomGrown() && !turn.sawAnswerText) {
                turn.sawThinking = true;
                if (turn.stage === STAGE_BEFORE || turn.stage === STAGE_REQUEST) {
                    trace('domWatch -> THINKING');
                    emitStage(STAGE_THINKING);
                }
            }
        }, 320);
    }

    function clearTimers() {
        if (turn.settleTimer) {
            clearTimeout(turn.settleTimer);
            turn.settleTimer = null;
        }
        if (turn.beforeRequestTimeout) {
            clearTimeout(turn.beforeRequestTimeout);
            turn.beforeRequestTimeout = null;
        }
        stopDomProgressWatcher();
    }

    function emitStage(stage, forceOverride) {
        turn.stage = stage;
        var key = stage + '|' + turn.auxCompletedCount + '|' + turn.auxTotalCount + '|' + turn.character;
        if (!forceOverride && key === turn.lastEmitKey) return;
        turn.lastEmitKey = key;
        if (forceOverride && typeof bridge.onHudTelemetry === 'function') {
            bridge.onHudTelemetry(
                stage,
                turn.character,
                '',
                0,
                0,
                '',
                turn.auxCompletedCount,
                turn.auxTotalCount,
                true
            );
        } else {
            bridge.onStageChanged(stage, turn.character, turn.auxCompletedCount, turn.auxTotalCount);
        }
    }

    function emitHudTelemetry(stage, roleLabel, thinkTokens, outputTokens, tokPerSec, forceOverride) {
        var auxSig = turn.auxCompletedCount + '/' + turn.auxTotalCount;
        var stageChanged = (turn.stage !== stage) || (hud.lastAuxSig !== auxSig);
        turn.stage = stage;
        var now = Date.now();
        var safeRole = roleLabel || '';
        var key = stage + '|' + safeRole + '|' + (thinkTokens || 0) + '|' + (outputTokens || 0) + '|' + (tokPerSec || '') + '|' + auxSig;
        if (!stageChanged && !forceOverride && key === hud.lastTelemetryKey) return;
        if (!stageChanged && !forceOverride && (now - hud.lastTelemetryEmitMs) < 700) return;

        hud.lastTelemetryKey = key;
        hud.lastAuxSig = auxSig;
        hud.lastTelemetryEmitMs = now;
        turn.lastEmitKey = stage + '|' + turn.auxCompletedCount + '|' + turn.auxTotalCount + '|' + turn.character;

        if (typeof bridge.onHudTelemetry === 'function') {
            bridge.onHudTelemetry(
                stage,
                turn.character,
                safeRole,
                thinkTokens || 0,
                outputTokens || 0,
                tokPerSec || '',
                turn.auxCompletedCount,
                turn.auxTotalCount,
                Boolean(forceOverride)
            );
        } else {
            bridge.onStageChanged(stage, turn.character, turn.auxCompletedCount, turn.auxTotalCount);
        }
    }

    function markExistingTerminalCardsStale() {
        var keys = Object.keys(rsCards.tracked);
        for (var i = 0; i < keys.length; i++) {
            var rec = rsCards.tracked[keys[i]];
            if (rec && rec.state !== 'ACTIVE') {
                rec.alreadyTerminalOnMount = true;
                rec.mainHandledTerminal = true;
            }
        }
    }

    function startFreshTurn(initialStage, roleLabel, forceOverride) {
        var wasActive = turn.active;
        clearTimers();
        markExistingTerminalCardsStale();

        turn.active = true;
        turn.stage = STAGE_IDLE;
        turn.character = extractCharacterName();
        turn.mainGateUnlocked = false;
        turn.mainGateUnlockedAtMs = 0;
        turn.isStandaloneHelper = false;
        turn.preCardIds = {};
        turn.mainCardId = null;
        turn.mainCardActive = false;
        turn.sawProcessStage = false;
        turn.lastProcessStage = -1;
        turn.highestProcessStage = -1;
        turn.stage3EnteredAtMs = 0;
        turn.stageVanishedAtMs = 0;
        turn.sawEditInput = false;
        turn.mainJobConfirmed = false;
        turn.mainJobId = null;
        turn.mainJobPending = false;
        turn.mainRequestActive = false;
        turn.hookMainInFlight = false;
        turn.mainResponseFinished = false;
        turn.mainFinishedAtMs = 0;
        turn.finalOutputPreview = '';
        turn.sawThinking = false;
        turn.sawAnswerText = false;
        turn.preHelperActiveCount = 0;
        turn.preHelperJobIds = {};
        turn.activeAuxJobs = {};
        turn.auxActiveCount = 0;
        turn.auxTotalCount = 0;
        turn.auxCompletedCount = 0;
        turn.baselineDom = captureChatDomSnapshot();
        turn.lastEmitKey = '';
        hook.pendingAuxHookHandles = [];
        hud.lastTelemetryKey = '';
        hud.lastAuxSig = '';
        hud.lastTelemetryEmitMs = 0;

        if (initialStage) {
            var shouldForce = Boolean(forceOverride || wasActive);
            if (roleLabel || shouldForce) {
                emitHudTelemetry(initialStage, roleLabel || '', 0, 0, '', shouldForce);
            } else {
                emitStage(initialStage, false);
            }
        }
    }

    function resetTurn() {
        clearTimers();
        markExistingTerminalCardsStale();
        turn.active = false;
        turn.stage = STAGE_IDLE;
        turn.mainGateUnlocked = false;
        turn.mainGateUnlockedAtMs = 0;
        turn.isStandaloneHelper = false;
        turn.preCardIds = {};
        turn.mainCardId = null;
        turn.mainCardActive = false;
        turn.sawProcessStage = false;
        turn.lastProcessStage = -1;
        turn.highestProcessStage = -1;
        turn.stage3EnteredAtMs = 0;
        turn.stageVanishedAtMs = 0;
        turn.userSendArmedAtMs = 0;
        turn.sawEditInput = false;
        turn.mainJobConfirmed = false;
        turn.mainJobId = null;
        turn.mainJobPending = false;
        turn.mainRequestActive = false;
        turn.hookMainInFlight = false;
        turn.mainResponseFinished = false;
        turn.mainFinishedAtMs = 0;
        turn.finalOutputPreview = '';
        turn.sawThinking = false;
        turn.sawAnswerText = false;
        turn.preHelperActiveCount = 0;
        turn.preHelperJobIds = {};
        turn.activeAuxJobs = {};
        turn.auxActiveCount = 0;
        turn.auxTotalCount = 0;
        turn.auxCompletedCount = 0;
        turn.lastUserMessageText = '';
        turn.lastEmitKey = '';
        hook.pendingAuxHookHandles = [];
        hud.lastTelemetryKey = '';
        hud.lastAuxSig = '';
        hud.lastTelemetryEmitMs = 0;
    }

    function refreshBeforeRequestTimeout(ms) {
        if (turn.beforeRequestTimeout) clearTimeout(turn.beforeRequestTimeout);
        turn.beforeRequestTimeout = setTimeout(function() {
            if (!turn.active || turn.mainGateUnlocked || turn.mainResponseFinished) {
                return;
            }
            var procStage = readProcessStage();
            if (procStage >= 0 || turn.preHelperActiveCount > 0 || hasActivePreRsCard()) {
                refreshBeforeRequestTimeout(15000);
                return;
            }
            resetTurn();
            bridge.onTurnFailed('');
        }, ms || 15000);
    }

    function hasActivePreRsCard() {
        var keys = Object.keys(rsCards.tracked);
        for (var i = 0; i < keys.length; i++) {
            var rec = rsCards.tracked[keys[i]];
            if (rec && rec.state === 'ACTIVE' && turn.preCardIds[rec.id]) {
                return true;
            }
        }
        return false;
    }

    function unlockMainGate(initialStage, roleLabel, thinkTokens, outputTokens, tokPerSec, reason) {
        if (!turn.active) {
            startFreshTurn(null, '', false);
        }
        if (turn.beforeRequestTimeout) {
            clearTimeout(turn.beforeRequestTimeout);
            turn.beforeRequestTimeout = null;
        }
        if (turn.settleTimer) {
            clearTimeout(turn.settleTimer);
            turn.settleTimer = null;
        }
        var wasLocked = !turn.mainGateUnlocked;
        turn.mainGateUnlocked = true;
        if (wasLocked) {
            turn.mainGateUnlockedAtMs = Date.now();
            refreshBaselineDomForRequest();
        }
        turn.isStandaloneHelper = false;
        turn.character = extractCharacterName();
        if (wasLocked) {
            trace('unlockMainGate reason=' + (reason || '?') + ' stage=' + (initialStage || STAGE_REQUEST) + ' procStage=' + readProcessStage() + ' rsCards=' + Object.keys(rsCards.tracked).length);
        }

        var stageToEmit = initialStage || STAGE_REQUEST;
        var needForce = wasLocked || (turn.stage === STAGE_IDLE || turn.stage === STAGE_BEFORE || turn.stage === STAGE_AUX);
        emitHudTelemetry(
            stageToEmit,
            roleLabel || '메인',
            thinkTokens || 0,
            outputTokens || 0,
            tokPerSec || '',
            needForce
        );
    }

    function scheduleTurnCompletionCheck(delayMs) {
        if (turn.settleTimer) clearTimeout(turn.settleTimer);
        turn.settleTimer = setTimeout(function() {
            if (!turn.active || !turn.mainResponseFinished) return;
            if (turn.mainCardActive || turn.mainRequestActive || turn.hookMainInFlight || turn.auxActiveCount > 0) {
                return;
            }
            var procStage = readProcessStage();
            if (procStage >= 1) {
                // PocketRisu sendChat() is still executing Stage 3 post-output triggers/chatOutput
                // or Stage 4 emotion/stableDiff — wait until endGeneration() unmounts .loadmove.
                var msSinceMainDone = Date.now() - (turn.mainFinishedAtMs || 0);
                if (msSinceMainDone < 120000) {
                    scheduleTurnCompletionCheck(900);
                    return;
                }
            }
            var finalPreview = extractLatestAssistantSnippet();
            var finalChar = turn.character || extractCharacterName();
            var auxCount = turn.auxTotalCount;
            resetTurn();
            bridge.onTurnCompleted(finalChar, finalPreview, auxCount);
        }, delayMs);
    }

    function finalizeMainResponse(outputText, reason) {
        if (!turn.active || !turn.mainGateUnlocked || turn.mainResponseFinished) return;
        trace('finalizeMainResponse reason=' + (reason || '?') + ' procStage=' + readProcessStage() + ' auxActive=' + turn.auxActiveCount);
        if (typeof outputText === 'string' && outputText.length > 0) {
            var stripped = stripThoughtsFromText(outputText);
            if (stripped.length >= 2) {
                turn.finalOutputPreview = stripped.slice(0, 240);
            }
        }
        if (turn.sawAnswerText || turn.finalOutputPreview.length > 0 || hasVisibleAnswerGrown()) {
            if (turn.stage !== STAGE_RESPONDING && turn.stage !== STAGE_AUX) {
                emitStage(STAGE_RESPONDING, false);
            }
        }
        turn.mainCardActive = false;
        turn.mainRequestActive = false;
        turn.hookMainInFlight = false;
        turn.mainJobPending = false;
        turn.mainResponseFinished = true;
        turn.mainFinishedAtMs = Date.now();
        stopDomProgressWatcher();

        if (turn.auxActiveCount > 0) {
            emitStage(STAGE_AUX, false);
        } else {
            var procStage = readProcessStage();
            // If .loadmove already unmounted (endGeneration ran), settle swiftly;
            // otherwise give Stage 3/4 post-hooks room to spawn aux models.
            scheduleTurnCompletionCheck(procStage === -1 && turn.sawProcessStage ? 1200 : 1800);
        }
    }

    function beginAuxJob(jobId, modeLabel, deferEmit) {
        if (!turn.active || !turn.mainGateUnlocked || !turn.mainResponseFinished) return null;
        if (turn.settleTimer) {
            clearTimeout(turn.settleTimer);
            turn.settleTimer = null;
        }
        if (jobId && turn.activeAuxJobs[jobId]) {
            return turn.activeAuxJobs[jobId];
        }
        var handle = {
            id: jobId || ('aux_' + Date.now() + '_' + Math.random()),
            mode: modeLabel || '보조',
            settled: false,
            streamAttached: false,
            fetchBound: false
        };
        if (jobId) turn.activeAuxJobs[jobId] = handle;
        turn.auxActiveCount++;
        turn.auxTotalCount++;
        if (!deferEmit) {
            emitHudTelemetry(STAGE_AUX, handle.mode, 0, 0, '', false);
        }
        return handle;
    }

    function settleAuxJob(handle) {
        if (!handle || handle.settled) return;
        handle.settled = true;
        if (!turn.active) return;
        turn.auxActiveCount = Math.max(0, turn.auxActiveCount - 1);
        turn.auxCompletedCount = Math.min(turn.auxTotalCount, turn.auxCompletedCount + 1);
        if (turn.mainResponseFinished) {
            emitHudTelemetry(STAGE_AUX, handle.mode, 0, 0, '', false);
            if (turn.auxActiveCount === 0) {
                var procStage = readProcessStage();
                scheduleTurnCompletionCheck(procStage === -1 && turn.sawProcessStage ? 1200 : 1800);
            }
        }
    }

    function findUnboundAuxHookHandle() {
        for (var i = hook.pendingAuxHookHandles.length - 1; i >= 0; i--) {
            var h = hook.pendingAuxHookHandles[i];
            if (h && !h.settled && !h.fetchBound) {
                h.fetchBound = true;
                return h;
            }
        }
        return null;
    }

    // =========================================================================
    // LAYER 0B: POCKETRISU RequestStatusToast (.rs-card) PARSER + DUAL-ANCHOR SYNC
    // =========================================================================

    function normalizeChipKind(chipText) {
        var raw = cleanText(chipText);
        var low = raw.toLowerCase();
        if (!raw || low === 'main' || low === '메인' || /\bmain\b|메인/.test(low)) {
            return { kind: 'MAIN', label: '메인' };
        }
        if (low.indexOf('memory') !== -1 || low.indexOf('메모리') !== -1 || low.indexOf('하이파') !== -1 || low.indexOf('hypa') !== -1) {
            return { kind: 'AUX', label: '메모리' };
        }
        if (low.indexOf('translat') !== -1 || low.indexOf('번역') !== -1) {
            return { kind: 'AUX', label: '번역' };
        }
        if (low.indexOf('emotion') !== -1 || low.indexOf('감정') !== -1) {
            return { kind: 'AUX', label: '감정' };
        }
        if (low === 'sub' || low.indexOf('보조') !== -1 || low.indexOf('서브') !== -1 || low.indexOf('aux') !== -1) {
            return { kind: 'AUX', label: '보조' };
        }
        return { kind: 'AUX', label: raw.slice(0, 12) };
    }

    function parseRsCardElement(cardEl, prevMainStage) {
        var cls = cardEl.classList;
        var phaseEl = cardEl.querySelector('.rs-phase');
        var chipEl = cardEl.querySelector('.rs-chip');
        var rightEl = cardEl.querySelector('.rs-right');
        var detailEl = cardEl.querySelector('.rs-detail');

        var phaseText = cleanText(phaseEl ? phaseEl.textContent : '');
        var chipText = cleanText(chipEl ? chipEl.textContent : '');
        var chipInfo = normalizeChipKind(chipText);

        var isDone = cls.contains('rs-accent-success') ||
            Boolean(cardEl.querySelector('.rs-dot-success')) ||
            /^(done|완료|끝)$/i.test(phaseText);
        var isFailed = cls.contains('rs-accent-danger') ||
            Boolean(cardEl.querySelector('.rs-dot-danger, .rs-error')) ||
            /^(failed|error|실패|오류)$/i.test(phaseText);
        var isMuted = cls.contains('rs-accent-muted') ||
            Boolean(cardEl.querySelector('.rs-dot-muted'));
        var isAborted = isMuted && /cancel|abort|stop|취소|중단|중지/i.test(phaseText);
        var isStalled = isMuted && !isAborted && /stall|멈춤/i.test(phaseText);
        var isBackground = /background|백그라운드/i.test(phaseText);

        var state = 'ACTIVE';
        if (isDone) state = 'DONE';
        else if (isFailed) state = 'FAILED';
        else if (isAborted) state = 'ABORTED';

        var thinkTokens = 0;
        var outputTokens = 0;
        var tokPerSec = '';

        if (rightEl) {
            var rightText = cleanText(rightEl.textContent);
            var boldEl = rightEl.querySelector('b, strong');
            var rightVal = boldEl ? parseCompactInt(boldEl.textContent) : 0;
            if (!rightVal && rightText) {
                var numM = rightText.match(/([0-9,]+(?:\.[0-9]+)?k?)/i);
                if (numM) rightVal = parseCompactInt(numM[1]);
            }
            if (rightVal > 0) {
                if (/사고|생각|추론|think|thought/i.test(rightText)) {
                    thinkTokens = rightVal;
                } else if (/출력|응답|생성|out|resp/i.test(rightText)) {
                    outputTokens = rightVal;
                } else if (/사고|생각|추론|thinking/i.test(phaseText)) {
                    thinkTokens = rightVal;
                } else {
                    outputTokens = rightVal;
                }
            }
        }

        if (detailEl && !detailEl.classList.contains('rs-error')) {
            var detailText = cleanText(detailEl.textContent);
            var speedM = detailText.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:tok\/s|t\/s)/i);
            if (speedM) tokPerSec = speedM[1];
            var detailThinkM = detailText.match(/(?:사고|생각|추론|think|thought)\s*[:·•|\-–]?\s*([0-9,]+(?:\.[0-9]+)?k?)/i);
            if (detailThinkM) {
                thinkTokens = Math.max(thinkTokens, parseCompactInt(detailThinkM[1]));
            }
        }

        var mainStage = STAGE_REQUEST;
        if (outputTokens > 0 || /응답|responding/i.test(phaseText)) {
            mainStage = STAGE_RESPONDING;
        } else if (thinkTokens > 0 || /사고|생각|추론|thinking/i.test(phaseText)) {
            mainStage = STAGE_THINKING;
        } else if (isStalled && prevMainStage) {
            mainStage = prevMainStage;
        }

        return {
            kind: chipInfo.kind,
            roleLabel: chipInfo.label,
            state: state,
            mainStage: mainStage,
            thinkTokens: thinkTokens,
            outputTokens: outputTokens,
            tokPerSec: tokPerSec,
            phaseText: phaseText,
            isStalled: isStalled,
            isBackground: isBackground
        };
    }

    function queryAllRsCards() {
        try {
            var cards = document.querySelectorAll('.rs-card');
            if (cards && cards.length > 0) return cards;
        } catch (e) {}
        return [];
    }

    function syncPipelineState() {
        rsCards.syncScheduled = false;
        var now = Date.now();
        var procStage = readProcessStage();
        var prevProcStage = turn.lastProcessStage;
        if (procStage !== prevProcStage) {
            trace('procStage ' + prevProcStage + ' -> ' + procStage + ' (active=' + turn.active + ', gate=' + turn.mainGateUnlocked + ', mainDone=' + turn.mainResponseFinished + ')');
        }

        // -------------------------------------------------------------
        // STEP 1: Sync Native PocketRisu Process Stage (.chat-process-stage-0..4)
        // -------------------------------------------------------------
        if (procStage >= 0) {
            turn.stageVanishedAtMs = 0;

            if (procStage === 0 || procStage === 1 || procStage === 2) {
                var stagePreRole = procStage === 2 ? '메모리' : '';
                if (!turn.active) {
                    startFreshTurn(STAGE_BEFORE, stagePreRole, false);
                } else if (turn.mainResponseFinished || turn.mainGateUnlocked) {
                    // autoContinue / resendChat / consecutive new send during settleTimer
                    startFreshTurn(STAGE_BEFORE, stagePreRole, true);
                }
                turn.sawProcessStage = true;
                turn.isStandaloneHelper = false;
                turn.lastProcessStage = procStage;
                turn.highestProcessStage = Math.max(turn.highestProcessStage, procStage);
                refreshBeforeRequestTimeout(30000);
            } else if (procStage === 3) {
                if (!turn.active) {
                    startFreshTurn(STAGE_BEFORE, '', false);
                }
                turn.sawProcessStage = true;
                turn.isStandaloneHelper = false;
                if (prevProcStage < 3) {
                    turn.stage3EnteredAtMs = now;
                    refreshBaselineDomForRequest();
                }
                turn.lastProcessStage = 3;
                turn.highestProcessStage = Math.max(turn.highestProcessStage, 3);
            } else if (procStage === 4) {
                if (turn.active) {
                    turn.sawProcessStage = true;
                    turn.lastProcessStage = 4;
                    turn.highestProcessStage = 4;
                    if (turn.mainGateUnlocked && !turn.mainResponseFinished && !turn.mainCardActive) {
                        finalizeMainResponse('');
                    }
                }
            }
        } else {
            turn.lastProcessStage = -1;
            if (turn.active && turn.sawProcessStage) {
                if (!turn.stageVanishedAtMs) {
                    turn.stageVanishedAtMs = now;
                }
                if (turn.mainResponseFinished) {
                    if (turn.auxActiveCount === 0 && !turn.settleTimer) {
                        scheduleTurnCompletionCheck(1200);
                    }
                } else if (!turn.mainCardActive && !turn.mainRequestActive && !turn.hookMainInFlight && (now - turn.stageVanishedAtMs >= 700)) {
                    if (turn.mainGateUnlocked && (turn.sawAnswerText || turn.finalOutputPreview.length > 0 || hasVisibleAnswerGrown())) {
                        finalizeMainResponse('');
                    } else {
                        // Aborted via Stop button or Stage 1/2/3 error returned early
                        resetTurn();
                        bridge.onTurnFailed('');
                        return;
                    }
                }
            }
        }

        // -------------------------------------------------------------
        // STEP 2: Sync `.rs-card` DOM elements (by unique DOM node identity)
        // -------------------------------------------------------------
        var domCards = queryAllRsCards();
        var presentIds = {};
        var currentList = [];

        for (var i = 0; i < domCards.length; i++) {
            var el = domCards[i];
            if (!el || !el.isConnected) continue;
            var cid = el.__rfCardId;
            if (!cid) {
                cid = 'rc_' + (rsCards.nextId++);
                el.__rfCardId = cid;
            }
            presentIds[cid] = true;
            rsCards.everDetected = true;

            var prevRec = rsCards.tracked[cid];
            var info = parseRsCardElement(el, prevRec ? prevRec.mainStage : null);
            var rec = prevRec;
            if (!rec) {
                rec = {
                    id: cid,
                    el: el,
                    kind: info.kind,
                    roleLabel: info.roleLabel,
                    state: info.state,
                    phaseText: info.phaseText,
                    mainStage: info.mainStage,
                    thinkTokens: info.thinkTokens,
                    outputTokens: info.outputTokens,
                    tokPerSec: info.tokPerSec,
                    isStalled: info.isStalled,
                    isBackground: info.isBackground,
                    alreadyTerminalOnMount: (info.state !== 'ACTIVE'),
                    mainHandledTerminal: (info.state !== 'ACTIVE'),
                    auxHandle: null,
                    createdAtMs: now,
                    lastSeenMs: now
                };
                rsCards.tracked[cid] = rec;
                trace('rs-card MOUNT id=' + cid + ' kind=' + rec.kind + ' role=' + rec.roleLabel + ' state=' + rec.state + ' mainStage=' + rec.mainStage + ' phase="' + info.phaseText + '" think=' + rec.thinkTokens + ' out=' + rec.outputTokens + ' speed=' + rec.tokPerSec + ' procStage=' + procStage);
            } else {
                var prevState = rec.state;
                var prevPhase = rec.phaseText;
                rec.el = el;
                rec.kind = info.kind;
                rec.roleLabel = info.roleLabel;
                rec.state = info.state;
                rec.phaseText = info.phaseText;
                rec.mainStage = info.mainStage;
                rec.tokPerSec = info.tokPerSec;
                rec.isStalled = info.isStalled;
                rec.isBackground = info.isBackground;
                rec.lastSeenMs = now;
                if (prevState !== info.state) {
                    trace('rs-card STATE id=' + cid + ' kind=' + rec.kind + ' ' + prevState + '->' + info.state + ' phase="' + info.phaseText + '" think=' + info.thinkTokens + ' out=' + info.outputTokens);
                } else if (prevPhase !== info.phaseText && (info.isStalled || /재시도|retry/i.test(info.phaseText))) {
                    trace('rs-card PHASE id=' + cid + ' kind=' + rec.kind + ' phase="' + info.phaseText + '"');
                }

                // Toast revival (retry/fallback reused the same generationId)
                if (prevState !== 'ACTIVE' && info.state === 'ACTIVE') {
                    rec.alreadyTerminalOnMount = false;
                    rec.mainHandledTerminal = false;
                    rec.thinkTokens = info.thinkTokens;
                    rec.outputTokens = info.outputTokens;
                    if (rec.auxHandle && rec.auxHandle.settled) {
                        rec.auxHandle = null;
                    }
                } else {
                    rec.thinkTokens = Math.max(rec.thinkTokens, info.thinkTokens);
                    rec.outputTokens = Math.max(rec.outputTokens, info.outputTokens);
                }
            }
            currentList.push(rec);
        }

        // Clean up dismissed / swiped cards
        var trackedKeys = Object.keys(rsCards.tracked);
        for (var k = 0; k < trackedKeys.length; k++) {
            var tid = trackedKeys[k];
            if (!presentIds[tid]) {
                var gone = rsCards.tracked[tid];
                if (gone) {
                    if (gone.auxHandle && !gone.auxHandle.settled) {
                        settleAuxJob(gone.auxHandle);
                    }
                    if (gone.id === turn.mainCardId && turn.mainCardActive && !gone.mainHandledTerminal) {
                        turn.mainCardActive = false;
                        if (readProcessStage() !== 3 && (turn.sawAnswerText || hasVisibleAnswerGrown())) {
                            finalizeMainResponse('');
                        }
                    }
                }
                delete rsCards.tracked[tid];
            }
        }

        // -------------------------------------------------------------
        // STEP 3: Dual-Anchor Strict Main-Gate Evaluation
        // -------------------------------------------------------------
        var inHardPreLock = (procStage === 0 || procStage === 1 || procStage === 2);
        var waitingForSendChatMount = (
            procStage === -1 &&
            !turn.sawProcessStage &&
            turn.userSendArmedAtMs > 0 &&
            (now - turn.userSendArmedAtMs) < 15000 &&
            !turn.mainJobConfirmed &&
            (processStageEverDetected || (hook.attached && !turn.sawEditInput))
        );

        // --- CASE A: HARD PRE-MAIN LOCK (Stage 0 / 1 / 2 or pre-sendChat input trigger) ---
        if (inHardPreLock || waitingForSendChatMount) {
            var activePreCard = null;
            for (var p = 0; p < currentList.length; p++) {
                var pc = currentList[p];
                if (pc.alreadyTerminalOnMount) continue;
                // Record EVERY card born before Stage 3 (including Lua onStart `LLM()` with chip '메인')
                // so 4s retention can NEVER falsely unlock Main-Gate or count as post-main Aux!
                turn.preCardIds[pc.id] = true;
                if (pc.state === 'ACTIVE') {
                    activePreCard = pc;
                }
            }

            if (activePreCard) {
                var preRole = activePreCard.kind === 'MAIN'
                    ? '스크립트'
                    : (activePreCard.roleLabel || (procStage === 2 ? '메모리' : '전처리'));
                emitHudTelemetry(
                    STAGE_BEFORE,
                    preRole,
                    activePreCard.thinkTokens,
                    activePreCard.outputTokens,
                    activePreCard.tokPerSec,
                    false
                );
            } else if (turn.active && !turn.mainGateUnlocked) {
                var fallbackPreRole = procStage === 2 ? '메모리' : '';
                emitHudTelemetry(STAGE_BEFORE, fallbackPreRole, 0, 0, '', false);
            }
            return;
        }

        // --- CASE B: MAIN GATE STILL LOCKED (Stage 3 or Stage -1) ---
        if (!turn.mainGateUnlocked) {
            var candidateActiveMain = null;
            var candidateDoneMain = null;
            var candidateFailedMain = null;
            var activeNonMainCard = null;

            for (var m = 0; m < currentList.length; m++) {
                var c = currentList[m];
                if (c.alreadyTerminalOnMount || turn.preCardIds[c.id]) continue;

                if (c.kind === 'MAIN') {
                    if (c.state === 'ACTIVE') {
                        candidateActiveMain = c;
                    } else if (!c.mainHandledTerminal) {
                        if (c.state === 'DONE') candidateDoneMain = c;
                        else candidateFailedMain = c;
                    }
                } else if (c.state === 'ACTIVE') {
                    activeNonMainCard = c;
                }
            }

            // Anchor 1 (Highest precision): Active non-pre MAIN `.rs-card` unlocks Main-Gate!
            if (candidateActiveMain) {
                turn.mainCardId = candidateActiveMain.id;
                turn.mainCardActive = true;
                var mStage = candidateActiveMain.mainStage;
                if (mStage === STAGE_RESPONDING) turn.sawAnswerText = true;
                else if (mStage === STAGE_THINKING) turn.sawThinking = true;
                unlockMainGate(
                    mStage,
                    candidateActiveMain.roleLabel || '메인',
                    candidateActiveMain.thinkTokens,
                    candidateActiveMain.outputTokens,
                    candidateActiveMain.tokPerSec,
                    'rs-card-active-MAIN:' + candidateActiveMain.id
                );
                return;
            }

            // Ultra-fast non-streaming main response that already completed on mount
            if (candidateDoneMain && (procStage === 3 || procStage === 4 || (turn.active && !turn.isStandaloneHelper))) {
                candidateDoneMain.mainHandledTerminal = true;
                turn.mainCardId = candidateDoneMain.id;
                turn.mainCardActive = false;
                if (candidateDoneMain.outputTokens > 0) turn.sawAnswerText = true;
                unlockMainGate(STAGE_RESPONDING, '메인', candidateDoneMain.thinkTokens, candidateDoneMain.outputTokens, candidateDoneMain.tokPerSec);
                finalizeMainResponse('');
                return;
            }

            if (candidateFailedMain && turn.active && !turn.isStandaloneHelper) {
                candidateFailedMain.mainHandledTerminal = true;
                resetTurn();
                bridge.onTurnFailed(candidateFailedMain.state === 'ABORTED' ? '요청이 취소되었습니다.' : '요청에 실패했습니다.');
                return;
            }

            // Non-MAIN card while Main-Gate is locked (either early Stage 3 or standalone translate/memory)
            if (activeNonMainCard) {
                turn.preCardIds[activeNonMainCard.id] = true;
                if (!turn.active) {
                    startFreshTurn(STAGE_BEFORE, activeNonMainCard.roleLabel, false);
                    if (procStage === -1) {
                        turn.isStandaloneHelper = true;
                    }
                }
                refreshBeforeRequestTimeout(25000);
                emitHudTelemetry(
                    STAGE_BEFORE,
                    activeNonMainCard.roleLabel,
                    activeNonMainCard.thinkTokens,
                    activeNonMainCard.outputTokens,
                    activeNonMainCard.tokPerSec,
                    false
                );
                return;
            }

            // Standalone non-main task finished cleanly -> silent reset to CONNECTED (no false alert!)
            if (turn.active && turn.isStandaloneHelper && !hasActivePreRsCard()) {
                resetTurn();
                bridge.onTurnFailed('');
                return;
            }

            // Anchor 2 (Classic model / showRequestStatus=false / MCP tool loop):
            // NEVER unlock on `beforeRequest` hook or a blind timer (beforeRequest plugins can take 15-20s!).
            // Only unlock when an ACTUAL main network request (`mainJobConfirmed` or `mainRequestActive`) starts in Stage 3.
            if (procStage === 3 && !turn.mainResponseFinished) {
                if (turn.mainRequestActive || turn.mainJobConfirmed) {
                    unlockMainGate(STAGE_REQUEST, '메인', 0, 0, '', 'stage3-net(req=' + turn.mainRequestActive + ',job=' + turn.mainJobConfirmed + ')');
                    startDomProgressWatcher();
                }
            }
            return;
        }

        // --- CASE C: MAIN GATE UNLOCKED & MAIN RESPONSE STILL IN FLIGHT ---
        if (turn.mainGateUnlocked && !turn.mainResponseFinished) {
            var trackedMain = turn.mainCardId ? rsCards.tracked[turn.mainCardId] : null;
            if (!trackedMain) {
                // Attach if a MAIN `.rs-card` mounted slightly after Stage 3 fallback unlocked
                for (var u = 0; u < currentList.length; u++) {
                    var uc = currentList[u];
                    if (uc.kind === 'MAIN' && !uc.alreadyTerminalOnMount && !turn.preCardIds[uc.id] && uc.state === 'ACTIVE') {
                        trackedMain = uc;
                        turn.mainCardId = uc.id;
                        break;
                    }
                }
            }

            if (trackedMain) {
                if (trackedMain.state === 'ACTIVE') {
                    turn.mainCardActive = true;
                    var resolvedStage = trackedMain.mainStage;
                    if (resolvedStage === STAGE_RESPONDING) {
                        turn.sawAnswerText = true;
                    } else if (resolvedStage === STAGE_THINKING) {
                        turn.sawThinking = true;
                    } else if (turn.sawAnswerText && trackedMain.outputTokens > 0) {
                        resolvedStage = STAGE_RESPONDING;
                    } else if (turn.sawThinking && trackedMain.thinkTokens > 0) {
                        resolvedStage = STAGE_THINKING;
                    }
                    emitHudTelemetry(
                        resolvedStage,
                        trackedMain.roleLabel || '메인',
                        trackedMain.thinkTokens,
                        trackedMain.outputTokens,
                        trackedMain.tokPerSec,
                        false
                    );
                } else if (!trackedMain.mainHandledTerminal) {
                    trackedMain.mainHandledTerminal = true;
                    turn.mainCardActive = false;
                    if (trackedMain.state === 'DONE') {
                        if (trackedMain.outputTokens > 0) turn.sawAnswerText = true;
                        finalizeMainResponse('', 'rs-card-DONE:' + trackedMain.id);
                    } else {
                        resetTurn();
                        bridge.onTurnFailed(trackedMain.state === 'ABORTED' ? '요청이 취소되었습니다.' : '요청에 실패했습니다.');
                        return;
                    }
                }
            }
            return;
        }

        // --- CASE D: POST-MAIN AUXILIARY MODELS (Stage 5) ---
        if (turn.mainResponseFinished) {
            var activeAuxCard = null;
            for (var a = 0; a < currentList.length; a++) {
                var ac = currentList[a];
                // Strictly ignore the finished main card, pre-main cards (4s retention), and stale cards
                if (ac.id === turn.mainCardId || turn.preCardIds[ac.id] || ac.alreadyTerminalOnMount) {
                    continue;
                }
                var auxLabel = ac.kind === 'MAIN' ? '후처리' : (ac.roleLabel || '보조');
                if (ac.state === 'ACTIVE') {
                    if (!ac.auxHandle) {
                        ac.auxHandle = beginAuxJob(ac.id, auxLabel, true);
                    }
                    // Prefer an active aux card that actually has live streaming tokens/speed
                    var acHasLiveMetrics = (ac.outputTokens > 0 || ac.thinkTokens > 0 || Boolean(ac.tokPerSec));
                    var prevHasLiveMetrics = activeAuxCard && (activeAuxCard.outputTokens > 0 || activeAuxCard.thinkTokens > 0 || Boolean(activeAuxCard.tokPerSec));
                    if (!activeAuxCard || acHasLiveMetrics || !prevHasLiveMetrics) {
                        activeAuxCard = ac;
                    }
                } else {
                    if (ac.auxHandle && !ac.auxHandle.settled) {
                        settleAuxJob(ac.auxHandle);
                    }
                }
            }

            if (activeAuxCard) {
                var activeAuxLabel = activeAuxCard.kind === 'MAIN' ? '후처리' : (activeAuxCard.roleLabel || '보조');
                emitHudTelemetry(
                    STAGE_AUX,
                    activeAuxLabel,
                    activeAuxCard.thinkTokens,
                    activeAuxCard.outputTokens,
                    activeAuxCard.tokPerSec,
                    false
                );
            }
        }
    }

    function schedulePipelineSync() {
        if (rsCards.syncScheduled) return;
        rsCards.syncScheduled = true;
        setTimeout(syncPipelineState, 40);
    }

    // Observe `.loadmove` stage class changes AND sonner `.rs-card` lifecycle instantly
    try {
        if (typeof MutationObserver !== 'undefined' && document.documentElement) {
            var pipelineObserver = new MutationObserver(function(mutations) {
                for (var i = 0; i < mutations.length; i++) {
                    var mut = mutations[i];
                    if (mut.type === 'attributes') {
                        var tgt = mut.target;
                        if (tgt && tgt.classList && (
                            tgt.classList.contains('rs-card') ||
                            tgt.classList.contains('rs-dot') ||
                            tgt.classList.contains('loadmove')
                        )) {
                            schedulePipelineSync();
                            return;
                        }
                    } else if (mut.addedNodes && mut.addedNodes.length > 0) {
                        for (var j = 0; j < mut.addedNodes.length; j++) {
                            var node = mut.addedNodes[j];
                            if (node && node.nodeType === 1) {
                                if (
                                    (node.classList && (node.classList.contains('rs-card') || node.classList.contains('loadmove'))) ||
                                    (node.hasAttribute && (node.hasAttribute('data-sonner-toast') || node.hasAttribute('data-sonner-toaster'))) ||
                                    (node.querySelector && node.querySelector('.rs-card, .loadmove'))
                                ) {
                                    schedulePipelineSync();
                                    return;
                                }
                            }
                        }
                    } else if (mut.removedNodes && mut.removedNodes.length > 0 && (rsCards.everDetected || turn.sawProcessStage)) {
                        schedulePipelineSync();
                        return;
                    }
                }
            });
            pipelineObserver.observe(document.documentElement, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class']
            });
        }
    } catch (eObs) {}

    setInterval(syncPipelineState, 200);

    // =========================================================================
    // LAYER 1: DIRECT `window.__pluginApis__` HOOKS (+ `chatOutput` & `onUnload` REATTACH)
    // PocketRisu always initializes `globalThis.__pluginApis__` at boot even with 0 plugins.
    // =========================================================================

    function normalizeModelMode(mode) {
        return String(mode || '').trim().toLowerCase();
    }

    function isMainModelMode(mode) {
        var m = normalizeModelMode(mode);
        return m === 'model' || m === 'main' || m === 'chat';
    }

    function onHookEditInput(content) {
        try {
            turn.userSendArmedAtMs = Date.now();
            if (!turn.active || turn.mainResponseFinished) {
                startFreshTurn(STAGE_BEFORE, '', turn.active && turn.mainResponseFinished);
            }
            turn.sawEditInput = true;
            if (typeof content === 'string' && content.trim().length > 0) {
                turn.lastUserMessageText = cleanText(content).slice(0, 200);
            }
            refreshBeforeRequestTimeout(25000);
        } catch (e) {}
    }

    function onHookBeforeRequest(mode) {
        try {
            hook.sawBeforeRequest = true;
            var now = Date.now();
            var procStage = readProcessStage();

            // HARD PRE-MAIN LOCK: During Stage 0/1/2 (e.g. Lua onStart `LLM()`, HypaV3),
            // NEVER unlock Main-Gate even if `mode === 'model'`!
            if (procStage === 0 || procStage === 1 || procStage === 2) {
                hook.lastPreHelperHookMs = now;
                if (!turn.active) startFreshTurn(STAGE_BEFORE, procStage === 2 ? '메모리' : '', false);
                turn.preHelperActiveCount++;
                refreshBeforeRequestTimeout(30000);
                return;
            }

            if (isMainModelMode(mode) && !turn.mainResponseFinished) {
                // Guard against Lua `input` trigger calling `LLM()` before sendChat mounts `.loadmove`
                if (procStage === -1 && processStageEverDetected && !turn.sawProcessStage && !turn.mainJobConfirmed) {
                    hook.lastPreHelperHookMs = now;
                    if (!turn.active) startFreshTurn(STAGE_BEFORE, '스크립트', false);
                    turn.preHelperActiveCount++;
                    refreshBeforeRequestTimeout(25000);
                    return;
                }
                hook.sawMainBeforeRequest = true;
                hook.lastMainHookMs = now;
                turn.hookMainInFlight = true;
                trace('hook beforeRequest(model) procStage=' + procStage + ' (holding BEFORE_REQUEST until actual net/rs-card)');
                // Do NOT unlock Main-Gate here: other `beforeRequest` plugins & `runTrigger('request')`
                // still run after our hook and may take 15-20s before the real LLM request starts.
                return;
            }

            if (!turn.mainResponseFinished) {
                hook.lastPreHelperHookMs = now;
                if (!turn.active && procStage >= 0) {
                    startFreshTurn(STAGE_BEFORE, normalizeModelMode(mode), false);
                }
                turn.preHelperActiveCount++;
                refreshBeforeRequestTimeout(25000);
            } else if (!rsCards.everDetected) {
                // Post-main auxiliary model tracking when `.rs-card` is disabled / Classic mode
                hook.lastAuxHookMs = now;
                var modeTag = normalizeModelMode(mode);
                var koTag = modeTag === 'memory' ? '메모리'
                    : (modeTag === 'translate' ? '번역'
                    : (modeTag === 'emotion' ? '감정' : '보조'));
                var h = beginAuxJob(null, koTag);
                if (h) {
                    hook.pendingAuxHookHandles.push(h);
                    setTimeout(function() {
                        if (!h.settled && !h.fetchBound) settleAuxJob(h);
                    }, 45000);
                }
            }
        } catch (e) {}
    }

    function onHookAfterRequest(content, mode) {
        try {
            if (turn.mainGateUnlocked && !turn.mainResponseFinished && isMainModelMode(mode)) {
                if (typeof content === 'string' && content.length > 0) {
                    var s = stripThoughtsFromText(content);
                    if (s.length >= 2) turn.finalOutputPreview = s.slice(0, 240);
                }
                if (!turn.mainCardActive) {
                    finalizeMainResponse(typeof content === 'string' ? content : '');
                }
            } else if (!turn.mainResponseFinished) {
                turn.preHelperActiveCount = Math.max(0, turn.preHelperActiveCount - 1);
            } else if (!rsCards.everDetected) {
                var target = null;
                for (var j = 0; j < hook.pendingAuxHookHandles.length; j++) {
                    if (hook.pendingAuxHookHandles[j] && !hook.pendingAuxHookHandles[j].settled) {
                        target = hook.pendingAuxHookHandles[j];
                        break;
                    }
                }
                if (target) settleAuxJob(target);
            }
        } catch (e) {}
    }

    function onHookEditOutput(content) {
        try {
            if (typeof content === 'string' && content.length > 0) {
                var cleaned = stripThoughtsFromText(content);
                if (cleaned.length >= 2) {
                    turn.finalOutputPreview = cleaned.slice(0, 240);
                }
            }
            if (turn.active && turn.mainGateUnlocked && !turn.mainResponseFinished && !turn.mainCardActive) {
                finalizeMainResponse(typeof content === 'string' ? content : '');
            }
        } catch (e) {}
    }

    function onHookChatOutput(payload) {
        try {
            if (!payload) return;
            if (payload.char && payload.char.name) {
                var nm = cleanText(payload.char.name);
                if (nm.length > 0 && nm.length <= 48) {
                    turn.lastKnownCharacter = nm;
                    turn.character = nm;
                }
            }
            var msgText = '';
            if (payload.chat && Array.isArray(payload.chat.message)) {
                var idx = typeof payload.messageIndex === 'number' ? payload.messageIndex : (payload.chat.message.length - 1);
                var msg = payload.chat.message[idx];
                if (msg && typeof msg.data === 'string') {
                    msgText = msg.data;
                    var stripped = stripThoughtsFromText(msgText);
                    if (stripped.length >= 2) {
                        turn.finalOutputPreview = stripped.slice(0, 240);
                    }
                }
            }
            if (turn.active && turn.mainGateUnlocked && !turn.mainResponseFinished && !turn.mainCardActive) {
                finalizeMainResponse(msgText);
            }
        } catch (e) {}
    }

    function scheduleHookReattach(oldApi) {
        if (hook.reattachTimer) clearInterval(hook.reattachTimer);
        var tries = 0;
        hook.reattachTimer = setInterval(function() {
            tries++;
            var currentApi = window.__pluginApis__ || window.Risuai || window.risuai;
            if (currentApi && currentApi !== oldApi) {
                clearInterval(hook.reattachTimer);
                hook.reattachTimer = null;
                hook.attached = false;
                tryAttachPluginHooks();
                return;
            }
            if (tries >= 60) {
                clearInterval(hook.reattachTimer);
                hook.reattachTimer = null;
            }
        }, 150);
    }

    function tryAttachPluginHooks() {
        try {
            var api = window.__pluginApis__ || window.Risuai || window.risuai;
            if (!api) return false;
            if (hook.attached && hook.api === api) return true;

            var hasReplacer = typeof api.addRisuReplacer === 'function';
            var hasScriptHandler = typeof api.addRisuScriptHandler === 'function';
            var hasChatListener = typeof api.addRisuChatListener === 'function';
            if (!hasReplacer && !hasScriptHandler && !hasChatListener) return false;

            hook.attached = true;
            hook.api = api;
            trace('hooks attached (script=' + hasScriptHandler + ', chatOut=' + hasChatListener + ', replacer=' + hasReplacer + ')');

            // These Sets are cleared on every PocketRisu loadV2Plugin() reload -> re-register on each new api
            if (hasScriptHandler) {
                api.addRisuScriptHandler('input', function(content) {
                    onHookEditInput(content);
                    return content;
                });
                api.addRisuScriptHandler('output', function(content) {
                    onHookEditOutput(content);
                    return content;
                });
            }
            if (hasChatListener) {
                api.addRisuChatListener('output', function(arg) {
                    onHookChatOutput(arg);
                });
            }
            // PocketRisu does NOT clear replacerbeforeRequest / replacerafterRequest in loadV2Plugin(),
            // so register these exactly once per page lifetime to avoid duplicate invocations.
            if (hasReplacer && !hook.replacersAttached) {
                hook.replacersAttached = true;
                api.addRisuReplacer('beforeRequest', function(content, type) {
                    onHookBeforeRequest(type);
                    return content;
                });
                api.addRisuReplacer('afterRequest', function(content, type) {
                    onHookAfterRequest(content, type);
                    return content;
                });
            }
            if (typeof api.onUnload === 'function') {
                api.onUnload(function() {
                    hook.attached = false;
                    scheduleHookReattach(api);
                });
            }
            return true;
        } catch (e) {
            return false;
        }
    }

    window.__risuFoldRetryHooks = tryAttachPluginHooks;

    if (!tryAttachPluginHooks()) {
        var hookPollCount = 0;
        var hookPollTimer = setInterval(function() {
            hookPollCount++;
            if (tryAttachPluginHooks()) {
                clearInterval(hookPollTimer);
            } else if (hookPollCount === 200) {
                // Plugins load only after login, which can take minutes: keep checking, but slowly
                clearInterval(hookPollTimer);
                hookPollTimer = setInterval(function() {
                    if (tryAttachPluginHooks()) clearInterval(hookPollTimer);
                }, 3000);
            }
        }, 300);
    }

    // =========================================================================
    // LAYER 2: STRICTLY GATED NETWORK / `/api/model-jobs` / NOTIFICATION INTEGRATION
    // Never unlocks Main-Gate during Stage 0/1/2 or on `kind: 'aux'` model-jobs.
    // =========================================================================

    function inspectStreamChunk(chunkText) {
        var result = { sawTerminal: false };
        if (!chunkText) return result;
        var text = String(chunkText);
        var lower = text.toLowerCase();

        if (
            text.indexOf('[DONE]') !== -1 ||
            /event\s*:\s*(done|complete|completed|end|finish)\b/i.test(text) ||
            /"type"\s*:\s*"(message_stop|done|completed|response\.completed)"/i.test(text) ||
            /"status"\s*:\s*"(completed|done)"/i.test(text) ||
            /"finish_reason"\s*:\s*"(stop|length|end_turn|max_tokens)"/i.test(text) ||
            /"finishReason"\s*:\s*"(STOP|MAX_TOKENS)"/.test(text)
        ) {
            result.sawTerminal = true;
        }

        if (turn.mainCardActive || !turn.active || !turn.mainGateUnlocked || turn.mainResponseFinished) {
            return result;
        }

        var hasThoughtClose = (
            lower.indexOf('</thoughts>') !== -1 ||
            lower.indexOf('</think>') !== -1 ||
            lower.indexOf('</thinking>') !== -1
        );
        var hasThoughtSignal = (
            /"reasoning_content"\s*:\s*"[^"]+/.test(text) ||
            /"reasoning"\s*:\s*"[^"]+/.test(text) ||
            /"thinking"\s*:\s*"[^"]+/.test(text) ||
            /"type"\s*:\s*"(thinking|thinking_delta|thought|reasoning)"/i.test(text) ||
            /"thought"\s*:\s*true/.test(text) ||
            lower.indexOf('<thoughts>') !== -1 ||
            lower.indexOf('<think>') !== -1 ||
            lower.indexOf('<thinking>') !== -1
        );

        var hasVisibleDelta = false;
        var lines = text.split(/\r?\n/);
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (!line || line === 'data: [DONE]' || line === '[DONE]') continue;
            var payload = line.indexOf('data:') === 0 ? line.slice(5).trim() : line;
            if (!payload || payload[0] !== '{') continue;
            try {
                var obj = JSON.parse(payload);
                if (obj.choices && obj.choices[0]) {
                    var delta = obj.choices[0].delta || obj.choices[0].message || {};
                    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) hasThoughtSignal = true;
                    if (typeof delta.reasoning === 'string' && delta.reasoning.length > 0) hasThoughtSignal = true;
                    if (typeof delta.content === 'string' && delta.content.length > 0) {
                        var cLow = delta.content.toLowerCase();
                        if (cLow.indexOf('<thoughts>') !== -1 || cLow.indexOf('<think>') !== -1 || cLow.indexOf('<thinking>') !== -1) {
                            hasThoughtSignal = true;
                        } else if (cLow.indexOf('</thoughts>') !== -1 || cLow.indexOf('</think>') !== -1 || cLow.indexOf('</thinking>') !== -1) {
                            hasThoughtClose = true;
                        } else if (!turn.sawThinking || turn.sawAnswerText) {
                            hasVisibleDelta = true;
                        }
                    }
                }
                if (obj.type === 'content_block_delta' && obj.delta) {
                    if (obj.delta.type === 'thinking_delta' && obj.delta.thinking) hasThoughtSignal = true;
                    else if (obj.delta.type === 'text_delta' && obj.delta.text) hasVisibleDelta = true;
                }
                if (obj.candidates && obj.candidates[0] && obj.candidates[0].content && obj.candidates[0].content.parts) {
                    var parts = obj.candidates[0].content.parts;
                    for (var p = 0; p < parts.length; p++) {
                        var part = parts[p];
                        if (!part || typeof part.text !== 'string' || part.text.length === 0) continue;
                        if (part.thought === true) hasThoughtSignal = true;
                        else hasVisibleDelta = true;
                    }
                }
            } catch (e) {}
        }

        if (hasThoughtClose) {
            turn.sawThinking = true;
            turn.sawAnswerText = true;
            if (turn.stage !== STAGE_RESPONDING) emitStage(STAGE_RESPONDING, false);
            return result;
        }
        if (hasThoughtSignal && !turn.sawAnswerText) {
            turn.sawThinking = true;
            if (turn.stage === STAGE_BEFORE || turn.stage === STAGE_REQUEST) emitStage(STAGE_THINKING, false);
            return result;
        }
        if (hasVisibleDelta) {
            turn.sawAnswerText = true;
            if (turn.stage !== STAGE_RESPONDING) emitStage(STAGE_RESPONDING, false);
        }
        return result;
    }

    function readHeadersLower(opts) {
        var map = {};
        try {
            if (opts && opts.headers) {
                if (opts.headers instanceof Headers) {
                    opts.headers.forEach(function(v, k) { map[k.toLowerCase()] = String(v || ''); });
                } else if (Array.isArray(opts.headers)) {
                    for (var i = 0; i < opts.headers.length; i++) {
                        var pair = opts.headers[i];
                        if (pair && pair.length >= 2) map[String(pair[0]).toLowerCase()] = String(pair[1] || '');
                    }
                } else {
                    var keys = Object.keys(opts.headers);
                    for (var j = 0; j < keys.length; j++) {
                        map[keys[j].toLowerCase()] = String(opts.headers[keys[j]] || '');
                    }
                }
            }
        } catch (e) {}
        return map;
    }

    function inspectModelJobCreateBody(opts) {
        var out = { kind: '', isStreaming: false };
        try {
            if (opts && typeof opts.body === 'string' && opts.body.length > 0) {
                var parsed = JSON.parse(opts.body);
                if (parsed && typeof parsed === 'object') {
                    out.kind = String(parsed.kind || '').toLowerCase();
                    out.isStreaming = Boolean(parsed.streaming);
                }
            }
        } catch (e) {}
        return out;
    }

    function inspectRequestBodyHints(opts) {
        var hints = { isStreaming: false, isExplicitHelper: false };
        try {
            if (!opts || typeof opts.body !== 'string' || opts.body.length === 0) return hints;
            var raw = opts.body;
            var sample = raw.length > 12000 ? (raw.slice(0, 6000) + '\n' + raw.slice(-6000)) : raw;
            var lower = sample.toLowerCase();

            if (/"stream"\s*:\s*true/.test(lower)) hints.isStreaming = true;
            if (/"(?:mode|jobtype|requesttype|purpose|slot|task|kind|category)"\s*:\s*"(?:submodel|memory|supa|hypa|translate|translation|emotion|otherax|aux|auxiliary|summary|summarize|embedding|embed|lua|trigger|autosuggest|title|helper|classifier)"/i.test(sample)) {
                hints.isExplicitHelper = true;
            }
            if ((/"input"\s*:/.test(lower) && !/"messages"\s*:/.test(lower) && !/"contents"\s*:/.test(lower)) || /"embedding/.test(lower)) {
                hints.isExplicitHelper = true;
            }
        } catch (e) {}
        return hints;
    }

    function classifyFetchRequest(urlStr, opts) {
        var method = (opts && opts.method) ? String(opts.method).toUpperCase() : 'GET';
        var url = String(urlStr || '');
        var lower = url.toLowerCase();

        var jobMatch = url.match(/\/api\/model-jobs?(?:\/([^\/?#]+))?(?:\/([^\/?#]+))?/i);
        if (jobMatch) {
            var seg1 = jobMatch[1] ? decodeURIComponent(jobMatch[1]) : null;
            var seg2 = jobMatch[2] ? decodeURIComponent(jobMatch[2]).toLowerCase() : null;
            if (method === 'DELETE' || seg2 === 'cancel' || seg2 === 'abort') {
                return { kind: 'JOB_CANCEL', jobId: seg1 };
            }
            if (seg2 === 'claim') return null;
            if (seg2 === 'stream' || (seg1 && seg1.toLowerCase() === 'stream')) {
                return {
                    kind: 'JOB_STREAM',
                    jobId: (seg1 && seg1.toLowerCase() !== 'stream') ? seg1 : null
                };
            }
            if (method === 'POST' && (!seg1 || seg1.toLowerCase() === 'start' || seg1.toLowerCase() === 'create')) {
                var bodyInfo = inspectModelJobCreateBody(opts);
                return {
                    kind: 'JOB_CREATE',
                    jobId: null,
                    modelJobKind: bodyInfo.kind, // 'main' | 'aux' | ''
                    isStreamingHint: bodyInfo.isStreaming
                };
            }
            return {
                kind: 'JOB_POLL',
                jobId: (seg1 && seg1.toLowerCase() !== 'active' && seg1.toLowerCase() !== 'list') ? seg1 : null
            };
        }

        var ignoredPaths = [
            '/api/termux-notify', '/api/asset', '/api/db', '/api/save', '/api/storage', '/api/file',
            '/api/read', '/api/write', '/api/list', '/api/check', '/api/auth', '/api/settings',
            '/api/sync', '/api/plugin', '/api/backup', '/api/pending-sends', '/api/logs'
        ];
        for (var i = 0; i < ignoredPaths.length; i++) {
            if (lower.indexOf(ignoredPaths[i]) !== -1) return null;
        }

        var headers = readHeadersLower(opts);
        var risuTargetUrl = (headers['risu-url'] || '').toLowerCase();
        var acceptHeader = (headers['accept'] || '').toLowerCase();
        var combinedTarget = lower + ' ' + risuTargetUrl;

        var isRisuProxy = (
            lower.indexOf('/proxy2') !== -1 ||
            lower.indexOf('/proxy') !== -1 ||
            Boolean(headers['risu-url']) ||
            Boolean(headers['risu-header'])
        );
        var isProviderApi = (
            combinedTarget.indexOf('completions') !== -1 ||
            combinedTarget.indexOf('generatecontent') !== -1 ||
            combinedTarget.indexOf('streamgeneratecontent') !== -1 ||
            combinedTarget.indexOf('/v1/messages') !== -1 ||
            combinedTarget.indexOf('openai.com') !== -1 ||
            combinedTarget.indexOf('anthropic.com') !== -1 ||
            combinedTarget.indexOf('openrouter.ai') !== -1 ||
            combinedTarget.indexOf('generativelanguage.googleapis.com') !== -1 ||
            combinedTarget.indexOf('deepseek.com') !== -1 ||
            combinedTarget.indexOf('x.ai') !== -1
        );
        var isHelperTarget = (
            combinedTarget.indexOf('embedding') !== -1 ||
            combinedTarget.indexOf('embedcontent') !== -1 ||
            combinedTarget.indexOf('tokenize') !== -1 ||
            combinedTarget.indexOf('translate') !== -1 ||
            combinedTarget.indexOf('/audio/') !== -1 ||
            combinedTarget.indexOf('/tts') !== -1 ||
            combinedTarget.indexOf('images/generations') !== -1 ||
            combinedTarget.indexOf('txt2img') !== -1
        );

        if (method !== 'POST' && !acceptHeader.includes('event-stream') && lower.indexOf('/stream') === -1) return null;
        if (!isRisuProxy && !isProviderApi && !isHelperTarget) return null;

        var hints = inspectRequestBodyHints(opts);
        var isExplicitHelper = isHelperTarget || hints.isExplicitHelper;

        return {
            kind: isExplicitHelper ? 'HELPER_CALL' : 'LLM_CALL',
            jobId: null,
            isExplicitHelper: isExplicitHelper
        };
    }

    // 1. Hook Web Notification API (coordinates with PocketRisu Stage 4 notification)
    try {
        var NativeNotification = function(title, options) {
            var body = (options && options.body) ? String(options.body) : extractLatestAssistantSnippet();
            var cleanedBody = stripThoughtsFromText(body);
            if (cleanedBody.length >= 2) {
                turn.finalOutputPreview = cleanedBody.slice(0, 240);
            }
            // When an active turn is being managed by Stage / .rs-card, let Stage-anchored
            // settlement complete AFTER Stage 4 emotion/stableDiff finishes.
            if (turn.active && (turn.mainCardActive || turn.auxActiveCount > 0 || readProcessStage() >= 1 || rsCards.everDetected)) {
                return;
            }
            if (turn.active) {
                resetTurn();
            }
            bridge.onWebNotification(String(title || extractCharacterName()), cleanedBody);
        };
        NativeNotification.permission = 'granted';
        NativeNotification.requestPermission = function(cb) {
            if (typeof cb === 'function') cb('granted');
            return Promise.resolve('granted');
        };
        window.Notification = NativeNotification;
    } catch (e) {}

    // 2. DOM Send / Reroll trigger for Stage 1 (BEFORE_REQUEST)
    // Always resets a lingering settling turn so consecutive turns never collide.
    function triggerBeforeRequestPhase(userInputText) {
        if (turn.active && !turn.mainResponseFinished) return;
        turn.userSendArmedAtMs = Date.now();
        startFreshTurn(STAGE_BEFORE, '', turn.active && turn.mainResponseFinished);
        if (userInputText) {
            turn.lastUserMessageText = cleanText(userInputText).slice(0, 200);
        }
        refreshBeforeRequestTimeout(25000);
    }

    document.addEventListener('keydown', function(e) {
        try {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
                if (tag === 'textarea' && cleanText(e.target.value).length > 0) {
                    triggerBeforeRequestPhase(e.target.value);
                }
            }
        } catch (err) {}
    }, true);

    document.addEventListener('click', function(e) {
        try {
            var btn = e.target && e.target.closest ? e.target.closest('button') : null;
            if (!btn) return;
            var parent = btn.parentElement;
            var nearTa = parent && (parent.querySelector('textarea') || (parent.parentElement && parent.parentElement.querySelector('textarea')));
            var nearText = nearTa ? cleanText(nearTa.value) : '';
            var hint = cleanText(
                (btn.getAttribute('aria-label') || '') + ' ' +
                (btn.getAttribute('title') || '') + ' ' +
                (btn.className || '')
            ).toLowerCase();
            if (
                hint.indexOf('button-icon-send') !== -1 ||
                hint.indexOf('send') !== -1 ||
                hint.indexOf('reroll') !== -1 ||
                hint.indexOf('regenerate') !== -1 ||
                hint.indexOf('continue') !== -1 ||
                hint.indexOf('전송') !== -1 ||
                hint.indexOf('재생성') !== -1 ||
                hint.indexOf('계속') !== -1
            ) {
                triggerBeforeRequestPhase(nearText);
                return;
            }
            if (nearTa && nearText.length > 0) {
                var rect = btn.getBoundingClientRect();
                var taRect = nearTa.getBoundingClientRect();
                if (rect.left >= taRect.right - 64) {
                    triggerBeforeRequestPhase(nearText);
                }
            }
        } catch (err) {}
    }, true);

    function handleMainStreamClose(failed, sawTerminal) {
        if (!turn.active || !turn.mainGateUnlocked) return;
        turn.mainRequestActive = false;
        if (turn.mainCardActive) return;

        setTimeout(function() {
            if (!turn.active || !turn.mainGateUnlocked || turn.mainResponseFinished || turn.mainCardActive) return;
            if (turn.mainRequestActive) return;

            var domChanged = hasMainChatDomChanged();
            var hadContent = turn.sawAnswerText || turn.sawThinking || domChanged;

            if (failed && !hadContent && readProcessStage() === -1) {
                resetTurn();
                bridge.onTurnFailed('요청이 중단되었습니다.');
                return;
            }
            if (hadContent || sawTerminal) {
                finalizeMainResponse('');
            }
        }, 220);
    }

    // 3. Intercept fetch() — peeks `/api/termux-notify` & `/api/model-jobs` (`kind: 'main'|'aux'`);
    // strictly respects Dual-Anchor Gate so pre-main calls NEVER jump to REQUEST/AUX.
    if (typeof window.fetch === 'function') {
        var originalFetch = window.fetch.bind(window);
        window.fetch = function(input, init) {
            var urlStr = '';
            try {
                urlStr = (typeof input === 'string') ? input : (input && input.url ? input.url : '');
            } catch (e) {}

            // Always capture exact character name from PocketRisu Stage 4 /api/termux-notify
            try {
                if (urlStr && urlStr.toLowerCase().indexOf('/api/termux-notify') !== -1 && init && typeof init.body === 'string') {
                    var notifyBody = JSON.parse(init.body);
                    if (notifyBody && notifyBody.character) {
                        var charName = cleanText(notifyBody.character);
                        if (charName.length > 0 && charName.length <= 48) {
                            turn.lastKnownCharacter = charName;
                            turn.character = charName;
                        }
                    }
                    return originalFetch(input, init);
                }
            } catch (eNotify) {}

            var info = classifyFetchRequest(urlStr, init);
            if (!info) return originalFetch(input, init);

            if (info.kind === 'JOB_CANCEL') {
                if (turn.active && !turn.mainCardActive && (!info.jobId || info.jobId === turn.mainJobId)) {
                    resetTurn();
                    bridge.onTurnFailed('요청이 중단되었습니다.');
                }
                return originalFetch(input, init);
            }

            // Always inspect `POST /api/model-jobs` kind ('main' vs 'aux') even when `.rs-card` is active
            if (info.kind === 'JOB_CREATE') {
                var procStageAtCreate = readProcessStage();
                trace('fetch JOB_CREATE kind=' + info.modelJobKind + ' procStage=' + procStageAtCreate + ' rsCardsEver=' + rsCards.everDetected);
                if (info.modelJobKind === 'main' && procStageAtCreate !== 0 && procStageAtCreate !== 1 && procStageAtCreate !== 2) {
                    turn.mainJobConfirmed = true;
                    if (!turn.mainResponseFinished && !turn.mainGateUnlocked) {
                        turn.mainJobPending = true;
                        unlockMainGate(STAGE_REQUEST, '메인', 0, 0, '', 'JOB_CREATE-main');
                        startDomProgressWatcher();
                    }
                    return originalFetch(input, init).then(function(response) {
                        if (response.ok) {
                            try {
                                response.clone().json().then(function(data) {
                                    var jid = data && (data.jobId || data.id || (data.job && data.job.id));
                                    if (jid && !turn.mainJobId) turn.mainJobId = jid;
                                }).catch(function() {});
                            } catch (e) {}
                        }
                        return response;
                    });
                }

                // `kind: 'aux'` model-job: NEVER unlocks Main-Gate!
                if (turn.mainResponseFinished && !rsCards.everDetected) {
                    var auxJobHandle = findUnboundAuxHookHandle() || beginAuxJob(null, '보조');
                    return originalFetch(input, init).then(function(response) {
                        if (!response.ok) { settleAuxJob(auxJobHandle); return response; }
                        try {
                            response.clone().json().then(function(data) {
                                var jid = data && (data.jobId || data.id || (data.job && data.job.id));
                                if (jid && auxJobHandle) {
                                    turn.activeAuxJobs[jid] = auxJobHandle;
                                } else {
                                    settleAuxJob(auxJobHandle);
                                }
                            }).catch(function() { settleAuxJob(auxJobHandle); });
                        } catch (e) { settleAuxJob(auxJobHandle); }
                        return response;
                    }).catch(function(err) {
                        settleAuxJob(auxJobHandle);
                        throw err;
                    });
                }

                // Pre-main `kind: 'aux'` job -> record id so its stream is ignored
                return originalFetch(input, init).then(function(response) {
                    if (response.ok) {
                        try {
                            response.clone().json().then(function(data) {
                                var jid = data && (data.jobId || data.id || (data.job && data.job.id));
                                if (jid) turn.preHelperJobIds[jid] = true;
                            }).catch(function() {});
                        } catch (e) {}
                    }
                    return response;
                });
            }

            // Once `.rs-card` is actively driving telemetry, Layer 0 owns the rest of fetch tracking
            if (rsCards.everDetected) {
                return originalFetch(input, init);
            }

            // Non-toast fallback (Classic models / showRequestStatus=false / MCP tool loop):
            // STRICTLY gated on `turn.mainGateUnlocked` (unlocked by Stage 3 or `model-jobs kind=main`)!
            if (info.kind === 'JOB_STREAM') {
                var streamJobId = info.jobId;
                if (streamJobId && turn.preHelperJobIds[streamJobId]) return originalFetch(input, init);

                if (turn.mainResponseFinished && (!streamJobId || streamJobId !== turn.mainJobId)) {
                    var auxStreamHandle = (streamJobId && turn.activeAuxJobs[streamJobId]) ||
                        findUnboundAuxHookHandle() ||
                        beginAuxJob(streamJobId, '보조');
                    if (auxStreamHandle) auxStreamHandle.streamAttached = true;
                    return originalFetch(input, init).then(function(response) {
                        if (response.body) {
                            var auxRdr = response.clone().body.getReader();
                            var drainAux = function() {
                                return auxRdr.read().then(function(r) {
                                    if (r.done) { settleAuxJob(auxStreamHandle); return; }
                                    return drainAux();
                                }).catch(function() { settleAuxJob(auxStreamHandle); });
                            };
                            drainAux();
                        } else {
                            settleAuxJob(auxStreamHandle);
                        }
                        return response;
                    }).catch(function(err) {
                        settleAuxJob(auxStreamHandle);
                        throw err;
                    });
                }

                if (!turn.mainGateUnlocked || (turn.mainJobId && streamJobId && streamJobId !== turn.mainJobId)) {
                    return originalFetch(input, init);
                }

                turn.mainRequestActive = true;
                turn.mainJobPending = false;
                var sawTerm = false;
                return originalFetch(input, init).then(function(response) {
                    if (!response.ok) { handleMainStreamClose(true, false); return response; }
                    try {
                        if (response.body) {
                            var mainRdr = response.clone().body.getReader();
                            var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
                            var pumpMain = function() {
                                return mainRdr.read().then(function(res) {
                                    if (res.done) { handleMainStreamClose(false, sawTerm); return; }
                                    if (res.value && dec) {
                                        var cr = inspectStreamChunk(dec.decode(res.value, { stream: true }));
                                        if (cr.sawTerminal) sawTerm = true;
                                    }
                                    return pumpMain();
                                }).catch(function() { handleMainStreamClose(true, sawTerm); });
                            };
                            pumpMain();
                        } else {
                            handleMainStreamClose(false, true);
                        }
                    } catch (e) { handleMainStreamClose(false, sawTerm); }
                    return response;
                }).catch(function(err) {
                    handleMainStreamClose(true, sawTerm);
                    throw err;
                });
            }

            if (info.kind === 'JOB_POLL') {
                return originalFetch(input, init);
            }

            // Direct / /proxy2 LLM_CALL or HELPER_CALL (only when `.rs-card` never detected)
            var currentProcStage = readProcessStage();
            if (currentProcStage === 0 || currentProcStage === 1 || currentProcStage === 2) {
                // Hard pre-main lock: never promote to REQUEST_STARTED or AUXILIARY_MODELS
                return originalFetch(input, init);
            }

            if (turn.mainResponseFinished) {
                var postAuxHandle = findUnboundAuxHookHandle() || beginAuxJob(null, '보조');
                return originalFetch(input, init).then(function(response) {
                    var ctAux = (response.headers && response.headers.get('content-type')) || '';
                    if (response.body && (ctAux.indexOf('event-stream') !== -1 || ctAux.indexOf('stream') !== -1)) {
                        var rdrAux = response.clone().body.getReader();
                        var pumpAux = function() {
                            return rdrAux.read().then(function(r) {
                                if (r.done) { settleAuxJob(postAuxHandle); return; }
                                return pumpAux();
                            }).catch(function() { settleAuxJob(postAuxHandle); });
                        };
                        pumpAux();
                    } else {
                        settleAuxJob(postAuxHandle);
                    }
                    return response;
                }).catch(function(err) {
                    settleAuxJob(postAuxHandle);
                    throw err;
                });
            }

            // Only inspect main LLM stream when Stage 3 starts an actual LLM network request (Classic / toast-off)
            if (!info.isExplicitHelper && currentProcStage === 3 && !turn.mainRequestActive) {
                if (!turn.mainGateUnlocked) {
                    unlockMainGate(STAGE_REQUEST, '메인', 0, 0, '', 'fetch-LLM_CALL-stage3');
                    startDomProgressWatcher();
                }
                turn.mainRequestActive = true;
                var proxySawTerminal = false;
                return originalFetch(input, init).then(function(response) {
                    if (!response.ok) { handleMainStreamClose(true, false); return response; }
                    try {
                        var ct = (response.headers && response.headers.get('content-type')) || '';
                        var isStream = response.body && (ct.indexOf('event-stream') !== -1 || ct.indexOf('stream') !== -1 || ct.indexOf('ndjson') !== -1 || ct.indexOf('octet') !== -1);
                        if (isStream) {
                            var reader = response.clone().body.getReader();
                            var decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
                            var pumpProxy = function() {
                                return reader.read().then(function(res) {
                                    if (res.done) { handleMainStreamClose(false, proxySawTerminal); return; }
                                    if (res.value && decoder) {
                                        var ir = inspectStreamChunk(decoder.decode(res.value, { stream: true }));
                                        if (ir.sawTerminal) proxySawTerminal = true;
                                    }
                                    return pumpProxy();
                                }).catch(function() { handleMainStreamClose(true, proxySawTerminal); });
                            };
                            pumpProxy();
                        } else {
                            response.clone().text().then(function(txt) {
                                var ir2 = inspectStreamChunk(txt.slice(0, 4000));
                                handleMainStreamClose(false, ir2.sawTerminal || turn.hookMainInFlight);
                            }).catch(function() {
                                handleMainStreamClose(false, turn.hookMainInFlight);
                            });
                        }
                    } catch (e) { handleMainStreamClose(false, proxySawTerminal); }
                    return response;
                }).catch(function(err) {
                    handleMainStreamClose(true, proxySawTerminal);
                    throw err;
                });
            }

            return originalFetch(input, init);
        };
    }

    // 4. Intercept blob:/data: downloads and stream in 256 KiB chunks so large exports never OOM.
    // Protocol (shared with subframe_download.js): begin{size} -> chunk{seq}* -> end{chunks}. Each
    // step waits for its native acknowledgement, so at most one chunk per download is in flight.
    var DOWNLOAD_CHUNK_BYTES = 256 * 1024;
    var DOWNLOAD_STEP_TIMEOUT_MS = 60000;
    var DOWNLOAD_COMMIT_TIMEOUT_MS = 600000;
    var REJECTED_BY_APP = {};
    var downloadWaiters = {};

    function newDownloadId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2);
    }

    var currentAppState = null;
    var appStateListeners = [];
    function notifyAppStateListeners(nextState) {
        currentAppState = nextState;
        for (var i = 0; i < appStateListeners.length; i++) {
            try { appStateListeners[i](currentAppState); } catch (e) {}
        }
    }

    if (channel && typeof channel.addEventListener === 'function') {
        channel.addEventListener('message', function(event) {
            try {
                var msg = JSON.parse(event.data);
                if (!msg) return;
                if (msg.type === 'download-ack') {
                    var settle = downloadWaiters[msg.id + '|' + msg.step + '|' + msg.seq];
                    if (settle) settle(msg.ok === true);
                    return;
                }
                if (msg.type === 'app-state' && msg.state && typeof msg.state === 'object') {
                    notifyAppStateListeners(msg.state);
                }
            } catch (e) {}
        });
    }

    // Origin-scoped native app settings bridge consumed by PocketRisu's Notification & Sound tab.
    if (channel && typeof channel.postMessage === 'function') {
        window.__risuFoldApp = {
            getState: function() { return currentAppState; },
            subscribe: function(listener) {
                if (typeof listener !== 'function') return function() {};
                appStateListeners.push(listener);
                if (currentAppState) {
                    try { listener(currentAppState); } catch (e) {}
                }
                return function() {
                    var idx = appStateListeners.indexOf(listener);
                    if (idx !== -1) appStateListeners.splice(idx, 1);
                };
            },
            requestState: function() {
                postChannel({ type: 'app-request-state' });
            },
            setPref: function(key, value) {
                if (typeof key !== 'string' || !key) return;
                postChannel({ type: 'app-set-pref', key: key, value: value });
            },
            openNativeSettings: function() {
                postChannel({ type: 'app-open-settings' });
            },
            testNowBar: function() {
                postChannel({ type: 'app-test-nowbar' });
            },
            reloadPage: function() {
                postChannel({ type: 'app-reload' });
            }
        };
    }

    function sendDownloadStep(payload, timeoutMs) {
        return new Promise(function(resolve, reject) {
            var key = payload.id + '|' + payload.type + '|' + (payload.seq === undefined ? -1 : payload.seq);
            var timer = setTimeout(function() {
                delete downloadWaiters[key];
                reject(new Error('Timed out waiting for the app'));
            }, timeoutMs);
            downloadWaiters[key] = function(ok) {
                clearTimeout(timer);
                delete downloadWaiters[key];
                if (ok) resolve(); else reject(REJECTED_BY_APP);
            };
            bridge.postDownloadChunked(payload);
        });
    }

    function streamBlobInChunks(blob, name) {
        var id = newDownloadId();
        var seq = 0;
        var sendNext = function() {
            var offset = seq * DOWNLOAD_CHUNK_BYTES;
            if (offset >= blob.size) {
                return sendDownloadStep({ type: 'download-end', id: id, chunks: seq }, DOWNLOAD_COMMIT_TIMEOUT_MS);
            }
            return blob.slice(offset, offset + DOWNLOAD_CHUNK_BYTES).arrayBuffer().then(function(buf) {
                var bytes = new Uint8Array(buf);
                var bin = '';
                for (var i = 0; i < bytes.length; i += 0x8000) {
                    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
                }
                return sendDownloadStep({ type: 'download-chunk', id: id, seq: seq, data: btoa(bin) }, DOWNLOAD_STEP_TIMEOUT_MS);
            }).then(function() {
                seq += 1;
                return sendNext();
            });
        };
        return sendDownloadStep({
            type: 'download-begin',
            id: id,
            name: name,
            mime: blob.type || 'application/octet-stream',
            size: blob.size
        }, DOWNLOAD_STEP_TIMEOUT_MS).then(sendNext).catch(function(err) {
            // The app already told the user when it was the one that rejected the download
            if (err !== REJECTED_BY_APP) reportDownloadError(id, err);
        });
    }

    function reportDownloadError(id, err) {
        if (typeof bridge.postDownloadChunked !== 'function') return;
        bridge.postDownloadChunked({ type: 'download-error', id: id, message: String((err && err.message) || err) });
    }

    // blob:null/... belongs to a sandboxed V3 plugin iframe, so only that iframe can read it
    function relayBlobDownloadToFrames(blobUrl, fileName) {
        var reqId = newDownloadId();
        var onAck = function(event) {
            var d = event.data;
            if (!d || d.__risuFoldSaveBlobAck !== true || d.reqId !== reqId) return;
            clearTimeout(timer);
            window.removeEventListener('message', onAck);
        };
        var timer = setTimeout(function() {
            window.removeEventListener('message', onAck);
            reportDownloadError(reqId, 'No plugin frame could read the file');
        }, 5000);
        window.addEventListener('message', onAck);
        var frames = document.querySelectorAll('iframe');
        for (var i = 0; i < frames.length; i++) {
            try {
                frames[i].contentWindow && frames[i].contentWindow.postMessage({
                    __risuFoldSaveBlob: true,
                    href: blobUrl,
                    name: fileName || '',
                    reqId: reqId
                }, '*');
            } catch (e) {}
        }
    }

    function streamMainBlobDownload(blobUrl, fileName) {
        if (!blobUrl) return;
        if (/^blob:null\//i.test(blobUrl)) {
            relayBlobDownloadToFrames(blobUrl, fileName);
            return;
        }
        var name = fileName || ('risu_export_' + Date.now());
        var origFetchFn = window.__risuFoldOrigFetch || window.fetch;
        origFetchFn.call(window, blobUrl).then(function(r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.blob();
        }).then(function(blob) {
            if (typeof bridge.postDownloadChunked === 'function') {
                return streamBlobInChunks(blob, name);
            }
            var reader = new FileReader();
            reader.onloadend = function() {
                if (typeof reader.result === 'string') {
                    bridge.onBlobDownload(reader.result, blob.type || 'application/octet-stream', name);
                }
            };
            reader.readAsDataURL(blob);
        }).catch(function(err) {
            reportDownloadError(newDownloadId(), err);
        });
    }

    if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !window.__risuFoldOrigFetch) {
        window.__risuFoldOrigFetch = window.fetch.bind(window);
    }
    var origAnchorClick = HTMLAnchorElement && HTMLAnchorElement.prototype && HTMLAnchorElement.prototype.click;
    if (origAnchorClick && !window.__risuFoldAnchorPatched) {
        window.__risuFoldAnchorPatched = true;
        HTMLAnchorElement.prototype.click = function() {
            if (this.hasAttribute('download') && /^(blob|data):/i.test(this.href || '')) {
                streamMainBlobDownload(this.href, this.getAttribute('download'));
                return;
            }
            return origAnchorClick.call(this);
        };
    }
    document.addEventListener('click', function(event) {
        try {
            var anchor = event.target && event.target.closest ? event.target.closest('a[href^="blob:"], a[download][href^="data:"]') : null;
            if (!anchor) return;
            event.preventDefault();
            streamMainBlobDownload(anchor.href, anchor.getAttribute('download'));
        } catch (e) {}
    }, true);

    // Trace page visibility changes (helps verify KeepAliveWebView prevents background throttling)
    try {
        document.addEventListener('visibilitychange', function() {
            trace('visibility=' + (document.visibilityState || '?'));
        });
    } catch (eVis) {}

    // Initial scan in case a stage spinner or toast is already mounted on injection
    syncPipelineState();
    bridge.onBridgeReady();
})();
