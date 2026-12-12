'use strict';

(() => {
  const { t } = window.retroLocale;
  const jump = 10;

  function makeRemote(panel, send) {
    const keys = panel.querySelector('.recording-keys');
    const controls = [
      ['recording-back', `−${jump} s`, 'recordingBack', 'canSeek'],
      ['recording-toggle', '▶', 'recordingPlay', 'canToggle'],
      ['recording-forward', `+${jump} s`, 'recordingForward', 'canSeek'],
      ['recording-previous', '|◀', 'recordingPrevious', 'previous', 'recordingPreviousEpisode'],
      ['recording-restart', '↺', 'recordingRestart', 'canSeek'],
      ['recording-next', '▶|', 'recordingNext', 'next', 'recordingNextEpisode'],
    ].map(([action, symbol, label, capability, episodeLabel]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.recordingAction = action;
      button.textContent = symbol;
      button.addEventListener('click', () => send(action));
      keys.append(button);
      return { button, label, capability, episodeLabel };
    });
    return (transport) => {
      panel.hidden = !transport;
      if (!transport) return;
      for (const { button, label, capability, episodeLabel } of controls) {
        const toggle = capability === 'canToggle';
        const playing = toggle && transport.playing;
        const key = playing ? 'recordingPause' : (transport.series && episodeLabel) || label;
        const description = t(key, { seconds: jump });
        if (toggle) button.textContent = playing ? 'Ⅱ' : '▶';
        button.setAttribute('aria-label', description);
        button.title = description;
        button.disabled = !transport[capability];
      }
    };
  }

  window.retroRecordingRemote = { jump, makeRemote };
})();
