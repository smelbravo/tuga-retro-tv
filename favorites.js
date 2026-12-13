'use strict';

(() => {
  const { t } = window.retroLocale;
  const key = 'tuga-retro-tv-favorites';
  const listeners = new Set();
  const empty = () => ({ recordings: [], channels: [], series: [] });
  let canStore = true;

  function read() {
    if (!canStore) return null;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return {
        recordings: Array.isArray(saved?.recordings) ? saved.recordings.filter((item) =>
          typeof item?.id === 'string' && typeof item.channel === 'string') : [],
        channels: Array.isArray(saved?.channels) ? saved.channels.filter((id) => typeof id === 'string') : [],
        series: Array.isArray(saved?.series) ? saved.series.filter((key) => typeof key === 'string') : [],
      };
    } catch (error) {
      if (error instanceof SyntaxError) return empty();
      canStore = false;
      return null;
    }
  }

  let current = read() ?? empty();

  function notify() {
    for (const listener of listeners) listener(current);
  }

  function update(field, item, matches) {
    current = read() ?? current;
    const items = current[field];
    const remaining = items.filter((value) => !matches(value));
    current[field] = remaining.length === items.length ? [item, ...remaining] : remaining;
    if (canStore) {
      try {
        localStorage.setItem(key, JSON.stringify(current));
      } catch {
        canStore = false;
      }
    }
    notify();
  }

  function setStar(button, title, selected) {
    const label = t(selected ? 'favoriteRemove' : 'favoriteAdd', { title });
    button.textContent = selected ? '★' : '☆';
    button.setAttribute('aria-pressed', selected);
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    const saved = read();
    if (saved) {
      current = saved;
      notify();
    }
  });

  window.retroFavorites = {
    snapshot: () => current,
    subscribe: (listener) => listeners.add(listener),
    toggleRecording: (id, channel) => update('recordings', { id, channel }, (item) => item.id === id),
    toggleChannel: (id) => update('channels', id, (item) => item === id),
    toggleSeries: (key) => update('series', key, (item) => item === key),
    setStar,
  };
})();
