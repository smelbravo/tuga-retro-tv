'use strict';

(() => {
  const scripts = new Map();
  const label = 'tuga-tv-remote-v1';
  const connectionTimeout = 15_000;
  const connectionOptions = { label, reliable: true, serialization: 'json' };

  function loadScript(path) {
    if (!scripts.has(path)) {
      scripts.set(path, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = path;
        script.onload = resolve;
        script.onerror = () => {
          scripts.delete(path);
          script.remove();
          reject(new Error('Could not load the TV remote library.'));
        };
        document.head.append(script);
      }));
    }
    return scripts.get(path);
  }

  function randomKey() {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function newCode() {
    const id = window.crypto.getRandomValues(new Uint8Array(16));
    return `${Array.from(id, (byte) => byte.toString(16).padStart(2, '0')).join('')}.${randomKey()}`;
  }

  function parseCode(code) {
    const parts = /^([a-f0-9]{32})\.([A-Za-z0-9_-]{22})$/.exec(code);
    return parts ? { id: `tuga-tv-${parts[1]}`, secret: parts[2] } : null;
  }

  function createSession(id, onReady, onFailure) {
    let open = true;
    let peer;
    const timeout = setTimeout(() => fail(), connectionTimeout);
    const close = () => {
      if (!open) return;
      open = false;
      clearTimeout(timeout);
      peer?.destroy();
    };
    const fail = (reason) => {
      if (!open) return;
      close();
      onFailure(reason);
    };

    (async () => {
      if (!window.RTCPeerConnection || !window.crypto?.getRandomValues) {
        fail('browser-incompatible');
        return;
      }
      await loadScript('./vendor/peerjs-1.5.5.min.js');
      if (!open) return;
      peer = id ? new window.Peer(id) : new window.Peer();
      // Capture offers before the signaling server reports the session ready.
      onReady(peer, fail);
      peer.on('open', () => clearTimeout(timeout));
      peer.on('error', (error) => {
        if (peer.disconnected && ['network', 'socket-error', 'socket-closed', 'disconnected'].includes(error.type)) return;
        fail(error.type);
      });
    })().catch(() => fail());
    return close;
  }

  function drawQR(canvas, link) {
    return loadScript('./vendor/qrcode-generator-2.0.4.js').then(() => {
      const qr = window.qrcode(0, 'M');
      qr.addData(link);
      qr.make();
      const quietZone = 4;
      const scale = 6;
      const size = qr.getModuleCount();
      const context = canvas.getContext('2d');
      canvas.width = canvas.height = (size + 2 * quietZone) * scale;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000';
      for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
          if (qr.isDark(row, column)) context.fillRect((column + quietZone) * scale, (row + quietZone) * scale, scale, scale);
        }
      }
    });
  }

  window.retroTVLink = { createSession, connectionOptions, connectionTimeout, drawQR, newCode, parseCode };
})();
