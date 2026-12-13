'use strict';

(() => {
  const { lisbonTime, broadcastWindow } = window.retroSchedule;
  const { archiveId } = window.retroVideoSource;
  const weekdays = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
  const youtubeId = /^[A-Za-z0-9_-]{11}$/;
  const channelId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const text = (value) => typeof value === 'string' && value.trim().length > 0;
  const positive = (value) => Number.isSafeInteger(value) && value > 0;
  const unique = (values) => new Set(values).size === values.length;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/;

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }

  function parseYouTube(value) {
    if (youtubeId.test(value)) return value;
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      if (!['https:', 'http:'].includes(url.protocol)) return null;
      const [type, segment] = url.pathname.split('/').filter(Boolean);
      let id;
      if (url.hostname === 'youtu.be') id = type;
      if (['www.youtube.com', 'youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'].includes(url.hostname)) {
        id = type === 'watch' ? url.searchParams.get('v') : ['shorts', 'embed', 'live', 'v'].includes(type) ? segment : null;
      }
      return id && youtubeId.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function webUrl(value) {
    try {
      return ['https:', 'http:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }

  function lisbonInput(value) {
    const time = lisbonTime(new Date(value));
    return `${time.date}T${time.display}`;
  }

  function fromLisbon(value) {
    const utc = Date.parse(`${value}:00Z`);
    requireValue(Number.isFinite(utc), 'Indica uma data e hora válidas.');
    // Sample both sides of any daylight-saving change near the selected date.
    const offsets = new Set([-86_400_000, 0, 86_400_000].map((delta) => {
      const probe = utc + delta;
      return Date.parse(`${lisbonInput(probe)}:00Z`) - probe;
    }));
    const matches = [...offsets].map((offset) => utc - offset).filter((time) => lisbonInput(time) === value);
    requireValue(matches.length, 'Esta hora é saltada na mudança de hora em Lisboa. Escolhe outra hora.');
    requireValue(matches.length === 1, 'Esta hora repete-se na mudança de hora em Lisboa. Escolhe outra hora.');
    return new Date(matches[0]).toISOString();
  }

  function validateBroadcasts(channel) {
    if (channel.broadcasts === undefined) return;
    requireValue(Array.isArray(channel.broadcasts), `A lista de emissões de ${channel.name} é inválida.`);
    const windows = channel.broadcasts.map((entry) => {
      const window = object(entry) && timestamp.test(entry.startsAt) && broadcastWindow(channel, entry);
      requireValue(window, `Cada emissão em ${channel.name} precisa de data e de um vídeo desse canal com duração.`);
      requireValue(new Date(window.start).toISOString() === entry.startsAt, `Há uma data de emissão inválida em ${channel.name}.`);
      return window;
    }).sort((a, b) => a.start - b.start);
    for (let index = 1; index < windows.length; index += 1) {
      const previous = windows[index - 1];
      const next = windows[index];
      requireValue(previous.end <= next.start,
        `Emissões sobrepostas em ${channel.name} (“${previous.video.title}” e “${next.video.title}”).`);
    }
  }

  function validateCatalogue(catalogue) {
    requireValue(object(catalogue) && object(catalogue.periods) && Array.isArray(catalogue.modes)
      && Array.isArray(catalogue.channels), 'O ficheiro precisa de listas de canais, modos e períodos.');
    for (const [period, hours] of Object.entries(catalogue.periods)) {
      requireValue(Array.isArray(hours) && hours.length === 2 && hours[0] !== hours[1]
        && hours.every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 1440),
      `O horário “${period}” é inválido.`);
    }
    requireValue(catalogue.modes.length && catalogue.modes.every((mode) => object(mode) && text(mode.id) && text(mode.label)
      && (mode.categories === undefined || (Array.isArray(mode.categories) && mode.categories.every(text))))
      && unique(catalogue.modes.map(({ id }) => id)), 'O catálogo precisa de modos de emissão com nomes e identificadores únicos.');
    requireValue(catalogue.modes.some(({ schedule }) => schedule), 'O catálogo precisa de um modo com grelha.');
    for (const channel of catalogue.channels) {
      requireValue(object(channel) && text(channel.name) && text(channel.id) && channelId.test(channel.id)
        && positive(channel.number) && Array.isArray(channel.videos), 'Há um canal com nome, número, identificador ou lista de vídeos inválidos.');
      for (const video of channel.videos) {
        const source = video?.source;
        const validId = source === 'archive' ? video.id === archiveId(video.archiveItem, video.archiveFile)
          : (source === undefined || source === 'youtube') && youtubeId.test(video?.id);
        requireValue(object(video) && text(video.id) && validId && text(video.title)
          && positive(video.year) && text(video.category), `Há um vídeo com dados inválidos em ${channel.name}.`);
        requireValue(video.durationSeconds === undefined || (positive(video.durationSeconds) && video.durationSeconds <= 604800),
          `A duração de “${video.title}” tem de estar entre 1 e 604800 segundos.`);
        requireValue(video.publisher === undefined || (object(video.publisher) && text(video.publisher.name) && webUrl(video.publisher.url)),
          `Os créditos de “${video.title}” precisam de um nome e uma ligação HTTP ou HTTPS.`);
        requireValue(video.schedule === undefined || (Array.isArray(video.schedule) && video.schedule.every((rule) =>
          object(rule) && Object.hasOwn(catalogue.periods, rule.period) && Array.isArray(rule.days)
          && rule.days.length && rule.days.every((day) => weekdays.includes(day)))),
        `O horário semanal de “${video.title}” é inválido.`);
      }
      requireValue(unique(channel.videos.map(({ id }) => id)), `Já existe um vídeo com esse ID em ${channel.name}.`);
      if (channel.marathons !== undefined) {
        requireValue(Array.isArray(channel.marathons) && channel.marathons.every((marathon) =>
          object(marathon) && (marathon.title === undefined || text(marathon.title)) && dateOnly.test(marathon.startDate)
          && Number.isFinite(Date.parse(marathon.startDate))
          && lisbonTime(new Date(`${marathon.startDate}T12:00:00Z`)).day === marathon.day
          && Array.isArray(marathon.series) && marathon.series.length && marathon.series.every((series) =>
            channel.videos.some((video) => video.series === series && positive(video.durationSeconds)))),
        `Uma maratona de ${channel.name} ficaria sem episódios com duração.`);
      }
      validateBroadcasts(channel);
    }
    requireValue(unique(catalogue.channels.map(({ id }) => id)), 'Já existe um canal com esse identificador.');
    requireValue(unique(catalogue.channels.map(({ number }) => number)), 'Já existe um canal com esse número.');
    return catalogue;
  }

  async function catalogueVersion(catalogue) {
    const json = JSON.stringify(catalogue);
    if (!globalThis.crypto?.subtle) return json;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function getPublishedCatalogue() {
    const response = await fetch('./videos.json', { cache: 'no-store' });
    const catalogue = await response.json();
    if (!response.ok) throw new Error(catalogue.error ?? `HTTP ${response.status}`);
    return { catalogue: validateCatalogue(catalogue), version: response.headers.get('ETag') };
  }

  async function getArchiveMetadata(item, signal) {
    const response = await fetch(`./archive-metadata?${new URLSearchParams({ item })}`, { signal });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error ?? `HTTP ${response.status}`), { status: response.status });
    return result;
  }

  async function getYouTubeStatus(id, signal) {
    const response = await fetch(`./youtube-check?${new URLSearchParams({ id })}`, { signal });
    if (!response.ok) throw new Error(`O painel respondeu com HTTP ${response.status}.`);
    return response.json();
  }

  async function publishCatalogue(baseVersion, catalogue) {
    const response = await fetch('./publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'If-Match': baseVersion },
      body: serializeCatalogue(catalogue),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
    return result;
  }

  function serializeCatalogue(catalogue) {
    return `${JSON.stringify(catalogue, null, 2)}\n`;
  }

  window.retroAdmin = { weekdays, parseYouTube, lisbonInput, fromLisbon, validateCatalogue,
    catalogueVersion, getPublishedCatalogue, getArchiveMetadata, getYouTubeStatus, publishCatalogue, serializeCatalogue };
})();
