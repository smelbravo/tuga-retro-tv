'use strict';

(() => {
  const { t } = window.retroLocale;
  const key = 'tuga-retro-tv-library';
  const legacyFavoritesKey = 'tuga-retro-tv-favorites';
  const legacyWatchedKey = 'tuga-retro-tv-recording-watched';
  const format = 'tuga-retro-tv-library';
  const favoriteListeners = new Set();
  const watchedListeners = new Set();
  const isId = (id) => typeof id === 'string' && id.length > 0;
  const isRecording = (item) => isId(item?.id) && isId(item.channel);
  let canStore = true;

  // Archive identifiers changed when these two series were uploaded again.
  function currentVideoId(id) {
    return id.replace(/^archive:Megamanntwarriorportuguese\//, 'archive:megaman-nt-warrior-2002-temporada-1-pt-pt/')
      .replace(/^archive:conan-o-rapaz-do-futuro-1978-pt-pt\/(.+?)(?:_1)?\.mp4$/, 'archive:conan-o-rapaz-do-futuro-1978-pt-pt_202612/$1.mp4');
  }

  function readJson(storageKey) {
    try {
      return JSON.parse(localStorage.getItem(storageKey));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  }

  function normalizeFavorites(saved) {
    return {
      recordings: Array.isArray(saved?.recordings) ? saved.recordings.filter(isRecording).map(({ id, channel }) => ({ id: currentVideoId(id), channel })) : [],
      channels: Array.isArray(saved?.channels) ? saved.channels.filter(isId) : [],
      series: Array.isArray(saved?.series) ? saved.series.filter(isId) : [],
    };
  }

  function read() {
    if (!canStore) return null;
    try {
      const saved = readJson(key);
      const watched = saved ? saved.watched : readJson(legacyWatchedKey);
      return {
        favorites: normalizeFavorites(saved ? saved.favorites : readJson(legacyFavoritesKey)),
        watched: Array.isArray(watched) ? watched.filter(isId).map(currentVideoId) : [],
      };
    } catch {
      canStore = false;
      return null;
    }
  }

  let current = read() ?? { favorites: normalizeFavorites(), watched: [] };
  let watchedIds = new Set(current.watched);

  function apply(next, forceWatchedRefresh = false) {
    const favoritesChanged = JSON.stringify(current.favorites) !== JSON.stringify(next.favorites);
    const watchedChanged = JSON.stringify(current.watched) !== JSON.stringify(next.watched);
    current = next;
    watchedIds = new Set(next.watched);
    if (favoritesChanged) for (const listener of favoriteListeners) listener();
    if (watchedChanged || forceWatchedRefresh) for (const listener of watchedListeners) listener();
  }

  function store(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      canStore = true;
      return true;
    } catch {
      return false;
    }
  }

  function update(field, item, matches) {
    const latest = read() ?? current;
    const items = latest.favorites[field];
    const remaining = items.filter((value) => !matches(value));
    const next = { ...latest, favorites: { ...latest.favorites, [field]: remaining.length === items.length ? [item, ...remaining] : remaining } };
    if (!store(next)) canStore = false;
    apply(next);
  }

  function setWatched(id, seen) {
    const latest = read() ?? current;
    const watched = new Set(latest.watched);
    if (seen) watched.add(id);
    else watched.delete(id);
    const next = { ...latest, watched: [...watched] };
    if (!store(next)) canStore = false;
    apply(next, true);
  }

  function exportBackup() {
    return `${JSON.stringify({ format, version: 1, ...(read() ?? current) }, null, 2)}\n`;
  }

  function importBackup(text) {
    let data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      return 'invalid';
    }
    const { favorites, watched } = data ?? {};
    const { recordings, channels, series } = favorites ?? {};
    if (data?.format !== format || data.version !== 1 || !Array.isArray(recordings) || !recordings.every(isRecording)
      || ![channels, series, watched].every((items) => Array.isArray(items) && items.every(isId))) return 'invalid';

    const latest = read() ?? current;
    const recordingsById = new Map(latest.favorites.recordings.map((item) => [item.id, item]));
    for (const { id, channel } of normalizeFavorites(favorites).recordings) {
      if (!recordingsById.has(id)) recordingsById.set(id, { id, channel });
    }
    const next = {
      favorites: {
        recordings: [...recordingsById.values()],
        channels: [...new Set([...latest.favorites.channels, ...channels])],
        series: [...new Set([...latest.favorites.series, ...series])],
      },
      watched: [...new Set([...latest.watched, ...watched.map(currentVideoId)])],
    };
    if (!store(next)) return 'storage';
    apply(next);
    return JSON.stringify(latest) === JSON.stringify(next) ? 'unchanged' : 'merged';
  }

  function setStar(button, title, selected) {
    const label = t(selected ? 'favoriteRemove' : 'favoriteAdd', { title });
    button.textContent = selected ? '★' : '☆';
    button.setAttribute('aria-pressed', selected);
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  window.addEventListener('storage', (event) => {
    if (![key, legacyFavoritesKey, legacyWatchedKey, null].includes(event.key)) return;
    const saved = read();
    if (saved) apply(saved);
  });

  window.retroLibrary = {
    currentVideoId,
    favorites: {
      snapshot: () => current.favorites,
      subscribe: (listener) => favoriteListeners.add(listener),
      toggleRecording: (id, channel) => update('recordings', { id, channel }, (item) => item.id === id),
      toggleChannel: (id) => update('channels', id, (item) => item === id),
      toggleSeries: (series) => update('series', series, (item) => item === series),
      setStar,
    },
    hasWatched: (id) => watchedIds.has(id),
    subscribeWatched: (listener) => watchedListeners.add(listener),
    setWatched,
    exportBackup,
    importBackup,
  };
})();
