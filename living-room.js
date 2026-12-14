'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  const knownTV = /Android[ -]TV|Google[ -]TV|BRAVIA|SHIELD Android TV|\bAFT[A-Z0-9]+\b|\bSMART-TV\b|\bMIBOX\b|Vewd|HbbTV/i.test(navigator.userAgent);
  if (params.get('tv-layout') === '0' || (!knownTV && params.get('tv-layout') !== '1')) return;
  document.documentElement.classList.add('living-room');

  const selector = 'a[href], button, select, input:not([type="hidden"]), [tabindex]:not([tabindex="-1"])';
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const visible = (el) => !el.disabled && el.tabIndex >= 0 && !el.closest('[hidden], [inert]') &&
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible';

  const controlBox = (el) => el.matches('input[type="radio"]') ? (el.closest('label') || el) : el;

  function focus(el) {
    el.focus({ preventScroll: true });
    controlBox(el).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = document.activeElement;
    const dialog = document.querySelector('dialog[open]');
    const menu = document.querySelector('#tv-menu:not([hidden])');
    const editable = target.matches('input:not([type="radio"]):not([type="checkbox"]), textarea, [contenteditable]');
    const back = ['Escape', 'BrowserBack', 'GoBack'].includes(event.key) || (event.key === 'Backspace' && !editable);
    if (back && !editable && (dialog || menu)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (dialog) window.retroTVDialog.close(dialog);
      else (menu.querySelector('#menu-back:not([hidden])') || menu.querySelector('[data-menu-close]')).click();
      return;
    }
    if (event.key === 'Enter' && target.matches('input[type="radio"], input[type="checkbox"]')) {
      event.preventDefault();
      if (!event.repeat) target.click();
      return;
    }
    const direction = directions[event.key];
    // Native select popups handle their own keys; closed controls remain navigable.
    if (!direction || (editable && direction[0])) return;

    const scope = dialog || menu || document;
    const candidates = Array.from(scope.querySelectorAll(selector)).filter(visible);
    // Always consume arrows in this mode, even at an edge, instead of zapping or changing volume.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!candidates.includes(target)) {
      if (candidates.length) focus(candidates[0]);
      return;
    }

    const here = controlBox(target).getBoundingClientRect();
    const [dx, dy] = direction;
    const center = (a, b) => (a + b) / 2;
    let best;
    let bestScore = Infinity;
    for (const candidate of candidates) {
      if (candidate === target) continue;
      const r = controlBox(candidate).getBoundingClientRect();
      const x = center(r.left, r.right) - center(here.left, here.right);
      const y = center(r.top, r.bottom) - center(here.top, here.bottom);
      const forward = x * dx + y * dy;
      if (forward <= 1) continue;
      const side = Math.abs(x * dy + y * dx);
      const overlap = dx ? Math.min(here.bottom, r.bottom) - Math.max(here.top, r.top)
        : Math.min(here.right, r.right) - Math.max(here.left, r.left);
      const score = forward + side * (overlap > 0 ? 0.6 : 3);
      if (score < bestScore) { bestScore = score; best = candidate; }
    }
    if (best) focus(best);
  }, true);

  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.classList.contains('home') || location.pathname.endsWith('/programacao.html')) {
      for (const link of document.querySelectorAll('a[href^="./tv.html"]')) {
        const url = new URL(link.href);
        url.searchParams.set('tv-layout', '1');
        link.href = url.href;
      }
    }
    if (document.activeElement !== document.body) return;
    const initial = document.querySelector('#screen-action, .entry-link');
    if (initial && visible(initial)) initial.focus({ preventScroll: true });
  });
})();
