// Runs the shipped WebView scripts against a minimal fake page. No dependencies:
//   node --test app/src/test/js/bridge_assets.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import vm from 'node:vm';

const asset = (name) => readFileSync(new URL(`../../main/assets/${name}`, import.meta.url), 'utf8');
const BRIDGE = asset('bridge.js');
const SUBFRAME = asset('subframe_download.js');
const CHUNK = 256 * 1024;

class FakeEventTarget {
  listeners = {};
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== fn); }
  dispatchEvent(event) { for (const fn of [...(this.listeners[event.type] ?? [])]) fn(event); return true; }
}

/** Stands in for the WebMessageListener object plus RisuMessageDispatcher. */
class FakeNative extends FakeEventTarget {
  messages = [];
  files = [];
  errors = 0;
  transfers = new Map();
  unacked = 0;
  maxUnacked = 0;
  rejectStep = null;

  postMessage(raw) {
    const m = JSON.parse(raw);
    this.messages.push(m);
    if (!m.type.startsWith('download-')) return;
    if (m.type === 'download-error') { this.errors += 1; return; }
    let ok = m.type !== this.rejectStep;
    if (m.type === 'download-begin') this.transfers.set(m.id, { ...m, parts: [] });
    const t = this.transfers.get(m.id);
    if (m.type === 'download-chunk') {
      assert.equal(m.seq, t.parts.length, 'chunks must arrive in order');
      t.parts.push(Buffer.from(m.data, 'base64'));
    }
    if (m.type === 'download-end') {
      const bytes = Buffer.concat(t.parts);
      assert.equal(m.chunks, t.parts.length);
      assert.equal(bytes.length, t.size);
      this.files.push({ name: t.name, mime: t.mime, bytes });
    }
    this.unacked += 1;
    this.maxUnacked = Math.max(this.maxUnacked, this.unacked);
    setTimeout(() => {
      this.unacked -= 1;
      const data = JSON.stringify({ type: 'download-ack', id: m.id, step: m.type, seq: m.seq ?? -1, ok });
      this.dispatchEvent({ type: 'message', data });
    }, 1);
  }
}

function loadPage(script, { top = false, fetch, iframes = [], overlays = [], styles = new Map() } = {}) {
  const native = new FakeNative();
  const intervals = [];
  const document = Object.assign(new FakeEventTarget(), {
    title: '',
    documentElement: null,
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === 'iframe' ? iframes : sel.includes('[role="dialog"]') ? overlays : [])
  });
  class HTMLAnchorElement {
    constructor(href, download) { this.href = href; this.download = download; }
    hasAttribute(n) { return n === 'download' && this.download !== undefined; }
    getAttribute(n) { return n === 'download' ? this.download : null; }
    closest() { return this; }
    click() { throw new Error('native click reached'); }
  }
  const urls = new Map();
  class PageURL extends URL {
    static createObjectURL(blob) { const u = `blob:${top ? 'https://risu.test' : 'null'}/${urls.size}`; urls.set(u, blob); return u; }
    static revokeObjectURL(u) { urls.delete(u); }
  }
  const window = Object.assign(new FakeEventTarget(), {
    document, HTMLAnchorElement, URL: PageURL, Blob, KeyboardEvent: class { constructor(type, init) { Object.assign(this, init, { type }); } },
    location: { href: 'https://risu.test/', origin: 'https://risu.test' },
    fetch: fetch ?? (async (u) => ({ ok: true, blob: async () => { if (!urls.has(u)) throw new Error('revoked'); return urls.get(u); } })),
    getComputedStyle: (el) => ({ display: 'block', visibility: 'visible', opacity: '1', zIndex: 'auto', ...styles.get(el) }),
    setTimeout, clearTimeout, setInterval: (fn, ms) => intervals.push({ fn, ms }), clearInterval: () => {},
    btoa, atob, Headers, TextDecoder, console,
    RisuFoldChannel: native, RisuSubframeDownload: native
  });
  window.window = window;
  window.top = top ? window : {};
  vm.runInNewContext(script, window);
  return { window, document, native, intervals, HTMLAnchorElement, liveUrls: urls };
}

async function until(condition) {
  for (let i = 0; i < 1000; i++) { if (condition()) return; await sleep(2); }
  assert.fail('condition not reached');
}

const cspBlockedFetch = async () => { throw new TypeError("Refused to connect: connect-src 'none'"); };
const sample = (size) => Buffer.from(Uint8Array.from({ length: size }, (_, i) => (i * 31) % 251));

test('subframe: blob download works when CSP blocks fetch, even if revoked right after click', async () => {
  const page = loadPage(SUBFRAME, { fetch: cspBlockedFetch });
  const bytes = sample(CHUNK * 2 + 123);
  const url = page.window.URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  new page.HTMLAnchorElement(url, 'assets.zip').click();
  page.window.URL.revokeObjectURL(url);

  await until(() => page.native.files.length === 1);
  const [file] = page.native.files;
  assert.equal(file.name, 'assets.zip');
  assert.equal(file.mime, 'application/zip');
  assert.ok(file.bytes.equals(bytes));
  assert.equal(page.native.maxUnacked, 1, 'must wait for each acknowledgement');
  assert.equal(page.native.errors, 0);
  await until(() => page.liveUrls.size === 0);
});

test('subframe: data: URLs, empty files and user clicks are saved without fetch', async () => {
  const page = loadPage(SUBFRAME, { fetch: cspBlockedFetch });
  new page.HTMLAnchorElement(`data:text/plain;base64,${btoa('hello')}`, 'a.txt').click();
  await until(() => page.native.files.length === 1);
  assert.equal(page.native.files[0].bytes.toString(), 'hello');

  const url = page.window.URL.createObjectURL(new Blob([]));
  let prevented = false;
  const target = new page.HTMLAnchorElement(url, 'empty.bin');
  page.document.dispatchEvent({ type: 'click', target, preventDefault: () => { prevented = true; } });
  await until(() => page.native.files.length === 2);
  assert.ok(prevented);
  assert.equal(page.native.files[1].bytes.length, 0);
});

test('subframe: unreadable blob reports exactly one error; a native rejection stops silently', async () => {
  const page = loadPage(SUBFRAME, { fetch: cspBlockedFetch });
  new page.HTMLAnchorElement('blob:null/unknown', 'x').click();
  await until(() => page.native.errors === 1);

  page.native.rejectStep = 'download-chunk';
  const url = page.window.URL.createObjectURL(new Blob([sample(CHUNK * 3)]));
  new page.HTMLAnchorElement(url, 'x').click();
  await until(() => page.native.messages.some((m) => m.type === 'download-chunk'));
  await sleep(20);
  assert.equal(page.native.messages.filter((m) => m.type === 'download-chunk').length, 1);
  assert.equal(page.native.errors, 1);
});

test('subframe: does nothing in the top frame', () => {
  const page = loadPage(SUBFRAME, { top: true });
  assert.equal(page.window.__risuFoldSubframeDownload, undefined);
});

test('bridge: installs only in the top frame', () => {
  const sub = loadPage(BRIDGE);
  assert.equal(sub.window.__risuFoldBridgeV7Installed, undefined);
  assert.equal(sub.native.messages.length, 0);

  const main = loadPage(BRIDGE, { top: true });
  assert.equal(main.window.__risuFoldBridgeV7Installed, true);
  assert.deepEqual(main.native.messages.map((m) => m.type), ['bridge-ready']);
});

test('bridge: main-frame export is chunked, ordered and acknowledged', async () => {
  const page = loadPage(BRIDGE, { top: true });
  const bytes = sample(CHUNK + 1);
  new page.HTMLAnchorElement(page.window.URL.createObjectURL(new Blob([bytes])), 'char.json').click();
  await until(() => page.native.files.length === 1);
  assert.ok(page.native.files[0].bytes.equals(bytes));
  assert.equal(page.native.maxUnacked, 1);
  assert.equal(page.native.messages.filter((m) => m.type === 'download-chunk').length, 2);
});

test('bridge: a blob:null URL is relayed to the plugin frame, which saves and acknowledges it', async () => {
  const frame = loadPage(SUBFRAME, { fetch: cspBlockedFetch });
  let main;
  const iframe = {
    contentWindow: {
      postMessage: (data) => frame.window.dispatchEvent({
        type: 'message', data, source: { postMessage: (ack) => main.window.dispatchEvent({ type: 'message', data: ack }) }
      })
    }
  };
  main = loadPage(BRIDGE, { top: true, iframes: [iframe] });
  const url = frame.window.URL.createObjectURL(new Blob(['plugin']));
  new main.HTMLAnchorElement(url, 'p.txt').click();
  await until(() => frame.native.files.length === 1);
  assert.equal(frame.native.files[0].bytes.toString(), 'plugin');
  assert.equal(main.window.listeners.message.length, 0, 'ack must cancel the failure timer');
});

test('bridge: plugin hooks still attach long after the fast polling window', () => {
  const page = loadPage(BRIDGE, { top: true });
  const fast = page.intervals.find((i) => i.ms === 300);
  for (let i = 0; i < 200; i++) fast.fn();
  const slow = page.intervals.find((i) => i.ms === 3000);
  const hooks = [];
  page.window.__pluginApis__ = { addRisuScriptHandler: (name) => hooks.push(name) };
  slow.fn();
  assert.deepEqual(hooks, ['input', 'output']);
});

// --- Back button -----------------------------------------------------------

function overlay({ inert = false, closeButton = null, parentElement = null } = {}) {
  return {
    nodeType: 1, isConnected: true, parentElement,
    closest: () => (inert ? {} : null),
    getClientRects: () => [{}],
    querySelector: () => closeButton
  };
}

test('back: closes the overlay with the highest z-index, not the first in the document', () => {
  const clicked = [];
  const button = (name) => ({ click: () => clicked.push(name) });
  const high = overlay({ closeButton: button('high') });
  const low = overlay({ closeButton: button('low') });
  const inert = overlay({ closeButton: button('inert'), inert: true });
  const styles = new Map([[high, { zIndex: '60' }], [low, { zIndex: '50' }], [inert, { zIndex: '99' }]]);
  const { window } = loadPage(BRIDGE, { top: true, overlays: [high, low, inert], styles });
  assert.equal(window.__risuFoldTryCloseOverlay(1, Date.now() + 400), 'pending');
  assert.deepEqual(clicked, ['high']);
  high.isConnected = false;
  assert.equal(window.__risuFoldConfirmOverlayClosed(1), true);
});

test('back: inherits z-index from ancestors and prefers the later element on a tie', () => {
  const clicked = [];
  const parent = { nodeType: 1, parentElement: null };
  const nested = overlay({ parentElement: parent, closeButton: { click: () => clicked.push('nested') } });
  const first = overlay({ closeButton: { click: () => clicked.push('first') } });
  const styles = new Map([[parent, { zIndex: '50' }], [first, { zIndex: '50' }]]);
  const { window } = loadPage(BRIDGE, { top: true, overlays: [first, nested], styles });
  window.__risuFoldTryCloseOverlay(1, Date.now() + 400);
  assert.deepEqual(clicked, ['nested']);
});

test('back: Escape counts as handled only if the overlay really closed', () => {
  const dialog = overlay();
  const { window, document } = loadPage(BRIDGE, { top: true, overlays: [dialog] });

  assert.equal(window.__risuFoldTryCloseOverlay(1, Date.now() + 400), 'pending');
  assert.equal(window.__risuFoldConfirmOverlayClosed(1), false, 'dialog ignored Escape');

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dialog.isConnected = false; });
  assert.equal(window.__risuFoldTryCloseOverlay(2, Date.now() + 400), 'pending');
  assert.equal(window.__risuFoldConfirmOverlayClosed(1), false, 'stale request id');
  assert.equal(window.__risuFoldConfirmOverlayClosed(2), true);
});

test('bridge: exposes __risuFoldApp in top frame, syncs app-state, and relays settings commands', () => {
  const subframe = loadPage(BRIDGE, { top: false });
  assert.equal(subframe.window.__risuFoldApp, undefined);

  const page = loadPage(BRIDGE, { top: true });
  const app = page.window.__risuFoldApp;
  assert.ok(app && typeof app.setPref === 'function');

  const seen = [];
  const unsub = app.subscribe((state) => seen.push(state));
  app.requestState();
  app.setPref('keepAliveEnabled', false);
  app.setPref('textZoomPercent', 115);
  app.openNativeSettings();
  app.testNowBar();
  app.reloadPage();

  const types = page.native.messages.map((m) => m.type);
  assert.ok(types.includes('app-request-state'));
  assert.ok(types.includes('app-set-pref'));
  assert.ok(types.includes('app-open-settings'));
  assert.ok(types.includes('app-test-nowbar'));
  assert.ok(types.includes('app-reload'));

  const prefMsgs = page.native.messages.filter((m) => m.type === 'app-set-pref');
  assert.deepEqual(prefMsgs, [
    { type: 'app-set-pref', key: 'keepAliveEnabled', value: false },
    { type: 'app-set-pref', key: 'textZoomPercent', value: 115 },
  ]);

  // Native pushes app-state back through RisuFoldChannel reply listener
  for (const fn of page.window.RisuFoldChannel._listeners || []) {
    fn({ data: JSON.stringify({ type: 'app-state', state: { keepAliveEnabled: false, textZoomPercent: 115 } }) });
  }
  unsub();
});

test('back: does nothing after the native deadline or without an overlay', () => {
  let clicks = 0;
  const dialog = overlay({ closeButton: { click: () => { clicks += 1; } } });
  const late = loadPage(BRIDGE, { top: true, overlays: [dialog] });
  assert.equal(late.window.__risuFoldTryCloseOverlay(1, Date.now() - 1), false);
  assert.equal(clicks, 0);
  assert.equal(loadPage(BRIDGE, { top: true }).window.__risuFoldTryCloseOverlay(1, Date.now() + 400), false);
});
