'use strict';

(() => {
  const { t, subscribe } = window.retroLocale;
  const library = window.retroLibrary;
  const { favorites } = library;
  const typeNames = {
    anuncio: 'recordingAdverts', juvenil: 'recordingYouth', desenhos: 'recordingAnimation',
    filme: 'recordingFilms', programa: 'recordingShows', generico: 'recordingOpenings',
    excerto: 'recordingClips', musica: 'recordingMusic', noticias: 'recordingNews', infantil: 'recordingChildren',
  };
  const pageSize = 24;
  const backupSizeLimit = 5 * 1024 * 1024;
  const progressKey = 'tuga-retro-tv-recording-progress';
  const natural = new Intl.Collator('pt-PT', { numeric: true, sensitivity: 'base' });
  const normalise = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function readProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(progressKey));
      return Array.isArray(saved) ? saved.filter((entry) => typeof entry?.id === 'string'
        && typeof entry.channel === 'string' && Number.isSafeInteger(entry.seconds) && entry.seconds >= 5) : [];
    } catch {
      return [];
    }
  }

  function writeProgress(entry, seconds) {
    const saved = readProgress();
    const { id } = entry.video;
    const remaining = saved.filter((item) => item.id !== id);
    if (seconds === undefined && remaining.length === saved.length) return;
    if (seconds !== undefined) remaining.unshift({ id, channel: entry.channel.id, seconds });
    try {
      localStorage.setItem(progressKey, JSON.stringify(remaining.slice(0, 24)));
    } catch {
      // Recording playback still works when browser storage is unavailable.
    }
  }

  function setWatched(entry, seen) {
    if (seen) writeProgress(entry);
    library.setWatched(entry.video.id, seen);
  }

  function formatPosition(seconds) {
    const minutes = Math.floor(seconds / 60);
    const parts = [minutes % 60, seconds % 60].map((part) => String(part).padStart(2, '0'));
    if (minutes >= 60) parts.unshift(Math.floor(minutes / 60));
    return parts.join(':');
  }

  function episodeNumber(detail, series) {
    if (/^prologo\b/.test(detail)) {
      return [0, Number(detail.match(/parte (\d+)/)?.[1] ?? 1)];
    }
    const season = detail.match(/^(?:t|s|temporada)\s*(\d+)\s*(?:episodio|ep|e)\s*(\d+)\b/)
      ?? detail.match(/^(\d+)x(\d+)\b/);
    if (season) return season.slice(1).map(Number);
    const declaredSeason = series?.match(/-t(\d+)$/)?.[1];
    return [declaredSeason ? Number(declaredSeason) : null, Number(detail.match(/^episodios? (\d+)/)?.[1] ?? Infinity)];
  }

  function describe(video, channel) {
    const [show, ...details] = video.title.split(' — ');
    const rest = details.join(' — ');
    const detail = normalise(rest);
    const opening = video.category === 'generico' || /^(?:(?:primeiro |segundo )?generico|abertura|tema de abertura)\b/.test(detail);
    const clip = /\bexcerto\b/i.test(video.title);
    const youth = channel.id === 'series-juvenis' || video.series?.startsWith('par-de-reis-');
    const primary = opening ? 'generico' : video.recordingType ?? (youth ? 'juvenil' : video.category);
    const tags = new Set([primary, video.category]);
    if (clip) tags.add('excerto');
    const episode = episodeNumber(detail, video.series);
    const seriesName = rest && !opening && !clip && primary !== 'filme' && (video.series || Number.isFinite(episode[1])) ? show : '';
    const terms = normalise([video.title, video.series, video.archiveFile].filter(Boolean).join(' '));
    return { video, channel, primary, tags, terms, seriesName, episodeTitle: rest,
      seriesKey: seriesName ? `${channel.id}/${normalise(seriesName)}` : '', episode };
  }

  function seasonKey({ episode: [season, number] }) {
    return season ?? (Number.isFinite(number) ? 'episodes' : 'other');
  }

  function seasonLabel(season) {
    if (season === 'episodes') return t('recordingEpisodes');
    if (season === 'other') return t('recordingOtherEpisodes');
    if (season === 0) return t('recordingPrologue');
    return t('recordingSeasonNumber', { number: season });
  }

  function showOrder(a, b) {
    const aSeason = a.episode[0] ?? (Number.isFinite(a.episode[1]) ? 1 : Infinity);
    const bSeason = b.episode[0] ?? (Number.isFinite(b.episode[1]) ? 1 : Infinity);
    return aSeason - bSeason || a.episode[1] - b.episode[1] || natural.compare(a.video.title, b.video.title);
  }

  function episodeCount(length) {
    const count = new Intl.NumberFormat(window.retroLocale.language).format(length);
    return t(length === 1 ? 'recordingEpisodeCountOne' : 'recordingEpisodeCount', { count });
  }

  function makeLibrary(dialog, { onPick, onTune }) {
    const search = dialog.querySelector('#recording-search');
    const type = dialog.querySelector('#recording-type');
    const channel = dialog.querySelector('#recording-channel');
    const status = dialog.querySelector('#recording-count');
    const list = dialog.querySelector('#recording-list');
    const continueSection = dialog.querySelector('#recording-continue');
    const continueList = dialog.querySelector('#recording-continue-list');
    const catalogueView = dialog.querySelector('#recording-catalogue-view');
    const favoritesView = dialog.querySelector('#recording-favorites-view');
    const backup = dialog.querySelector('#recording-backup');
    const exportBackup = dialog.querySelector('#recording-backup-export');
    const importBackup = dialog.querySelector('#recording-backup-import');
    const backupFile = dialog.querySelector('#recording-backup-file');
    const backupStatus = dialog.querySelector('#recording-backup-status');
    const filters = dialog.querySelector('.recordings-filters');
    const favoriteChannels = dialog.querySelector('#recording-favorite-channels');
    const favoriteChannelList = dialog.querySelector('#favorite-channel-list');
    const favoriteSeries = dialog.querySelector('#recording-favorite-series');
    const favoriteSeriesList = dialog.querySelector('#favorite-series-list');
    const favoriteRecordingsTitle = dialog.querySelector('#favorite-recordings-title');
    const seriesSection = dialog.querySelector('#recording-series');
    const seriesTitle = dialog.querySelector('#recording-series-title');
    const seriesActions = dialog.querySelector('#recording-series-actions');
    const seriesDetails = dialog.querySelector('#recording-series-details');
    const seasonSelect = dialog.querySelector('#recording-season');
    const back = dialog.querySelector('#recording-series-back');
    const backLabel = back.querySelector('[data-series-back-label]');
    const more = dialog.querySelector('#recording-more');
    const close = dialog.querySelector('[data-recordings-close]');
    const touch = window.matchMedia('(pointer: coarse)');
    const viewport = window.visualViewport;
    let catalogue = null;
    let entries = [];
    const groups = new Map();
    let results = [];
    let rows = [];
    let shelf = null;
    let showingFavorites = false;
    let limit = pageSize;
    let error = false;
    let backupMessage = '';

    function showBackupMessage(message) {
      backupMessage = message;
      backupStatus.textContent = t(message);
    }

    exportBackup.addEventListener('click', () => {
      const file = new Blob([library.exportBackup()], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const download = document.createElement('a');
      download.href = url;
      download.download = 'tuga-retro-tv-estante.json';
      download.hidden = true;
      backup.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
      showBackupMessage('favoriteBackupExported');
    });

    importBackup.addEventListener('click', () => backupFile.click());
    backupFile.addEventListener('change', async () => {
      const [file] = backupFile.files;
      backupFile.value = '';
      if (!file) return;
      if (file.size > backupSizeLimit) {
        showBackupMessage('favoriteBackupTooLarge');
        return;
      }
      const messages = {
        invalid: 'favoriteBackupInvalid', storage: 'favoriteBackupStorage', merged: 'favoriteBackupMerged', unchanged: 'favoriteBackupUnchanged',
      };
      const restoreFocus = document.activeElement === importBackup;
      importBackup.disabled = true;
      try {
        showBackupMessage(messages[library.importBackup(await file.text())]);
      } catch {
        showBackupMessage('favoriteBackupReadError');
      } finally {
        importBackup.disabled = false;
        if (restoreFocus && dialog.open && !backup.hidden && document.activeElement === document.body) importBackup.focus();
      }
    });

    function fitDialog() {
      if (!dialog.open || !touch.matches) return;
      const height = viewport?.height ?? window.innerHeight;
      dialog.classList.toggle('recordings-compact', height < 460);
      dialog.style.setProperty('--recordings-window-height', `${height}px`);
      dialog.style.setProperty('--recordings-window-top', `${viewport?.offsetTop ?? 0}px`);
    }

    function fillFilters() {
      const selectedType = type.value;
      const selectedChannel = channel.value;
      type.replaceChildren(new Option(t('recordingAllTypes'), ''), ...Object.entries(typeNames)
        .map(([value, name]) => new Option(t(name), value)));
      channel.replaceChildren(new Option(t('recordingAllChannels'), ''), ...(catalogue?.channels ?? [])
        .map(({ name, id }) => new Option(name, id)));
      type.value = selectedType;
      channel.value = selectedChannel;
    }

    function selection(entry, resumeAt = 0) {
      const group = groups.get(entry.seriesKey);
      const items = group?.entries ?? (!resumeAt && !showingFavorites && results.includes(entry) ? results : [entry]);
      return { items, series: Boolean(group), resumeAt, index: items.indexOf(entry), filters: new URLSearchParams([
        ['pesquisa', search.value], ['tipo-gravacao', type.value], ['filtro-canal', channel.value],
      ].filter(([, value]) => value)) };
    }

    function updateStar(button) {
      const { favoriteId: id, favoriteTitle: title, favoriteKind: kind } = button.dataset;
      const { recordings, channels, series } = favorites.snapshot();
      const selected = kind === 'recording' ? recordings.some((item) => item.id === id)
        : (kind === 'series' ? series : channels).includes(id);
      favorites.setStar(button, title, selected);
    }

    function makeStar({ id, title, kind, channel }) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'favorite-star';
      Object.assign(button.dataset, { favoriteId: id, favoriteTitle: title, favoriteKind: kind });
      button.addEventListener('click', () => {
        if (kind === 'channel') favorites.toggleChannel(id);
        else if (kind === 'series') favorites.toggleSeries(id);
        else favorites.toggleRecording(id, channel);
      });
      updateStar(button);
      return button;
    }

    function updateWatched(button) {
      const { watchedId, watchedTitle } = button.dataset;
      const seen = library.hasWatched(watchedId);
      button.textContent = seen ? '✓' : '○';
      button.setAttribute('aria-pressed', seen);
      button.setAttribute('aria-label', t('recordingWatchedTitle', { title: watchedTitle }));
      button.title = t(seen ? 'recordingUnmarkWatched' : 'recordingMarkWatched');
      button.closest('li').querySelector('.recording-watched-label').hidden = !seen;
    }

    function card({ title: name, subtitle, glyph, action, series = false, accessibleName, favorite, entry }) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'recording-result';
      button.type = 'button';
      if (series) button.classList.add('recording-series-card');
      if (accessibleName) button.setAttribute('aria-label', accessibleName);
      const tape = document.createElement('span');
      tape.className = 'tape-icon';
      tape.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = name;
      const info = document.createElement('small');
      info.textContent = subtitle;
      const play = document.createElement('span');
      play.className = 'recording-play';
      play.textContent = glyph;
      play.setAttribute('aria-hidden', 'true');
      label.append(title);
      if (subtitle) label.append(info);
      button.append(tape, label, play);
      item.append(button);
      if (favorite) {
        item.classList.add('recording-card-with-actions');
        const actions = document.createElement('div');
        actions.className = 'recording-card-actions';
        item.append(actions);
        actions.append(makeStar(favorite));
        if (entry) {
          const seen = document.createElement('small');
          seen.className = 'recording-watched-label';
          seen.textContent = t('recordingWatched');
          label.append(seen);
          const toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'recording-watch-toggle';
          Object.assign(toggle.dataset, { watchedId: entry.video.id, watchedTitle: entry.video.title });
          toggle.addEventListener('click', () => setWatched(entry, !library.hasWatched(entry.video.id)));
          actions.append(toggle);
          updateWatched(toggle);
        }
      }
      button.addEventListener('click', action);
      return item;
    }

    function resultNode(entry, { resumeAt = 0, episodeOnly = false } = {}) {
      const time = resumeAt ? formatPosition(resumeAt) : '';
      const details = resumeAt ? [t('recordingResumeAt', { time })] : [entry.video.year, t(typeNames[entry.primary])];
      return card({
        title: episodeOnly ? entry.episodeTitle : entry.video.title,
        subtitle: [entry.channel.name, ...details].filter(Boolean).join(' · '), glyph: '▶',
        favorite: { id: entry.video.id, title: entry.video.title, kind: 'recording', channel: entry.channel.id },
        entry,
        accessibleName: resumeAt ? t('recordingResumeTitle', { title: entry.video.title, time }) : '',
        action: () => {
          const chosen = selection(entry, resumeAt);
          window.retroTVDialog.close(dialog);
          onPick(chosen);
        },
      });
    }

    function seriesFavorite(group) {
      return { id: group.key, title: group.name, kind: 'series' };
    }

    function seriesCard(group, firstMatch, returnList, returnIndex) {
      return card({
        title: group.name, subtitle: `${group.channel} · ${episodeCount(group.entries.length)}`, glyph: '›', series: true,
        favorite: seriesFavorite(group),
        action: () => {
          shelf = { group, season: seasonKey(firstMatch), returnList, returnIndex, returnLimit: limit, scrollTop: dialog.scrollTop };
          limit = pageSize;
          render();
          seriesTitle.focus({ preventScroll: true });
          seriesSection.scrollIntoView({ block: 'nearest' });
        },
      });
    }

    function listRow(row, index) {
      if (!row.group) return resultNode(row, { episodeOnly: Boolean(shelf) });
      return seriesCard(row.group, row.firstMatch, list, index);
    }

    function renderContinue() {
      const cards = [];
      if (!showingFavorites && !shelf && !search.value.trim() && !type.value && !channel.value && entries.length) {
        for (const { id, channel: station, seconds } of readProgress()) {
          const entry = entries.find((item) => item.video.id === id && item.channel.id === station)
            ?? entries.find((item) => item.video.id === id);
          if (!entry) continue;
          cards.push(resultNode(entry, { resumeAt: seconds }));
          if (cards.length === 4) break;
        }
      }
      continueList.replaceChildren(...cards);
      continueSection.hidden = !cards.length;
    }

    function renderSeasonCount() {
      const seen = rows.filter(({ video }) => library.hasWatched(video.id)).length;
      const format = new Intl.NumberFormat(window.retroLocale.language);
      status.textContent = `${episodeCount(rows.length)} · ${t('recordingWatchedCount', {
        count: format.format(seen), total: format.format(rows.length),
      })}`;
    }

    function addResults(start) {
      list.append(...rows.slice(start, limit).map((row, index) => listRow(row, start + index)));
      more.hidden = limit >= rows.length;
    }

    function filteredEntries() {
      const words = normalise(search.value).split(' ').filter(Boolean);
      const ids = new Set();
      return entries.filter((entry) => {
        if ((type.value && !entry.tags.has(type.value))
          || (channel.value && channel.value !== entry.channel.id)
          || !words.every((word) => entry.terms.includes(word))
          || ids.has(entry.video.id)) return false;
        ids.add(entry.video.id);
        return true;
      });
    }

    function browseRows() {
      const counts = new Map();
      for (const { seriesKey } of results) {
        if (seriesKey) counts.set(seriesKey, (counts.get(seriesKey) ?? 0) + 1);
      }
      const shown = new Set();
      return results.flatMap((entry) => {
        const key = entry.seriesKey;
        if ((counts.get(key) ?? 0) < 2) return [entry];
        if (shown.has(key)) return [];
        shown.add(key);
        return [{ group: groups.get(key), firstMatch: entry }];
      });
    }

    function renderFavorites() {
      const saved = favorites.snapshot();
      const channels = saved.channels.map((id) => catalogue?.channels.find((station) => station.id === id)).filter(Boolean);
      const savedSeries = saved.series.map((key) => groups.get(key)).filter(Boolean);
      favoriteChannels.hidden = !channels.length;
      favoriteSeries.hidden = !savedSeries.length;
      favoriteChannelList.replaceChildren(...channels.map((station) => card({
        title: station.name, glyph: '▶',
        accessibleName: t('favoriteTune', { channel: station.name }),
        favorite: { id: station.id, title: station.name, kind: 'channel' },
        action: () => {
          window.retroTVDialog.close(dialog);
          onTune(station);
        },
      })));
      favoriteSeriesList.replaceChildren(...savedSeries.map((group, index) =>
        seriesCard(group, group.entries[0], favoriteSeriesList, index)));
      rows = saved.recordings.map(({ id, channel: station }) => entries.find((entry) => entry.video.id === id && entry.channel.id === station)
        ?? entries.find((entry) => entry.video.id === id)).filter(Boolean);
      const hasFavorites = channels.length || savedSeries.length;
      favoriteRecordingsTitle.hidden = !rows.length && !hasFavorites;
      status.textContent = t(error ? 'catalogError' : !catalogue ? 'loadingSchedule'
        : !rows.length ? (hasFavorites ? 'favoriteNoRecordings' : 'favoriteEmpty')
          : rows.length === 1 ? 'recordingCountOne' : 'recordingCount', { count: new Intl.NumberFormat(window.retroLocale.language).format(rows.length) });
    }

    function render() {
      results = filteredEntries();
      filters.hidden = showingFavorites;
      backup.hidden = !showingFavorites || Boolean(shelf);
      catalogueView.setAttribute('aria-pressed', !showingFavorites);
      favoritesView.setAttribute('aria-pressed', showingFavorites);
      favoriteChannels.hidden = true;
      favoriteSeries.hidden = true;
      favoriteRecordingsTitle.hidden = true;
      seriesSection.hidden = !shelf;
      const count = new Intl.NumberFormat(window.retroLocale.language).format(results.length);
      if (shelf) {
        const { group, season } = shelf;
        rows = group.seasons.get(season);
        seriesTitle.textContent = group.name;
        seriesActions.replaceChildren(makeStar(seriesFavorite(group)));
        backLabel.textContent = t(showingFavorites ? 'recordingSeriesBackFavorites' : 'recordingSeriesBack');
        const onlyOne = group.seasons.size === 1;
        seriesDetails.textContent = onlyOne && season !== 'episodes' ? `${group.channel} · ${seasonLabel(season)}` : group.channel;
        seasonSelect.parentElement.hidden = onlyOne;
        seasonSelect.replaceChildren(...Array.from(group.seasons.keys(), (key) => new Option(seasonLabel(key), String(key))));
        seasonSelect.value = String(season);
        renderSeasonCount();
      } else if (showingFavorites) {
        renderFavorites();
      } else {
        rows = browseRows();
        status.textContent = t(error ? 'catalogError' : !catalogue ? 'loadingSchedule'
          : results.length === 0 ? 'recordingNoResults' : results.length === 1 ? 'recordingCountOne' : 'recordingCount', { count });
      }
      list.replaceChildren();
      addResults(0);
      renderContinue();
    }

    function resetLibrary() {
      shelf = null;
      limit = pageSize;
      render();
    }

    function switchView(showFavorites) {
      if (showingFavorites === showFavorites) return;
      showingFavorites = showFavorites;
      resetLibrary();
    }

    catalogueView.addEventListener('click', () => switchView(false));
    favoritesView.addEventListener('click', () => switchView(true));
    favorites.subscribe(() => {
      if (showingFavorites && !shelf) {
        const active = document.activeElement?.closest('.favorite-star');
        const parent = active?.closest('.recording-list');
        const index = parent ? Array.from(parent.children).indexOf(active.closest('li')) : -1;
        render();
        if (index >= 0 && dialog.open) {
          const next = parent.children[Math.min(index, parent.children.length - 1)]?.querySelector('.favorite-star');
          (next ?? favoritesView).focus({ preventScroll: true });
        }
      } else {
        for (const button of dialog.querySelectorAll('.favorite-star')) updateStar(button);
      }
    });

    library.subscribeWatched(() => {
      const active = document.activeElement;
      const continueCard = active?.closest('#recording-continue-list > li');
      const index = Array.prototype.indexOf.call(continueList.children, continueCard);
      const classes = active?.classList;
      for (const button of dialog.querySelectorAll('#recording-list .recording-watch-toggle')) updateWatched(button);
      if (shelf) renderSeasonCount();
      renderContinue();
      if (index >= 0 && dialog.open) {
        const selector = classes.contains('favorite-star') ? '.favorite-star'
          : classes.contains('recording-watch-toggle') ? '.recording-watch-toggle' : '.recording-result';
        const next = continueList.children[Math.min(index, continueList.children.length - 1)]?.querySelector(selector);
        (next ?? catalogueView).focus({ preventScroll: true });
      }
    });

    for (const [field, event] of [[search, 'input'], [type, 'change'], [channel, 'change']]) {
      field.addEventListener(event, resetLibrary);
    }
    seasonSelect.addEventListener('change', () => {
      shelf.season = [...shelf.group.seasons.keys()].find((key) => String(key) === seasonSelect.value);
      limit = pageSize;
      render();
    });
    back.addEventListener('click', () => {
      const { returnList, returnIndex, returnLimit, scrollTop } = shelf;
      shelf = null;
      limit = returnLimit;
      render();
      dialog.scrollTop = scrollTop;
      const previous = returnList.children[returnIndex]?.firstElementChild;
      (previous ?? (showingFavorites ? favoritesView : catalogueView)).focus({ preventScroll: true });
    });
    more.addEventListener('click', () => {
      const start = limit;
      limit += pageSize;
      addResults(start);
      list.children[start]?.firstElementChild.focus();
    });
    close.addEventListener('click', () => window.retroTVDialog.close(dialog));
    search.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const first = list.querySelector('.recording-result');
      if (first) first.focus();
      else search.blur();
    });
    window.addEventListener('resize', fitDialog);
    viewport?.addEventListener('resize', fitDialog);
    viewport?.addEventListener('scroll', fitDialog);
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !dialog.showModal) window.retroTVDialog.close(dialog);
      if (!event.target.matches('.recording-result')) return;
      const resultList = event.target.closest('.recording-list');
      const columns = getComputedStyle(resultList).gridTemplateColumns.split(' ').length;
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
      if (!(event.key in steps)) return;
      const index = Array.prototype.indexOf.call(resultList.children, event.target.parentElement) + steps[event.key];
      const next = resultList.children[index]?.firstElementChild;
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });
    subscribe(() => { fillFilters(); render(); showBackupMessage(backupMessage); });
    fillFilters();

    return {
      setCatalogue(data) {
        catalogue = data;
        error = !data;
        entries = data?.channels.flatMap((station) => station.videos.map((video) => describe(video, station))) ?? [];
        entries.sort((a, b) => natural.compare(a.video.title, b.video.title));
        groups.clear();
        for (const entry of entries) {
          if (!entry.seriesKey) continue;
          if (!groups.has(entry.seriesKey)) groups.set(entry.seriesKey, {
            key: entry.seriesKey, name: entry.seriesName, channel: entry.channel.name, entries: [], seasons: new Map(),
          });
          groups.get(entry.seriesKey).entries.push(entry);
        }
        for (const { entries: episodes, seasons } of groups.values()) {
          for (const episode of episodes.sort(showOrder)) {
            const key = seasonKey(episode);
            if (!seasons.has(key)) seasons.set(key, []);
            seasons.get(key).push(episode);
          }
        }
        fillFilters();
        resetLibrary();
      },
      fromLink(params) {
        search.value = params.get('pesquisa') ?? '';
        type.value = params.get('tipo-gravacao') ?? '';
        channel.value = params.get('filtro-canal') ?? '';
        resetLibrary();
        const id = params.get('gravacao');
        const station = params.get('canal');
        const entry = entries.find((item) => item.video.id === id && (!station || item.channel.id === station));
        return entry ? selection(entry) : null;
      },
      open(showFavorites = false) {
        if (showFavorites) switchView(true);
        render();
        const livingRoom = document.documentElement.classList.contains('living-room');
        search.autofocus = !livingRoom && !touch.matches && !showingFavorites;
        close.autofocus = livingRoom || touch.matches || showingFavorites;
        window.retroTVDialog.open(dialog);
        if (livingRoom) close.focus({ preventScroll: true });
        fitDialog();
      },
    };
  }

  window.retroRecordings = { describe, makeLibrary, writeProgress, setWatched };
})();
