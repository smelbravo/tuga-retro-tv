'use strict';

(() => {
  const { t } = window.retroLocale;

  window.retroLiveLineup = (panel) => {
    const now = panel.querySelector('[data-live-now]');
    const next = panel.querySelector('[data-live-next]');
    return (lineup) => {
      panel.hidden = !lineup;
      if (!lineup) return;
      now.textContent = lineup.now || t(lineup.status);
      next.parentElement.hidden = !lineup.next;
      next.textContent = [lineup.nextAt, lineup.next].filter(Boolean).join(' · ');
    };
  };
})();
