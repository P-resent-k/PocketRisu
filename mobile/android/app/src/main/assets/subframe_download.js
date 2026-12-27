// Injected at document start into subframes (including sandboxed V3 plugin iframes
// with opaque `null` origin such as Asset Maid) so `blob:null/...` and `data:`
// downloads stream cleanly to Android Downloads in 256 KiB chunks.
(() => {
  if (window === window.top) return;
  if (window.__risuFoldSubframeDownload) return;
  window.__risuFoldSubframeDownload = true;

  const channel = window.RisuSubframeDownload;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
  const post = (msg) => {
    try {
      if (channel && typeof channel.postMessage === 'function') channel.postMessage(JSON.stringify(msg));
    } catch (e) {}
  };

  // Same protocol as bridge.js: begin{size} -> chunk{seq}* -> end{chunks}. Each step waits for its
  // native acknowledgement, so at most one chunk per download is in flight.
  const CHUNK_BYTES = 256 * 1024;
  const STEP_TIMEOUT_MS = 60000;
  const COMMIT_TIMEOUT_MS = 600000;
  const REJECTED_BY_APP = {};
  const waiters = new Map();
  if (channel && typeof channel.addEventListener === 'function') {
    channel.addEventListener('message', (event) => {
      try {
        const ack = JSON.parse(event.data);
        if (!ack || ack.type !== 'download-ack') return;
        const settle = waiters.get(ack.id + '|' + ack.step + '|' + ack.seq);
        if (settle) settle(ack.ok === true);
      } catch (e) {}
    });
  }
  const sendStep = (payload, timeoutMs) => new Promise((resolve, reject) => {
    const key = payload.id + '|' + payload.type + '|' + (payload.seq === undefined ? -1 : payload.seq);
    const timer = setTimeout(() => {
      waiters.delete(key);
      reject(new Error('Timed out waiting for the app'));
    }, timeoutMs);
    waiters.set(key, (ok) => {
      clearTimeout(timer);
      waiters.delete(key);
      if (ok) resolve(); else reject(REJECTED_BY_APP);
    });
    post(payload);
  });

  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  const readingBlobs = new Set();
  const deferredRevokes = new Set();

  // PocketRisu's V3 plugin CSP (`connect-src 'none'`) blocks fetch('blob:...'), so remember the Blob
  // behind every object URL this frame creates and read it directly.
  const REVOKED_BLOB_GRACE_MS = 5000;
  const blobsByUrl = new Map();
  const origCreateObjectURL = URL.createObjectURL ? URL.createObjectURL.bind(URL) : null;
  if (origCreateObjectURL) {
    URL.createObjectURL = function (object) {
      const url = origCreateObjectURL(object);
      if (object instanceof Blob) blobsByUrl.set(url, object);
      return url;
    };
  }
  const origRevokeObjectURL = URL.revokeObjectURL ? URL.revokeObjectURL.bind(URL) : null;
  if (origRevokeObjectURL) {
    URL.revokeObjectURL = function (url) {
      if (typeof url === 'string' && readingBlobs.has(url)) {
        deferredRevokes.add(url);
        return;
      }
      // Plugins often revoke right after click(); a relayed download from the main frame arrives later
      if (blobsByUrl.has(url)) setTimeout(() => blobsByUrl.delete(url), REVOKED_BLOB_GRACE_MS);
      return origRevokeObjectURL(url);
    };
  }

  const sniffImageMime = (u8) => {
    if (!u8 || u8.length < 12) return '';
    if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'image/png';
    if (u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'image/jpeg';
    if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return 'image/gif';
    if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
        u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'image/webp';
    return '';
  };

  const dataUrlToBlob = (href) => {
    const comma = href.indexOf(',');
    if (comma < 0) throw new Error('Invalid data URL');
    const meta = href.slice(5, comma);
    const body = href.slice(comma + 1);
    const isBase64 = /;base64$/i.test(meta);
    const mime = meta.replace(/;base64$/i, '').split(';')[0].trim() || 'application/octet-stream';
    if (isBase64) {
      const bin = atob(body.replace(/\s+/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  };

  const readBlob = async (href) => {
    if (/^data:/i.test(href)) {
      try {
        if (origFetch) {
          const res = await origFetch(href);
          if (res.ok) return await res.blob();
        }
      } catch (e) {}
      return dataUrlToBlob(href);
    }
    const known = blobsByUrl.get(href);
    if (known) return known;
    if (!origFetch) throw new Error('fetch unavailable');
    const res = await origFetch(href);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.blob();
  };

  const streamBlobToApp = async (blob, name) => {
    const id = newId();
    try {
      let mime = blob.type || '';
      if (!mime || mime === 'application/octet-stream') {
        try {
          const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
          const sniffed = sniffImageMime(head);
          if (sniffed) mime = sniffed;
        } catch (e) {}
      }
      await sendStep({ type: 'download-begin', id, name: name || '', mime, size: blob.size }, STEP_TIMEOUT_MS);
      let seq = 0;
      for (let off = 0; off < blob.size; off += CHUNK_BYTES) {
        const bytes = new Uint8Array(await blob.slice(off, off + CHUNK_BYTES).arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        await sendStep({ type: 'download-chunk', id, seq, data: btoa(bin) }, STEP_TIMEOUT_MS);
        seq += 1;
      }
      await sendStep({ type: 'download-end', id, chunks: seq }, COMMIT_TIMEOUT_MS);
    } catch (e) {
      // The app already told the user when it was the one that rejected the download
      if (e !== REJECTED_BY_APP) reportError(id, e);
    }
  };

  const reportError = (id, e) => {
    post({ type: 'download-error', id, message: String((e && e.message) || e) });
  };

  // Resolves to whether this frame could read the URL; the transfer itself continues on its own.
  const saveInSubframe = async (href, name, silentOnReadFail) => {
    const isBlob = /^blob:/i.test(href || '');
    if (isBlob) readingBlobs.add(href);
    let blob;
    try {
      blob = await readBlob(href);
    } catch (e) {
      if (!silentOnReadFail) reportError(newId(), e);
      return false;
    } finally {
      if (isBlob) {
        readingBlobs.delete(href);
        if (deferredRevokes.delete(href)) URL.revokeObjectURL(href);
      }
    }
    streamBlobToApp(blob, name);
    return true;
  };

  const inPageUrl = (href) => /^(blob|data):/i.test(href || '');
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download') && inPageUrl(this.href)) {
      saveInSubframe(this.href, this.getAttribute('download'), false);
      return;
    }
    return origClick.call(this);
  };
  document.addEventListener('click', (event) => {
    const a = event.target && event.target.closest ? event.target.closest('a[download]') : null;
    if (a && inPageUrl(a.href)) {
      event.preventDefault();
      saveInSubframe(a.href, a.getAttribute('download'), false);
    }
  }, true);

  // Relay fallback: if a blob:null/... URL reached the main frame, try fetching it inside this iframe.
  window.addEventListener('message', (event) => {
    const d = event.data;
    if (!d || d.__risuFoldSaveBlob !== true || typeof d.href !== 'string') return;
    try {
      const frames = document.querySelectorAll('iframe');
      for (const f of frames) {
        try { f.contentWindow && f.contentWindow.postMessage(d, '*'); } catch (e) {}
      }
    } catch (e) {}
    saveInSubframe(d.href, d.name || '', true).then((claimed) => {
      if (claimed && d.reqId && event.source) {
        try { event.source.postMessage({ __risuFoldSaveBlobAck: true, reqId: d.reqId }, '*'); } catch (e) {}
      }
    });
  });
})();
