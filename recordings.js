'use strict';

(() => {
  const { t, subscribe } = window.retroLocale;
  const typeNames = {
    anuncio: 'recordingAdverts', juvenil: 'recordingYouth', desenhos: 'recordingAnimation',
    filme: 'recordingFilms', programa: 'recordingShows', generico: 'recordingOpenings',
    excerto: 'recordingClips', musica: 'recordingMusic', noticias: 'recordingNews', infantil: 'recordingChildren',
  };
  const pageSize = 24;
  const natural = new Intl.Collator('pt-PT', { numeric: true, sensitivity: 'base' });
  const normalise = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function episodeNumber(detail) {
    if (/^prologo\b/.test(detail)) {
      return [0, Number(detail.match(/parte (\d+)/)?.[1] ?? 1)];
    }
    const season = detail.match(/^(?:t|temporada)\s*(\d+)\s*(?:e|ep|episodio)\s*(\d+)/);
    if (season) return season.slice(1).map(Number);
    return [1, Number(detail.match(/^episodio (\d+)/)?.[1] ?? Infinity)];
  }

  function describe(video, channel) {
    const [show, rest = ''] = video.title.split(' — ', 2);
    const detail = normalise(rest);
    const opening = video.category === 'generico' || /^(?:(?:primeiro |segundo )?generico|abertura|tema de abertura)\b/.test(detail);
    const clip = /\bexcerto\b/i.test(video.title);
    const youth = channel.id === 'series-juvenis' || video.series?.startsWith('par-de-reis-');
    const primary = opening ? 'generico' : video.recordingType ?? (youth ? 'juvenil' : video.category);
    const tags = new Set([primary, video.category]);
    if (clip) tags.add('excerto');
    const episodic = rest && !opening && !clip && primary !== 'filme'
      && (video.series || /^(?:episodio |t\d+\s*(?:e|ep)|temporada \d+ episod|prologo\b)/.test(detail));
    const terms = normalise([video.title, video.series, video.archiveFile].filter(Boolean).join(' '));
    return { video, channel, primary, tags, terms, show: episodic ? normalise(show) : '', episode: episodeNumber(detail) };
  }

  function showOrder(a, b) {
    return a.episode[0] - b.episode[0] || a.episode[1] - b.episode[1] || natural.compare(a.video.title, b.video.title);
  }

  function makeLibrary(dialog, onPick) {
    const search = dialog.querySelector('#recording-search');
    const type = dialog.querySelector('#recording-type');
    const channel = dialog.querySelector('#recording-channel');
    const status = dialog.querySelector('#recording-count');
    const list = dialog.querySelector('#recording-list');
    const more = dialog.querySelector('#recording-more');
    const close = dialog.querySelector('[data-recordings-close]');
    const touch = window.matchMedia('(pointer: coarse)');
    const viewport = window.visualViewport;
    let catalogue = null;
    let entries = [];
    let results = [];
    let limit = pageSize;
    let error = false;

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

    function selection(entry) {
      const series = Boolean(entry.show);
      const items = series
        ? entries.filter((other) => other.show === entry.show && other.channel.id === entry.channel.id).sort(showOrder)
        : results.includes(entry) ? results : [entry];
      return { items, series, index: items.indexOf(entry), filters: new URLSearchParams([
        ['pesquisa', search.value], ['tipo-gravacao', type.value], ['filtro-canal', channel.value],
      ].filter(([, value]) => value)) };
    }

    function resultNode(entry) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'recording-result';
      button.type = 'button';
      const tape = document.createElement('span');
      tape.className = 'tape-icon';
      tape.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = entry.video.title;
      const info = document.createElement('small');
      info.textContent = [entry.channel.name, entry.video.year, t(typeNames[entry.primary])].filter(Boolean).join(' · ');
      const play = document.createElement('span');
      play.className = 'recording-play';
      play.textContent = '▶';
      play.setAttribute('aria-hidden', 'true');
      label.append(title, info);
      button.append(tape, label, play);
      item.append(button);
      button.addEventListener('click', () => {
        const chosen = selection(entry);
        window.retroTVDialog.close(dialog);
        onPick(chosen);
      });
      return item;
    }

    function addResults(start) {
      list.append(...results.slice(start, limit).map(resultNode));
      more.hidden = limit >= results.length;
    }

    function render() {
      const words = normalise(search.value).split(' ').filter(Boolean);
      const ids = new Set();
      results = entries.filter((entry) => {
        if ((type.value && !entry.tags.has(type.value))
          || (channel.value && channel.value !== entry.channel.id)
          || !words.every((word) => entry.terms.includes(word))
          || ids.has(entry.video.id)) return false;
        ids.add(entry.video.id);
        return true;
      });
      limit = pageSize;
      const count = new Intl.NumberFormat(window.retroLocale.language).format(results.length);
      status.textContent = t(error ? 'catalogError' : !catalogue ? 'loadingSchedule'
        : results.length === 0 ? 'recordingNoResults' : results.length === 1 ? 'recordingCountOne' : 'recordingCount', { count });
      list.replaceChildren();
      addResults(0);
    }

    for (const [field, event] of [[search, 'input'], [type, 'change'], [channel, 'change']]) {
      field.addEventListener(event, render);
    }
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
      const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
      if (!(event.key in steps)) return;
      const index = Array.prototype.indexOf.call(list.children, event.target.parentElement) + steps[event.key];
      const next = list.children[index]?.firstElementChild;
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });
    subscribe(() => { fillFilters(); render(); });
    fillFilters();

    return {
      setCatalogue(data) {
        catalogue = data;
        error = !data;
        entries = data?.channels.flatMap((station) => station.videos.map((video) => describe(video, station))) ?? [];
        entries.sort((a, b) => natural.compare(a.video.title, b.video.title));
        fillFilters();
        render();
      },
      fromLink(params) {
        search.value = params.get('pesquisa') ?? '';
        type.value = params.get('tipo-gravacao') ?? '';
        channel.value = params.get('filtro-canal') ?? '';
        render();
        const id = params.get('gravacao');
        const station = params.get('canal');
        const entry = entries.find((item) => item.video.id === id && (!station || item.channel.id === station));
        return entry ? selection(entry) : null;
      },
      open() {
        render();
        search.autofocus = !touch.matches;
        close.autofocus = touch.matches;
        window.retroTVDialog.open(dialog);
        fitDialog();
      },
    };
  }

  window.retroRecordings = { makeLibrary };
})();
