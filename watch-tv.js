'use strict';

(() => {
  const { t, subscribe } = window.retroLocale;

  function open(dialog) {
    if (dialog.hasAttribute('open')) return;
    if (dialog.showModal) dialog.showModal();
    else {
      dialog.returnFocus = document.activeElement;
      dialog.setAttribute('open', '');
      dialog.querySelector('button').focus();
    }
  }

  function close(dialog) {
    if (dialog.close) dialog.close();
    else {
      dialog.removeAttribute('open');
      dialog.returnFocus?.focus();
      dialog.dispatchEvent(new Event('close'));
    }
  }

  // The TV's directional buttons can also be used inside the setup dialogs.
  document.addEventListener('keydown', (event) => {
    const dialog = event.target.closest('.tv-link-dialog[open], .tv-pair-dialog[open]');
    if (!dialog) return;
    if (event.key === 'Escape' && !dialog.showModal) close(dialog);
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key) || event.target.matches('input')) return;
    const actions = Array.from(dialog.querySelectorAll('button, a[href], input')).filter((element) => !element.closest('[hidden]'));
    const index = actions.indexOf(document.activeElement);
    const step = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1;
    event.preventDefault();
    actions[(index + step + actions.length) % actions.length]?.focus();
  });

  window.retroTVDialog = { open, close };

  const triggers = document.querySelectorAll('[data-watch-tv]');
  if (!triggers.length) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'tv-link-dialog';
  dialog.id = 'watch-tv-dialog';
  dialog.setAttribute('aria-labelledby', 'watch-tv-title');
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="watch-tv-title" data-i18n="watchOnTV"></h2>
      <button type="button" data-i18n-label="close">×</button>
    </div>
    <section class="tv-link-option">
      <h3 data-i18n="browserTV"></h3>
      <p data-i18n="browserTVInstructions"></p>
      <a class="tv-mode-address" data-tv-address href="./tv/"></a>
    </section>
    <a class="tv-link-button" data-enter-tv href="./tv/" data-i18n="openTVMode"></a>
    <a class="tv-link-button secondary" data-recording-on-tv data-i18n="recordingOnTV" hidden></a>
    <section class="tv-link-option">
      <h3>Chromecast / Google Cast</h3>
      <p data-i18n="castInstructions"></p>
      <p data-i18n="castAndroid"></p>
      <a href="https://support.google.com/chromecast/answer/3228332?hl=pt" target="_blank" rel="noopener noreferrer" data-i18n="castHelp"></a>
    </section>`;
  (document.querySelector('#tv') ?? document.body).append(dialog);

  const address = new URL('./tv/', location.href);
  dialog.querySelector('[data-tv-address]').textContent = address.host + address.pathname;

  function translate() {
    for (const element of dialog.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
    dialog.querySelector('button').setAttribute('aria-label', t('close'));
  }
  translate();
  subscribe(translate);
  dialog.querySelector('button').addEventListener('click', () => close(dialog));

  for (const trigger of triggers) {
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (window.retroTVPairing && (window.retroTVPairing.active || document.documentElement.classList.contains('living-room'))) {
        window.retroTVPairing.open();
      }
      else {
        const recording = window.retroTV?.recordingUrl?.();
        const shortcut = dialog.querySelector('[data-recording-on-tv]');
        shortcut.hidden = !recording;
        if (recording) shortcut.href = recording.href;
        else shortcut.removeAttribute('href');
        open(dialog);
      }
    });
  }

  for (const link of dialog.querySelectorAll('[href="./tv/"]')) {
    link.addEventListener('click', (event) => {
      if (!window.retroTVPairing || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      close(dialog);
      window.retroTVPairing.open();
    });
  }
})();
