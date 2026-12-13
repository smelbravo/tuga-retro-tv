'use strict';

(() => {
  const $ = (selector) => document.querySelector(selector);
  const { t, subscribe } = window.retroLocale;
  const link = window.retroTVLink;
  const status = $('#phone-connection');
  const controls = $('#phone-controls');
  const retry = $('#phone-retry');
  const disconnect = $('#phone-disconnect');
  const renderRecordingRemote = window.retroRecordingRemote.makeRemote($('#phone-recording-remote'), sendCommand);
  const renderLiveLineup = window.retroLiveLineup($('#phone-live-lineup'));
  let stop;
  let code;
  let connection;
  let snapshot;
  let sessionNumber = 0;
  let retryTimer;
  let statusKey = 'remoteMissing';

  function setStatus(message, canRetry = false, error = false) {
    statusKey = message;
    status.textContent = t(message);
    status.dataset.state = error ? 'error' : '';
    const connected = message === 'remoteConnected';
    controls.hidden = disconnect.hidden = !connected;
    retry.hidden = !canRetry;
    $('#phone-link-actions').hidden = !connected && !canRetry;
  }

  function renderChoices(action, items, selected, label) {
    const list = $(`#phone-${action}s`);
    const content = JSON.stringify([items, window.retroLocale.language]);
    if (list.dataset.content !== content) {
      list.dataset.content = content;
      list.replaceChildren(...items.map((item) => {
        const button = document.createElement('button');
        button.className = 'tv-link-button secondary';
        button.type = 'button';
        button.dataset.phoneAction = action;
        button.value = item.id;
        if (action === 'channel') {
          const number = document.createElement('span');
          number.className = 'channel-number';
          number.textContent = String(item.number).padStart(2, '0');
          button.append(number);
        }
        const name = document.createElement('span');
        name.textContent = label(item);
        button.append(name);
        return button;
      }));
    }
    for (const button of list.children) button.setAttribute('aria-pressed', button.value === selected);
    $(`#phone-${action}s-section`).hidden = items.length === 0;
  }

  function render() {
    const { power, muted, volume, channel, mode, programme, status, needsPlayback, canReloadPicture, fullscreen,
      channels, modes, recordingTransport, retroSession, liveLineup } = snapshot;
    const recordings = mode === 'gravacoes';
    $('#phone-channel').textContent = recordings ? t('recordings')
      : retroSession ? t('retroSession') : channels.find(({ id }) => id === channel)?.name ?? 'Tuga Retro TV';
    $('#phone-programme').textContent = [retroSession?.part && t(retroSession.part), programme || t(status),
      recordingTransport?.paused && t('recordingPaused')].filter(Boolean).join(' · ');
    $('#phone-programme').hidden = Boolean(liveLineup);
    renderLiveLineup(liveLineup);
    $('#phone-volume').textContent = muted ? t('muted') : t('volumeMeter', { level: String(volume).padStart(2, '0') });
    const playbackHelp = $('#phone-playback-help');
    playbackHelp.hidden = !needsPlayback;
    playbackHelp.dataset.i18n = recordings ? 'recordingPlayOnTV' : 'remoteStartOnTV';
    playbackHelp.textContent = t(playbackHelp.dataset.i18n);
    $('[data-phone-action="reload-picture"]').disabled = !canReloadPicture;
    const fullscreenButton = $('[data-phone-action="fullscreen"]');
    fullscreenButton.disabled = typeof fullscreen !== 'boolean';
    fullscreenButton.setAttribute('aria-pressed', fullscreen === true);
    $('#phone-power').textContent = t(power ? 'powerOffShort' : 'powerOnShort');
    $('[data-phone-action="power"]').setAttribute('aria-pressed', power);
    const mute = $('[data-phone-action="mute"]');
    mute.setAttribute('aria-pressed', muted);
    mute.textContent = t(muted ? 'unmute' : 'mute');
    const navigation = $('#phone-navigation');
    navigation.hidden = Boolean(recordingTransport);
    renderRecordingRemote(recordingTransport);
    $('[data-phone-action="retro-session"]').hidden = !retroSession;
    navigation.dataset.i18nLabel = recordings ? 'recordingNavigation' : retroSession ? 'retroSessionNavigation' : 'channelNavigation';
    navigation.setAttribute('aria-label', t(navigation.dataset.i18nLabel));
    $('#phone-navigation-label').textContent = recordings ? 'VHS' : t(retroSession ? 'retroSession' : 'channelMark');
    for (const [action, channelLabel, recordingLabel, sessionLabel, canStepRecording, canStepSession] of [
      ['channel-down', 'previousChannel', 'recordingPrevious', 'retroSessionPrevious', snapshot.recordingPrevious, retroSession?.previous],
      ['channel-up', 'nextChannel', 'recordingNext', 'retroSessionNext', snapshot.recordingNext, retroSession?.next],
    ]) {
      const button = controls.querySelector(`[data-phone-action="${action}"]`);
      const label = recordings ? recordingLabel : retroSession ? sessionLabel : channelLabel;
      button.dataset.i18nLabel = label;
      button.setAttribute('aria-label', t(label));
      button.disabled = !power || !(recordings ? canStepRecording : retroSession ? canStepSession : channels.length);
    }
    renderChoices('mode', modes, mode, (item) => (window.retroLocale.language === 'en' && item.labelEn) || item.label);
    renderChoices('channel', channels, channel, (item) => item.name);
  }

  function stopSession() {
    sessionNumber++;
    clearTimeout(retryTimer);
    stop?.();
    stop = connection = snapshot = null;
  }

  function connect(isRetry = false) {
    stopSession();
    const number = sessionNumber;
    setStatus('remoteConnecting');
    function finish(message, canRetry = true, error = true) {
      if (number !== sessionNumber) return;
      stopSession();
      setStatus(message, canRetry, error);
    }
    stop = link.createSession(null, (peer, fail) => {
      peer.on('open', () => {
        const remote = peer.connect(code.id, link.connectionOptions);
        if (!remote) {
          fail();
          return;
        }
        connection = remote;
        const timeout = setTimeout(() => fail(), link.connectionTimeout);
        peer.on('close', () => clearTimeout(timeout));
        remote.on('open', () => remote.send({ type: 'hello', secret: code.secret }));
        remote.on('data', (message) => {
          if (number !== sessionNumber || !message) return;
          if (message.type === 'busy') finish('remoteBusy');
          else if (message.type === 'ended') finish('remoteEnded', false);
          else if (message.type === 'state' && Array.isArray(message.snapshot?.channels) && Array.isArray(message.snapshot?.modes)) {
            clearTimeout(timeout);
            snapshot = message.snapshot;
            if (statusKey !== 'remoteConnected') setStatus('remoteConnected');
            render();
          }
        });
        remote.on('error', () => fail());
        remote.on('close', () => {
          if (number !== sessionNumber || peer.destroyed) return;
          const connected = statusKey === 'remoteConnected';
          finish(connected ? 'remoteDisconnected' : 'remoteJoinError');
          if (connected && !isRetry) retryTimer = setTimeout(() => connect(true), 850);
        });
      });
    }, (reason) => {
      const supported = reason !== 'browser-incompatible';
      finish(supported ? 'remoteJoinError' : 'remoteUnsupported', supported);
    });
  }

  function sendCommand(action, value) {
    if (connection?.open && snapshot) connection.send({ type: 'command', action, value });
  }

  controls.addEventListener('click', (event) => {
    const button = event.target.closest('[data-phone-action]');
    if (button && !button.disabled) sendCommand(button.dataset.phoneAction, button.value);
  });
  retry.addEventListener('click', () => connect());
  disconnect.addEventListener('click', () => {
    stopSession();
    setStatus('remoteDetached', true);
  });
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) stopSession();
  });
  subscribe(() => {
    status.textContent = t(statusKey);
    if (snapshot) render();
  });
  function readPairingLink() {
    code = link.parseCode(location.hash.slice(1));
    if (code) connect();
    else {
      stopSession();
      setStatus('remoteMissing');
    }
  }
  window.addEventListener('hashchange', readPairingLink);
  readPairingLink();
})();
