'use strict';

(() => {
  const { t, subscribe } = window.retroLocale;
  const link = window.retroTVLink;
  const television = window.retroTV;
  const modal = window.retroTVDialog;
  const dialog = document.querySelector('#tv-pair-dialog');
  const codePanel = dialog.querySelector('#tv-pair-code');
  const canvas = dialog.querySelector('#tv-pair-qr');
  const status = dialog.querySelector('#tv-pair-status');
  const retry = dialog.querySelector('#tv-pair-retry');
  const reset = dialog.querySelector('#tv-pair-reset');
  const address = dialog.querySelector('#remote-link');
  const copy = dialog.querySelector('#copy-remote-link');
  let session;
  let currentRemote;
  let persistentStatus;
  let active = false;

  function setStatus(message, error = false) {
    persistentStatus = message;
    status.textContent = t(message);
    status.dataset.state = error ? 'error' : '';
    retry.hidden = !error || message === 'remoteUnsupported';
  }

  function startSession() {
    if (session) {
      const previous = session;
      previous.ended = true;
      if (currentRemote?.open) {
        currentRemote.send({ type: 'ended' });
        setTimeout(previous.close, 250);
      } else previous.close();
    }
    currentRemote = null;
    reset.hidden = true;
    codePanel.hidden = true;
    address.hidden = true;
    copy.dataset.i18n = 'copyRemoteLink';
    copy.textContent = t('copyRemoteLink');
    setStatus('remoteConnecting');

    if (!window.crypto?.getRandomValues) {
      setStatus('remoteUnsupported', true);
      return;
    }
    const code = link.newCode();
    const { id, secret } = link.parseCode(code);
    address.value = new URL(`./comando.html#${code}`, location.href).href;
    dialog.querySelector('#open-remote-link').href = address.value;
    const qrReady = link.drawQR(canvas, address.value).then(() => true, () => false);
    const next = { ended: false };
    session = next;

    next.close = link.createSession(id, (peer) => {
      let pending;
      let reconnectTimer;
      peer.on('open', async () => {
        clearTimeout(reconnectTimer);
        const hasQR = await qrReady;
        if (next.ended || currentRemote || peer.disconnected) return;
        canvas.hidden = !hasQR;
        codePanel.hidden = false;
        setStatus('remoteWaiting');
      });
      peer.on('disconnected', () => {
        if (next.ended) return;
        if (!currentRemote) {
          codePanel.hidden = true;
          setStatus('remoteConnecting');
        }
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          if (peer.disconnected && !peer.destroyed) peer.reconnect();
        }, 1_500);
      });
      peer.on('close', () => clearTimeout(reconnectTimer));
      peer.on('connection', (connection) => {
        if (next.ended || pending || connection.label !== link.connectionOptions.label) {
          connection.close();
          return;
        }
        pending = connection;
        let unsubscribe;
        let previous;
        const timeout = setTimeout(() => disconnect(), link.connectionTimeout);
        function disconnect() {
          clearTimeout(timeout);
          unsubscribe?.();
          if (pending === connection) pending = null;
          if (currentRemote === connection) {
            currentRemote = null;
            reset.hidden = true;
            if (!next.ended && !peer.destroyed) {
              codePanel.hidden = peer.disconnected;
              setStatus(peer.disconnected ? 'remoteConnecting' : 'remoteWaiting');
            }
          }
          connection.close();
        }
        function sendState(snapshot) {
          const serialized = JSON.stringify(snapshot);
          if (serialized === previous || !connection.open) return;
          previous = serialized;
          connection.send({ type: 'state', snapshot });
        }
        connection.on('close', disconnect);
        connection.on('error', disconnect);
        connection.on('data', (message) => {
          if (next.ended || !message) return;
          if (currentRemote === connection) {
            if (message.type === 'command') television.command(message.action, message.value);
            return;
          }
          if (message.type !== 'hello' || message.secret !== secret) {
            disconnect();
            return;
          }
          clearTimeout(timeout);
          pending = null;
          if (currentRemote) {
            connection.send({ type: 'busy' });
            // Allow the busy message to reach the second phone before closing.
            setTimeout(disconnect, 500);
            return;
          }
          currentRemote = connection;
          unsubscribe = television.subscribe(sendState);
          sendState(television.readState());
          if (codePanel.contains(document.activeElement)) dialog.querySelector('.tv-link-actions button').focus();
          codePanel.hidden = true;
          reset.hidden = false;
          setStatus('remoteConnected');
        });
      });
    }, (reason) => {
      if (next.ended) return;
      next.ended = true;
      currentRemote = null;
      codePanel.hidden = true;
      reset.hidden = true;
      setStatus(reason === 'browser-incompatible' ? 'remoteUnsupported' : 'remoteHostError', true);
    });
  }

  function open() {
    if (!active) {
      active = true;
      const trigger = document.querySelector('[data-watch-tv-label]');
      trigger.dataset.i18n = 'phoneRemote';
      trigger.textContent = t('phoneRemote');
      startSession();
    }
    modal.open(dialog);
  }

  for (const button of dialog.querySelectorAll('[data-tv-pair-close]')) {
    button.addEventListener('click', () => modal.close(dialog));
  }
  dialog.addEventListener('close', () => {
    const action = document.querySelector(television.readState().needsPlayback ? '#autoplay-retry' : '#screen-action');
    if (!action.hidden) action.focus({ preventScroll: true });
  });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      copy.dataset.i18n = 'remoteLinkCopied';
      copy.textContent = t('remoteLinkCopied');
    } catch {
      address.hidden = false;
      address.focus();
      address.select();
    }
  });
  retry.addEventListener('click', startSession);
  reset.addEventListener('click', startSession);
  subscribe(() => { status.textContent = t(persistentStatus); });
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) session?.close();
  });
  window.retroTVPairing = { open, get active() { return active; } };
  if (document.documentElement.classList.contains('living-room')) {
    const trigger = document.querySelector('[data-watch-tv-label]');
    trigger.dataset.i18n = 'phoneRemote';
    trigger.textContent = t('phoneRemote');
  } else if (new URLSearchParams(location.search).get('modo-tv') === '1') open();
})();
