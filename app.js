'use strict';

const $ = (selector) => document.querySelector(selector);
const { t } = window.retroLocale;
const { lisbonTime, activeMarathon: scheduledMarathon, activeBroadcast, upcomingBroadcast,
  matchingVideos: programmeVideos, fetchCatalogue } = window.retroSchedule;
const pageOptions = new URLSearchParams(location.search);
const room = $('.room');
const tv = $('#tv');
const slot = $('#player-slot');
const { archiveId, archiveMediaUrl, watchUrl: videoWatchUrl } = window.retroVideoSource;
const screenAction = $('#screen-action');
const recordingSource = $('#recording-source');
const menu = $('#tv-menu');
const menuButton = $('#menu-button');
const remotePanel = $('#remote-panel');
const remoteMenuButton = $('#remote-menu-button');
const autoplayRetry = $('#autoplay-retry');
const volumeDisplay = $('#volume-osd');
const number = (value) => String(value).padStart(2, '0');
const secondsPerDay = 86_400;
const pictureTimeout = 12_000;
const archivePictureTimeout = 18_000;
const maxFailedVideos = 4;
const preferenceKey = 'tuga-retro-tv';
const decades = [1990, 2000];
const decadeButtons = document.querySelectorAll('[data-decade]');
const recordingsMode = { id: 'gravacoes', label: 'Gravações', labelEn: 'Recordings' };
const retroSessionMode = { id: 'sessao-retro', label: 'Sessão retro', labelEn: 'Retro session' };
const recordingsDialog = $('#recordings-dialog');
const { jump: recordingJump, makeRemote: makeRecordingRemote } = window.retroRecordingRemote;

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(preferenceKey)) ?? {};
  } catch {
    return {};
  }
}

const preferences = readPreferences();
let savedDecade = decades.includes(preferences.decade) ? preferences.decade : null;
const state = {
  catalog: null, mode: null, channels: [], channel: null, power: false, recording: null, session: null,
  decade: pageOptions.get('todas-decadas') === '1' ? null : savedDecade,
  volume: Number.isFinite(preferences.volume) ? Math.min(100, Math.max(0, preferences.volume)) : 65,
  muted: preferences.muted === true, retro: preferences.retro !== false, clock: preferences.clock !== false,
  pictureOnly: preferences.pictureOnly === true,
  sleepUntil: 0, generation: 0, video: null, queuedVideo: null, player: null, timer: 0, lastSchedule: '',
  liveNext: null, liveBroadcastEnd: undefined,
  scheduleMinute: '',
  menuOpen: false, resumeAfterMenu: false, playerReady: false, playing: false, needsPlayback: false,
  recordingPaused: false, buffering: false,
};
let powerTimer = 0;
let volumeTimer = 0;
let noiseTimer = 0;
let menuPage = 'home';
let reloadPicture;
let startPlayback;
let watchAfterSeek;
let stopWatchingPicture;
let recordingSeek;
let saveRecordingProgress;
let screenText = { type: 'off', title: 'standby', copy: '', status: 'standby', action: 'power' };
const remoteListeners = new Set();
let remoteUpdatePending = false;
let lastLiveLineup;
const { describe, makeLibrary, writeProgress, setWatched } = window.retroRecordings;
const { favorites } = window.retroLibrary;
const channelStars = document.querySelectorAll('[data-favorite-current]');
const recordings = makeLibrary(recordingsDialog, { onPick: selectRecording, onTune: tuneFavoriteChannel });
const renderRecordingRemote = makeRecordingRemote($('#room-recording-remote'), (action) => window.retroTV.command(action));
const renderLiveLineup = window.retroLiveLineup($('#remote-live-lineup'));

function isRecordings() {
  return state.mode === recordingsMode;
}

function isRetroSession() {
  return state.mode === retroSessionMode;
}

function currentSessionPart() {
  return state.session?.parts[state.session.index];
}

function selectedRecording() {
  return state.recording?.items[state.recording.index];
}

function currentStation() {
  if (isRecordings()) return selectedRecording()?.channel;
  if (isRetroSession()) {
    const part = currentSessionPart();
    return part?.entries[part.choice].channel;
  }
  return state.channel;
}

function canStepRecording(step) {
  return Boolean(state.power && state.recording?.items[state.recording.index + step]);
}

function readRecordingTransport() {
  if (!isRecordings()) return null;
  const active = state.power && !state.menuOpen;
  const hasPicture = active && state.playerReady && screenText.type === 'player';
  const duration = hasPicture ? state.player.getDuration() : 0;
  return {
    playing: hasPicture && state.playing,
    paused: state.recordingPaused,
    series: Boolean(state.recording?.series),
    canToggle: hasPicture || (active && (state.playerReady && state.needsPlayback || screenText.status === 'recordingEnded')),
    canSeek: Number.isFinite(duration) && duration > 0,
    previous: canStepRecording(-1), next: canStepRecording(1),
  };
}

function toggleRecordingPlayback() {
  const transport = readRecordingTransport();
  if (!transport?.canToggle) return;
  if (transport.playing) {
    state.recordingPaused = true;
    state.playing = false;
    stopWatchingPicture?.();
    state.player.pauseVideo();
    syncScreen();
    renderScreenText();
  } else if (screenText.status === 'recordingEnded') {
    void tune();
  } else {
    startPlayback?.();
  }
}

function seekRecording(offset = null) {
  if (!readRecordingTransport()?.canSeek) return;
  const { player } = state;
  const now = performance.now();
  const current = player.getCurrentTime();
  // The iframe can report its previous position briefly after a jump.
  const base = recordingSeek && (state.buffering || now < recordingSeek.until)
    && Math.abs(current - recordingSeek.position) > 1
    ? recordingSeek.position : current;
  const position = offset === null ? 0 : Math.max(0, Math.min(base + offset, player.getDuration() - .25));
  if (!Number.isFinite(position)) return;
  recordingSeek = { position, from: current, until: now + 850 };
  player.seekTo(position, true);
  if (state.playing) watchAfterSeek?.();
}

function availableModes() {
  return state.catalog ? [...state.catalog.modes, retroSessionMode, recordingsMode] : [];
}

function readLiveLineup(time = lisbonTime()) {
  if (!state.mode?.schedule || !state.power) return null;
  const now = screenText.type === 'loading' || screenText.type === 'player' ? state.video : state.queuedVideo;
  let next = state.liveNext;
  let nextAt;
  if (state.channel?.broadcasts?.length) {
    let until = state.liveBroadcastEnd;
    if (until === undefined && state.playerReady) {
      const position = state.player.getCurrentTime();
      const duration = state.player.getDuration();
      if (Number.isFinite(position) && duration > position) until = time.timestamp + (duration - position) * 1_000;
    }
    const broadcast = upcomingBroadcast(state.channel, time, tuningMode(), until);
    if (broadcast) {
      next = broadcast.video;
      nextAt = lisbonTime(new Date(broadcast.start)).display;
    }
  }
  return { now: now?.title, status: screenText.status, next: next?.title, nextAt };
}

function updateLiveLineup(time) {
  const lineup = readLiveLineup(time);
  const signature = JSON.stringify(lineup);
  if (signature === lastLiveLineup) return;
  lastLiveLineup = signature;
  renderLiveLineup(lineup);
  publishRemoteState();
}

function readRemoteState() {
  return {
    power: state.power, muted: state.muted, volume: state.volume,
    channel: currentStation()?.id, mode: state.mode?.id,
    programme: screenText.video?.title, status: screenText.status, needsPlayback: state.needsPlayback,
    recordingPrevious: isRecordings() && canStepRecording(-1), recordingNext: isRecordings() && canStepRecording(1),
    recordingTransport: readRecordingTransport(),
    liveLineup: readLiveLineup(),
    retroSession: isRetroSession() ? {
      part: !state.session?.ended && currentSessionPart()?.label,
      previous: canStepSession(-1), next: canStepSession(1),
    } : null,
    canReloadPicture: screenText.type === 'player' && !state.menuOpen && !state.needsPlayback && !state.recordingPaused,
    fullscreen: tv.classList.contains('is-expanded'),
    channels: state.channels.map(({ id, number, name }) => ({ id, number, name })),
    modes: availableModes().map(({ id, label, labelEn }) => ({ id, label, labelEn })),
  };
}

function publishRemoteState() {
  if (!remoteListeners.size || remoteUpdatePending) return;
  remoteUpdatePending = true;
  Promise.resolve().then(() => {
    remoteUpdatePending = false;
    const snapshot = readRemoteState();
    for (const listener of remoteListeners) listener(snapshot);
  });
}

function rememberPreferences() {
  const { volume, muted, retro, clock, pictureOnly } = state;
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ volume, muted, retro, clock, pictureOnly, decade: savedDecade }));
  } catch {
    // Os comandos continuam disponíveis quando o navegador bloqueia o armazenamento local.
  }
}

function tuningMode() {
  return state.decade ? { ...state.mode, decade: state.decade } : state.mode;
}

function activeMarathon(channel, time, mode = tuningMode()) {
  return mode.schedule ? scheduledMarathon(channel, time, mode) : null;
}

function matchingVideos(channel, time, mode = tuningMode(), marathon = activeMarathon(channel, time, mode)) {
  return programmeVideos(channel, time, mode, state.catalog.periods, marathon);
}

function scheduleSignature(videos, marathon, time, broadcast) {
  if (broadcast) return `broadcast:${broadcast.start}`;
  return marathon ? `marathon:${time.date}` : videos.map(({ id }) => id).join(',');
}

function marathonLineup(videos, marathon, time, selected) {
  if (selected) {
    const index = videos.indexOf(selected);
    return { queue: [...videos.slice(index), ...videos.slice(0, index)], offset: 0 };
  }
  const total = videos.reduce((seconds, video) => seconds + video.durationSeconds, 0);
  // Keep long series moving across Saturdays. Shorter marathons start again each week.
  const weeks = (Date.parse(time.date) - Date.parse(marathon.startDate)) / (7 * secondsPerDay * 1000);
  const elapsed = (total > secondsPerDay ? weeks * secondsPerDay : 0) + time.minutes * 60 + time.seconds;
  let offset = elapsed % total;
  const index = videos.findIndex(({ durationSeconds }) => {
    if (offset < durationSeconds) return true;
    offset -= durationSeconds;
    return false;
  });
  return { queue: [...videos.slice(index), ...videos.slice(0, index)], offset };
}

function shuffled(items) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function sessionOptions(entries, preferred) {
  const ids = new Set();
  const ranked = shuffled(entries).sort((a, b) => Number(preferred(b)) - Number(preferred(a))).filter(({ video }) => {
    if (ids.has(video.id)) return false;
    ids.add(video.id);
    return true;
  });
  const first = ranked[0];
  const otherSource = ranked.find((entry) => entry.video.source !== first.video.source);
  const choices = otherSource ? [first, otherSource, ...ranked.filter((entry) => entry !== first && entry !== otherSource)] : ranked;
  return choices.slice(0, 3);
}

function buildRetroSession() {
  const lastEpisode = state.session?.parts[1].entries[0].video.id;
  const choices = state.decade ? [state.decade] : shuffled(decades);
  for (const decade of choices) {
    const catalogue = state.catalog.channels.flatMap((channel) => channel.videos
      .filter(({ year }) => year >= decade && year < decade + 10).map((video) => ({ channel, video })));
    const openings = catalogue.filter(({ video }) => video.category === 'generico');
    const adverts = catalogue.filter(({ video }) => video.category === 'anuncio');
    const episodes = catalogue.filter(({ channel, video }) => {
      if (!['desenhos', 'infantil', 'programa'].includes(video.category)) return false;
      const { seriesName, episode: [season, number] } = describe(video, channel);
      return seriesName && season !== 0 && Number.isFinite(number);
    });
    if (!episodes.length || !adverts.length || !openings.length) continue;
    const episodeOptions = sessionOptions(episodes, ({ video }) => video.id !== lastEpisode);
    const episode = episodeOptions[0];
    const show = episode.video.title.split(' — ', 1)[0];
    const matchingOpenings = openings.filter(({ video }) => video.title.split(' — ', 1)[0] === show);
    const parts = [
      ['retroSessionOpening', sessionOptions(matchingOpenings.length ? matchingOpenings : openings, ({ channel }) => channel === episode.channel)],
      ['retroSessionEpisode', episodeOptions],
      ['retroSessionBreak', sessionOptions(adverts, ({ video }) => /\bintervalo\b/i.test(video.title))],
    ].map(([label, entries]) => ({ label, entries, choice: 0 }));
    return { decade, parts, index: 0, ended: false, played: false };
  }
  return null;
}

function startRetroSession() {
  if (!state.catalog) return;
  state.session = buildRetroSession();
  setMode(retroSessionMode);
  if (state.power) void tune();
  else setPower(true);
}

function canStepSession(step) {
  return Boolean(state.power && state.session?.parts[state.session.index + step]);
}

function stepSession(step) {
  if (!canStepSession(step)) return;
  state.session.index += step;
  state.session.ended = false;
  void tune();
}

function finishSessionPart(reason, skipYouTube) {
  const session = state.session;
  const part = currentSessionPart();
  if (reason) {
    const alternative = part.entries.findIndex(({ video }, index) => index > part.choice
      && (!skipYouTube || video.source === 'archive'));
    if (alternative !== -1) {
      part.choice = alternative;
      void tune();
      return;
    }
  }
  if (canStepSession(1)) {
    stepSession(1);
    return;
  }
  session.ended = true;
  clearPlayer();
  showChannel();
  if (session.played) showScreen('recording-ready', 'retroSessionEnded', '', 'retroSessionEnded', 'session');
  else showScreen('no-signal', 'noSignal', 'retroSessionUnavailable', 'noSignal', 'session');
}

function renderModes() {
  for (const container of document.querySelectorAll('[data-modes]')) {
    const modes = container.id === 'remote-modes' ? [...state.catalog.modes, retroSessionMode] : availableModes();
    container.replaceChildren(...modes.map((mode) => {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = container.id;
      radio.value = mode.id;
      radio.checked = mode === state.mode;
      radio.className = 'sr-only';
      radio.addEventListener('change', () => selectMode(mode));
      const text = document.createElement('span');
      text.textContent = modeLabel(mode);
      label.append(radio, text);
      return label;
    }));
  }
}

function modeLabel(mode) {
  return (window.retroLocale.language === 'en' && mode.labelEn) || mode.label;
}

function setMode(mode) {
  state.mode = mode;
  for (const input of document.querySelectorAll('[data-modes] input')) {
    input.checked = input.value === mode.id;
  }
  $('#cinema-mode').textContent = modeLabel(mode);
  renderChannels();
  showChannel();
}

function selectMode(mode) {
  if (mode === retroSessionMode) {
    if (!isRetroSession()) startRetroSession();
    return;
  }
  if (mode !== state.mode) {
    setMode(mode);
    void tune();
  }
  if (isRecordings() && !selectedRecording()) openRecordings();
}

function openRecordings({ showFavorites = false } = {}) {
  if (recordingsDialog.hasAttribute('open')) return;
  saveRecordingProgress?.(true);
  setMenu(true);
  recordings.open(showFavorites);
}

function selectRecording(recording, powerOn = true) {
  state.recording = recording;
  setMode(recordingsMode);
  if (powerOn) $('#glass').scrollIntoView({ block: 'nearest' });
  if (powerOn && !state.power) setPower(true);
  else void tune();
}

function stepRecording(step) {
  if (!canStepRecording(step)) return;
  state.recording.index += step;
  void tune();
}

function recordingUrl() {
  const entry = isRecordings() && selectedRecording();
  if (!entry) return null;
  const address = new URL('./tv.html', location.href);
  const fields = new URLSearchParams(state.recording.filters);
  fields.set('modo-tv', '1');
  fields.set('modo', recordingsMode.id);
  fields.set('canal', entry.channel.id);
  fields.set('gravacao', entry.video.id);
  address.search = fields;
  return address;
}

function renderDecade() {
  for (const button of decadeButtons) {
    button.setAttribute('aria-pressed', Number(button.dataset.decade) === state.decade);
  }
}

function selectDecade(decade) {
  state.decade = state.decade === decade ? null : decade;
  savedDecade = state.decade;
  renderDecade();
  rememberPreferences();
  if (!state.catalog || isRecordings()) return;
  if (isRetroSession()) state.session = buildRetroSession();
  if (state.power) prepareStaticSound();
  renderChannels();
  void tune();
}

function renderChannels(time = lisbonTime()) {
  const mode = tuningMode();
  const hasChannels = !isRecordings() && !isRetroSession();
  const channels = hasChannels ? state.catalog.channels.filter((channel) => matchingVideos(channel, time, mode).length) : [];
  if (hasChannels && !channels.includes(state.channel)) state.channel = channels[0] ?? null;
  if (channels.length === state.channels.length && channels.every((channel, index) => channel === state.channels[index])) return;
  state.channels = channels;
  $('#channel-count').textContent = t('availableChannels', { count: number(state.channels.length) });
  for (const list of [$('#channels'), $('#remote-channels')]) {
    list.replaceChildren(...state.channels.map(makeChannelButton));
  }
  showChannel();
}

function makeChannelButton(channel) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'channel';
  button.dataset.channel = channel.id;
  const position = document.createElement('span');
  position.className = 'channel-number';
  position.textContent = number(channel.number);
  const name = document.createElement('span');
  name.textContent = channel.name;
  const dot = document.createElement('span');
  dot.className = 'channel-led';
  dot.setAttribute('aria-hidden', 'true');
  button.append(position, name, dot);
  button.addEventListener('click', () => selectChannel(channel));
  return button;
}

function selectChannel(channel) {
  if (channel === state.channel && state.power && $('#glass').dataset.state !== 'no-signal') {
    setMenu(false);
    return;
  }
  state.channel = channel;
  tune();
}

function tuneFavoriteChannel(channel) {
  const classic = state.catalog.modes.find(({ id }) => id === 'classico') ?? state.catalog.modes[0];
  if (state.decade && !matchingVideos(channel, lisbonTime(), { ...classic, decade: state.decade }).length) {
    state.decade = null;
    renderDecade();
  }
  state.channel = channel;
  setMode(classic);
  if (state.power) void tune();
  else setPower(true);
}

function updateChannelStars() {
  const channel = !isRecordings() && !isRetroSession() ? state.channel : null;
  for (const button of channelStars) {
    button.hidden = !channel;
    if (channel) favorites.setStar(button, channel.name, favorites.snapshot().channels.includes(channel.id));
  }
}

function showChannel() {
  renderTapeControls();
  updateChannelStars();
  for (const button of document.querySelectorAll('[data-channel]')) {
    button.setAttribute('aria-pressed', button.dataset.channel === state.channel?.id);
  }
  publishRemoteState();
}

function renderTapeControls() {
  const active = isRecordings();
  const session = isRetroSession();
  const position = active && selectedRecording() ? state.recording.index + 1 : 0;
  tv.classList.toggle('is-recordings', active);
  room.classList.toggle('is-recordings', active);
  room.classList.toggle('is-retro-session', session);
  renderRecordingRemote(readRecordingTransport());
  $('#tuner-label').textContent = active ? 'VHS' : 'CH';
  $('#tuner-number').textContent = active ? (position > 99 ? '▶' : position ? number(position) : '––')
    : currentStation() ? number(currentStation().number) : '––';
  $('.tuner').dataset.i18nTitle = active ? 'recordings' : session ? 'retroSession' : 'selectedChannel';
  $('.tuner').title = t($('.tuner').dataset.i18nTitle);
  $('#tape-transport').hidden = !active;
  $('#tape-position').textContent = position
    ? t('recordingPosition', { current: position, total: state.recording.items.length }) : 'VHS';
  autoplayRetry.dataset.i18n = active ? 'recordingPlay' : 'startBroadcast';
  autoplayRetry.textContent = t(autoplayRetry.dataset.i18n);
  for (const indicator of document.querySelectorAll('[data-channel-indicator]')) {
    indicator.dataset.i18n = active ? 'tapeMark' : session ? 'retroSession' : 'channelMark';
    indicator.textContent = t(indicator.dataset.i18n);
  }
  for (const navigation of document.querySelectorAll('[data-tv-navigation]')) {
    navigation.dataset.i18nLabel = active ? 'recordingNavigation' : session ? 'retroSessionNavigation' : 'channelNavigation';
    navigation.setAttribute('aria-label', t(navigation.dataset.i18nLabel));
  }
  for (const [command, label, direction] of [['channel-down', 'previous', -1], ['channel-up', 'next', 1]]) {
    for (const button of document.querySelectorAll(`[data-command="${command}"]`)) {
      button.dataset.i18nLabel = active ? (direction === -1 ? 'recordingPrevious' : 'recordingNext')
        : session ? (direction === -1 ? 'retroSessionPrevious' : 'retroSessionNext') : `${label}Channel`;
      button.setAttribute('aria-label', t(button.dataset.i18nLabel));
      button.disabled = active ? !canStepRecording(direction) : session && !canStepSession(direction);
    }
  }
}

const menuTitles = {
  home: 'menu', channels: 'channels', modes: 'modes', settings: 'settings', about: 'about',
};

function setView(withRemote, updateAddress = false) {
  const focusInRemote = remotePanel.contains(document.activeElement);
  room.classList.toggle('with-remote', withRemote);
  remotePanel.hidden = !withRemote;
  $('#view-switch').setAttribute('aria-pressed', withRemote);
  if (!withRemote && focusInRemote) menuButton.focus({ preventScroll: true });
  if (!updateAddress) return;
  const nextUrl = new URL(location.href);
  if (withRemote) nextUrl.searchParams.set('vista', 'comando');
  else nextUrl.searchParams.delete('vista');
  history.replaceState(history.state, '', nextUrl);
}

function alignRoomBackdrop() {
  if (tv.classList.contains('is-expanded')) return;
  const { width, height, top } = room.getBoundingClientRect();
  const cabinetBase = tv.getBoundingClientRect().bottom - top + 7;
  // The contact point is at y=830 in the 1536 × 1024 room photograph.
  const tabletop = 830 / 1024;
  const photoHeight = Math.max(width * 1024 / 1536, cabinetBase / tabletop, (height - cabinetBase) / (1 - tabletop));
  room.style.setProperty('--room-photo-size', `auto ${photoHeight}px`);
  room.style.setProperty('--room-photo-top', `${cabinetBase - photoHeight * tabletop}px`);
}

function showMenuPage(page) {
  menuPage = page;
  $('#menu-title').textContent = t(menuTitles[page]);
  for (const panel of menu.querySelectorAll('[data-menu-page]')) {
    panel.hidden = panel.dataset.menuPage !== page;
  }
  const back = $('#menu-back');
  back.hidden = page === 'home';
  menu.scrollTop = 0;
  (back.hidden ? $('[data-menu-close]') : back).focus({ preventScroll: true });
}

function syncScreen() {
  const { type } = screenText;
  const showPlayer = (type === 'player' || type === 'loading') && !state.menuOpen;
  menu.hidden = !state.menuOpen;
  slot.hidden = !showPlayer;
  $('#screen-art').hidden = state.menuOpen || type === 'player';
  autoplayRetry.hidden = !showPlayer || !state.needsPlayback;
  $('#reload-picture').hidden = !showPlayer || type !== 'player' || state.needsPlayback || state.recordingPaused;
  renderRecordingRemote(readRecordingTransport());
  publishRemoteState();
}

function setBuffering(buffering) {
  state.buffering = buffering;
  $('#playback-buffer').hidden = !buffering;
}

function setMenu(open, resume = true) {
  if (state.menuOpen === open) return;
  state.menuOpen = open;
  if (open) {
    state.resumeAfterMenu = state.playerReady && !state.needsPlayback && !state.recordingPaused;
    if (state.resumeAfterMenu) {
      stopWatchingPicture?.();
      state.player.pauseVideo();
    }
  }
  menuButton.setAttribute('aria-expanded', open);
  remoteMenuButton.setAttribute('aria-expanded', open);
  syncScreen();
  if (open) {
    showMenuPage('home');
  } else {
    if (document.activeElement && menu.contains(document.activeElement)) {
      (tv.classList.contains('is-expanded') ? $('.cinema-close') : menuButton).focus({ preventScroll: true });
    }
    const shouldPlay = resume && state.resumeAfterMenu;
    state.resumeAfterMenu = false;
    if (shouldPlay) startPlayback?.();
  }
}

function renderNoise(type) {
  clearInterval(noiseTimer);
  if (!state.retro || !['tuning', 'loading', 'no-signal'].includes(type)) return;
  if (type !== 'no-signal' && state.pictureOnly && tv.classList.contains('is-expanded')) return;
  const canvas = $('#static-noise');
  const context = canvas.getContext('2d');
  if (!context) return;
  const frame = context.createImageData(canvas.width, canvas.height);
  const paint = () => {
    for (let i = 0; i < frame.data.length; i += 4) {
      const shade = Math.random() * 255;
      frame.data[i] = shade;
      frame.data[i + 1] = shade;
      frame.data[i + 2] = shade;
      frame.data[i + 3] = 255;
    }
    context.putImageData(frame, 0, 0);
  };
  paint();
  const animate = type === 'tuning' || (type === 'loading' && !state.needsPlayback);
  if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    noiseTimer = setInterval(paint, 105);
  }
}

function setScreenType(type) {
  screenText.type = type;
  $('#glass').dataset.state = type;
  syncScreen();
  renderNoise(type);
}

function showScreen(type, title, copy, status, action = '', withChannel = false) {
  screenText = { title, copy, status, action, withChannel };
  setScreenType(type);
  renderScreenText();
}

function renderScreenText() {
  const { type, title, copy, status, action, withChannel, video } = screenText;
  const station = currentStation();
  const session = isRetroSession() ? state.session : null;
  $('#screen-kicker').textContent = type === 'off' ? t('tvEra') : (isRetroSession() ? t('retroSession') : station?.name ?? 'TUGA RETRO TV');
  $('#screen-title').textContent = t(title);
  $('#screen-copy').textContent = t(copy);
  screenAction.hidden = !action;
  if (action) {
    const labels = { power: 'powerOn', recordings: 'recordingChoose', session: 'retroSessionNew', retry: 'retry' };
    const label = t(labels[action]);
    $('#screen-action-icon').hidden = action !== 'power';
    $('#screen-action-label').textContent = label;
    screenAction.setAttribute('aria-label', label);
    screenAction.dataset.action = action;
  }
  const unavailable = type === 'no-signal' && isRecordings() ? selectedRecording()?.video : null;
  recordingSource.hidden = !unavailable;
  if (unavailable) {
    const archive = unavailable.source === 'archive';
    recordingSource.href = archive && archiveId(unavailable.archiveItem, unavailable.archiveFile) === unavailable.id
      ? archiveMediaUrl(unavailable.archiveItem, unavailable.archiveFile) : videoWatchUrl(unavailable);
    recordingSource.textContent = t(archive ? 'recordingOpenArchive' : 'recordingOpenYouTube');
  } else {
    recordingSource.removeAttribute('href');
  }
  const statusText = video ? [`${video.title} (${video.year})`, state.recordingPaused && t('recordingPaused')].filter(Boolean).join(' · ')
    : unavailable ? `${unavailable.title} · ${t(status)}` : t(status);
  const context = session && !session.ended && withChannel
    ? [t(session.decade === 1990 ? 'decade90' : 'decade2000'), t(currentSessionPart().label),
      t('recordingPosition', { current: session.index + 1, total: session.parts.length })]
    : [withChannel && station?.name];
  $('#screen-status').textContent = [...context, statusText].filter(Boolean).join(' · ');
  updateLiveLineup();
  publishRemoteState();
}

function showNoSignal(copy, retry = true) {
  showScreen('no-signal', 'noSignal', copy, 'noSignal', retry ? 'retry' : '', true);
}

function renderPowerControls() {
  for (const button of document.querySelectorAll('[data-command="power"]')) {
    button.setAttribute('aria-pressed', state.power);
    button.setAttribute('aria-label', t(state.power ? 'powerOff' : 'powerOn'));
  }
  $('.remote-power [data-power-label]').textContent = t(state.power ? 'powerOffShort' : 'powerOnShort');
  renderTapeControls();
  publishRemoteState();
}

function setPower(power) {
  clearTimeout(powerTimer);
  state.generation++;
  setMenu(false, false);
  clearPlayer();
  state.power = power;
  tv.classList.toggle('is-on', power);
  renderPowerControls();
  if (power) prepareStaticSound();
  else {
    stopStaticSound();
    setSleep(0);
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    powerTimer = 0;
    tune();
    return;
  }
  showScreen(power ? 'power-on' : 'power-off', '', '', power ? 'switchingOn' : 'switchingOff');
  powerTimer = setTimeout(() => {
    powerTimer = 0;
    tune();
  }, 255);
}

function stepThrough(items, current, step) {
  const index = items.indexOf(current);
  if (index === -1) return items[step > 0 ? 0 : items.length - 1];
  return items[(index + step + items.length) % items.length];
}

function changeChannel(step) {
  if (!state.power || !state.mode || powerTimer) return;
  if (isRecordings()) {
    stepRecording(step);
    return;
  }
  if (isRetroSession()) {
    stepSession(step);
    return;
  }
  const time = lisbonTime();
  const previousChannel = state.channel;
  renderChannels(time);
  const channel = stepThrough(state.channels, previousChannel, step) ?? null;
  if (channel !== previousChannel) {
    state.channel = channel;
    void tune();
  } else if (channel) {
    const current = state.queuedVideo ?? state.video;
    const video = stepThrough(matchingVideos(channel, time), current, step);
    if (video && video !== current) void tune(video);
  }
}

function tuneNextChannel(time) {
  const previousChannel = state.channel;
  renderChannels(time);
  const channel = stepThrough(state.channels, previousChannel, 1);
  if (!channel || channel === previousChannel) return false;
  state.channel = channel;
  void tune();
  return true;
}

function syncPlayerSound() {
  if (!state.playerReady) return;
  const { player, muted, volume } = state;
  if (screenText.type === 'loading' || muted || volume === 0) {
    player.mute();
    player.setVolume(0);
  } else {
    // Repor o som pode restaurar o volume anterior guardado pelo leitor.
    player.unMute();
    player.setVolume(volume);
  }
}

function updateSound(showVolume = false) {
  syncPlayerSound();
  if (state.muted || !state.volume) stopStaticSound();
  renderSoundControls();
  if (!showVolume) return;
  volumeDisplay.hidden = false;
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => { volumeDisplay.hidden = true; }, 1450);
}

function renderSoundControls() {
  const volume = state.muted ? 0 : state.volume;
  for (const button of document.querySelectorAll('[data-command="mute"]')) {
    button.setAttribute('aria-pressed', state.muted);
    button.textContent = t(state.muted ? 'unmute' : 'mute');
  }
  $('#remote-volume').textContent = state.muted ? t('muted') : `VOL ${number(volume)}`;
  $('#volume-osd-label').textContent = state.muted ? t('muted') : t('volumeMeter', { level: number(volume) });
  volumeDisplay.style.setProperty('--volume', `${volume}%`);
  publishRemoteState();
}

function changeVolume(step) {
  state.volume = Math.min(100, Math.max(0, state.volume + step));
  if (step > 0) state.muted = false;
  updateSound(true);
  rememberPreferences();
}

function updateOptions() {
  tv.classList.toggle('retro-off', !state.retro);
  tv.classList.toggle('is-picture-only', state.pictureOnly);
  $('#retro').setAttribute('aria-pressed', state.retro);
  $('#fullscreen-picture-only').setAttribute('aria-pressed', state.pictureOnly);
  $('#clock-toggle').setAttribute('aria-pressed', state.clock);
  $('#clock').hidden = !state.clock;
  renderNoise($('#glass').dataset.state);
}

function setSleep(minutes) {
  state.sleepUntil = minutes ? Date.now() + minutes * 60_000 : 0;
  $('#sleep').value = String(minutes);
  tick();
}

function tick() {
  saveRecordingProgress?.();
  const time = lisbonTime();
  $('#clock').textContent = time.display;
  $('#clock').dateTime = time.display;
  const countdown = $('#sleep-countdown');
  countdown.hidden = !state.sleepUntil;
  if (state.sleepUntil) {
    const seconds = Math.ceil((state.sleepUntil - Date.now()) / 1_000);
    if (seconds <= 0) {
      if (state.power) setPower(false);
      else setSleep(0);
      return;
    }
    countdown.textContent = t('sleepCountdown', { time: `${number(Math.floor(seconds / 60))}:${number(seconds % 60)}` });
  }
  updateLiveLineup(time);
  if (state.mode?.schedule && !state.menuOpen && !powerTimer) {
    const mode = tuningMode();
    const broadcasts = state.catalog.channels.map((channel) => activeBroadcast(channel, time, mode));
    const minute = `${time.date}T${time.display}:${broadcasts.map((broadcast) => broadcast?.start).join(',')}`;
    if (minute === state.scheduleMinute) return;
    state.scheduleMinute = minute;
    const previousChannel = state.channel;
    renderChannels(time);
    const marathon = activeMarathon(state.channel, time, mode);
    const broadcast = broadcasts[state.catalog.channels.indexOf(state.channel)];
    const signature = scheduleSignature(matchingVideos(state.channel, time, mode, marathon), marathon, time, broadcast);
    if (state.power && (state.channel !== previousChannel || signature !== state.lastSchedule)) void tune();
  }
}

let audio;
let staticSource;

function stopStaticSound() {
  if (!staticSource) return;
  staticSource.stop();
  staticSource = null;
}

function prepareStaticSound() {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ??= new Audio();
    void audio.resume().catch(() => {});
  } catch {
    // A mudança de canal continua com estática visual.
  }
}

function playStatic() {
  if (audio?.state !== 'running' || state.muted || !state.volume) return;
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * .16), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = audio.createBufferSource();
  const gain = audio.createGain();
  const now = audio.currentTime;
  noise.buffer = buffer;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(state.volume * .00055, now + .02);
  gain.gain.linearRampToValueAtTime(0, now + .16);
  noise.connect(gain).connect(audio.destination);
  stopStaticSound();
  staticSource = noise;
  noise.onended = () => {
    if (staticSource === noise) staticSource = null;
  };
  noise.start(now);
}

let youtubeApi;

function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const finish = (loaded) => {
      clearTimeout(timeout);
      script.onerror = null;
      window.onYouTubeIframeAPIReady = undefined;
      if (loaded) resolve(window.YT);
      else {
        script.remove();
        reject(new Error('API do YouTube indisponível.'));
      }
    };
    const timeout = setTimeout(() => finish(false), 12_000);
    window.onYouTubeIframeAPIReady = () => finish(Boolean(window.YT?.Player));
    script.onerror = () => finish(false);
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.append(script);
  }).catch((error) => {
    youtubeApi = null;
    throw error;
  });
  return youtubeApi;
}

function clearPlayer() {
  saveRecordingProgress?.(true);
  saveRecordingProgress = undefined;
  clearTimeout(state.timer);
  reloadPicture = startPlayback = watchAfterSeek = stopWatchingPicture = undefined;
  setBuffering(false);
  const player = state.player;
  state.player = null;
  state.liveNext = null;
  state.liveBroadcastEnd = undefined;
  state.playerReady = false;
  state.playing = false;
  state.needsPlayback = false;
  state.recordingPaused = false;
  recordingSeek = undefined;
  try {
    player?.destroy();
  } catch {
    // O iframe pode já ter sido removido pelo leitor externo.
  }
  slot.replaceChildren();
}

async function tune(preferredVideo = null) {
  showChannel();
  if (powerTimer) return;
  const generation = ++state.generation;
  const previous = state.video?.id;
  if (!recordingsDialog.hasAttribute('open')) setMenu(false, false);
  clearPlayer();
  state.video = null;
  state.queuedVideo = null;
  updateFeedbackLinks();
  if (!state.power) {
    showScreen('off', 'standby', '', 'standby', 'power');
    return;
  }
  if (!state.mode) {
    showNoSignal('noProgramme');
    return;
  }
  if (isRecordings()) {
    const entry = selectedRecording();
    if (entry) {
      const startAt = state.recording.resumeAt;
      state.recording.resumeAt = 0;
      void playQueue(generation, [entry.video], { startAt });
    } else {
      showScreen('recording-ready', 'recordings', 'recordingStandby', 'recordings', 'recordings');
    }
    return;
  }
  if (isRetroSession()) {
    if (!state.session || state.session.ended) state.session = buildRetroSession();
    const part = currentSessionPart();
    showChannel();
    if (part) void playQueue(generation, [part.entries[part.choice].video], { startAt: 0 });
    else showNoSignal('retroSessionEmpty', false);
    return;
  }
  const time = lisbonTime();
  const mode = tuningMode();
  const marathon = activeMarathon(state.channel, time, mode);
  const broadcast = activeBroadcast(state.channel, time, mode);
  const candidates = matchingVideos(state.channel, time, mode, marathon);
  state.lastSchedule = scheduleSignature(candidates, marathon, time, broadcast);
  if (!candidates.length) {
    showNoSignal(state.decade ? 'noDecadeVideos' : mode.schedule ? 'noSchedule' : 'noModeVideos', false);
    return;
  }
  const selected = candidates.includes(preferredVideo) ? preferredVideo : null;
  let queue;
  let offset;
  if (broadcast) {
    queue = candidates;
    offset = Math.floor((time.timestamp - broadcast.start) / 1_000);
  } else if (marathon) {
    ({ queue, offset } = marathonLineup(candidates, marathon, time, selected));
  } else {
    queue = shuffled(selected ? candidates.filter((video) => video !== selected) : candidates);
    offset = selected ? 0 : null;
    if (selected) queue.unshift(selected);
    else if (queue.length > 1 && queue[0].id === previous) queue.push(queue.shift());
  }
  state.queuedVideo = queue[0];
  state.liveNext = mode.schedule ? queue[1] : null;
  state.liveBroadcastEnd = broadcast?.end;
  showScreen('tuning', 'tuning', '', 'tuning', '', true);
  playStatic();
  if (queue[0].source !== 'archive') void loadYouTube().catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 350));
  if (generation === state.generation) {
    if (broadcast && Date.now() >= broadcast.end) void tune();
    else void playQueue(generation, queue, { startAt: offset, broadcastStart: broadcast?.start, broadcastEnd: broadcast?.end });
  }
}

async function playQueue(generation, queue, {
  startAt = null, played = false, broadcastStart, broadcastEnd, retried = false, failures = 0,
} = {}) {
  if (generation !== state.generation) return;
  clearPlayer();
  const [video, ...remaining] = queue;
  state.video = video;
  state.queuedVideo = null;
  state.liveNext = state.mode?.schedule ? remaining[0] : null;
  state.liveBroadcastEnd = broadcastEnd;
  updateFeedbackLinks();
  const duration = Number.isInteger(video.durationSeconds) && video.durationSeconds > 0
    ? video.durationSeconds : null;
  const randomPosition = (seconds) => Math.floor(seconds * (.12 + Math.random() * .66));
  showScreen('loading', '', '', 'loading', '', true);
  const bounds = $('#glass').getBoundingClientRect();
  const visibleWidth = Math.max(0, Math.min(bounds.right, window.innerWidth) - Math.max(bounds.left, 0));
  const visibleHeight = Math.max(0, Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0));
  const autoplay = isRecordings() || isRetroSession() || visibleWidth * visibleHeight > bounds.width * bounds.height / 2;
  const start = startAt ?? (duration === null ? null : duration > 4 ? randomPosition(duration) : 0);
  const livePosition = () => broadcastStart === undefined ? start : Math.max(0, Math.floor((Date.now() - broadcastStart) / 1_000));
  const recording = isRecordings() ? selectedRecording() : null;
  const session = isRetroSession() ? state.session : null;
  let player = null;
  let showedPicture = false;
  let deadline = 0;
  if (recording) {
    let savedAt = startAt ?? 0;
    saveRecordingProgress = (flush = false) => {
      if (!showedPicture || state.buffering || (!flush && !state.playing)) return;
      const seconds = Math.floor(player.getCurrentTime());
      const length = player.getDuration();
      const ending = Number.isFinite(length) && length > 0 && seconds >= length - 1;
      if (!Number.isSafeInteger(seconds) || seconds < 5 || ending || seconds === savedAt
        || (!flush && Math.abs(seconds - savedAt) < 5)) return;
      savedAt = seconds;
      writeProgress(recording, seconds);
    };
  }
  const current = () => generation === state.generation && state.player === player;
  reloadPicture = () => {
    if (!current() || state.menuOpen || screenText.type !== 'player' || state.recordingPaused) return;
    const position = player.getCurrentTime();
    void playQueue(generation, queue, {
      startAt: Number.isFinite(position) ? Math.floor(position) : start, played: true, broadcastEnd,
    });
  };
  const next = (reason, { retryable = true, skipYouTube = false } = {}) => {
    if (!current()) return;
    if (session) {
      finishSessionPart(reason, skipYouTube);
      return;
    }
    const failure = Boolean(reason);
    if (recording) {
      if (!failure) {
        saveRecordingProgress = undefined;
        setWatched(recording, true);
      }
      if (failure && retryable && !retried) {
        const time = player?.getCurrentTime();
        const lastPosition = Number.isFinite(time) ? Math.floor(time) : startAt;
        const resumeAt = recordingSeek?.position ?? (showedPicture ? lastPosition : Math.max(startAt ?? 0, lastPosition ?? 0));
        clearPlayer();
        showScreen('loading', '', '', 'recordingRetry', '', true);
        state.timer = setTimeout(() => {
          if (generation === state.generation) void playQueue(generation, queue, { startAt: resumeAt, retried: true });
        }, 700);
        return;
      }
      if (!failure && state.recording.series && canStepRecording(1)) {
        stepRecording(1);
        return;
      }
      clearPlayer();
      if (failure) showNoSignal(reason === 'youtubeReferrer' ? reason : 'recordingUnavailable');
      else showScreen('recording-ready', 'recordingEnded', '', 'recordingEnded', 'recordings');
      return;
    }
    const hasFinished = played || showedPicture || !failure;
    const failedCount = failure ? (showedPicture ? 1 : failures + 1) : 0;
    if (failedCount >= maxFailedVideos) {
      clearPlayer();
      showNoSignal(reason);
      return;
    }
    let upcoming = remaining;
    if (failure) {
      upcoming = remaining.filter((item) => item.id !== video.id && (!skipYouTube || item.source === 'archive'));
      if (!state.lastSchedule.startsWith('marathon:')) {
        const alternative = upcoming.findIndex((item) => (item.source === 'archive') !== (video.source === 'archive'));
        if (alternative > 0) upcoming.unshift(...upcoming.splice(alternative, 1));
      }
    }
    if (!upcoming.length && hasFinished) {
      const time = lisbonTime();
      if (state.lastSchedule.startsWith('broadcast:')) {
        const broadcast = activeBroadcast(state.channel, time, tuningMode());
        if (broadcast && `broadcast:${broadcast.start}` === state.lastSchedule) {
          clearPlayer();
          showNoSignal('programmeEnded');
        } else {
          void tune();
        }
        return;
      }
      if (activeMarathon(state.channel, time)) {
        if (failure) {
          clearPlayer();
          showNoSignal(reason);
        } else void tune();
        return;
      }
      if (tuneNextChannel(time)) return;
    }
    clearPlayer();
    if (!upcoming.length) {
      showNoSignal(failure ? reason : 'programmeEnded');
      return;
    }
    state.queuedVideo = upcoming[0];
    state.liveNext = state.mode?.schedule ? upcoming[1] : null;
    showScreen('tuning', 'tuning', '', 'nextVideo', '', true);
    state.timer = setTimeout(() => {
      if (generation === state.generation) {
        const nextStart = failure && startAt === null ? null : 0;
        void playQueue(generation, upcoming, { startAt: nextStart, played: hasFinished, failures: failedCount });
      }
    }, 350);
  };
  const stopWaiting = () => {
    clearTimeout(state.timer);
    deadline = 0;
    setBuffering(false);
  };
  stopWatchingPicture = stopWaiting;
  const showPlaybackButton = () => {
    if (!current() || state.recordingPaused) return;
    stopWaiting();
    state.playing = false;
    state.needsPlayback = true;
    state.resumeAfterMenu = false;
    if (showedPicture) syncScreen();
    else showScreen('loading', '', '', '', '', true);
  };
  const revealVideo = () => {
    stopWaiting();
    showedPicture = true;
    recordingSeek = undefined;
    if (session) session.played = true;
    state.playing = true;
    state.needsPlayback = false;
    screenText.video = video;
    setScreenType('player');
    syncPlayerSound();
    renderScreenText();
  };
  const waitForPicture = (isPlaying, reason = 'noChannelVideos', timeout = pictureTimeout) => {
    if (deadline || state.needsPlayback || state.recordingPaused || (state.menuOpen && state.playerReady)) return;
    if (showedPicture) {
      setBuffering(true);
    } else {
      state.playing = false;
      syncPlayerSound();
    }
    deadline = performance.now() + timeout;
    let previousTime;
    const check = () => {
      if (!current()) return;
      const time = state.playerReady ? player.getCurrentTime() : undefined;
      const now = performance.now();
      // Some players briefly report the old position while processing a seek.
      const seek = recordingSeek;
      const oldPosition = seek && now < seek.until && Math.abs(time - seek.from) < 1.5 && Math.abs(time - seek.position) > 1;
      if (!state.menuOpen && isPlaying() && Number.isFinite(time) && !oldPosition) {
        if (time > previousTime + .04) {
          revealVideo();
          return;
        }
        if (!Number.isFinite(previousTime) || time < previousTime) previousTime = time;
      } else {
        previousTime = undefined;
      }
      if (now >= deadline) {
        next(reason);
        return;
      }
      state.timer = setTimeout(check, 120);
    };
    state.timer = setTimeout(check, 120);
  };
  const requestPlayback = (play, watch) => {
    if (!current() || !state.playerReady || state.menuOpen) return;
    state.needsPlayback = false;
    state.recordingPaused = false;
    stopWaiting();
    if (showedPicture) syncScreen();
    else showScreen('loading', '', '', 'loading', '', true);
    watch();
    play();
  };
  if (video.source === 'archive') {
    player = mountArchive(video, {
      livePosition, randomPosition, autoplay, current, next, stopWaiting, waitForPicture, requestPlayback, showPlaybackButton,
    });
    state.player = player;
    return;
  }
  let api;
  try {
    api = await loadYouTube();
  } catch {
    next('youtubeUnavailable', { skipYouTube: true });
    return;
  }
  if (generation !== state.generation || state.video !== video) return;
  const iframe = document.createElement('iframe');
  const pictureWidth = video.youtubePictureWidth;
  if (Number.isFinite(pictureWidth) && pictureWidth > 0 && pictureWidth < 1) {
    iframe.classList.add('has-pillarbox');
    iframe.style.setProperty('--picture-width', pictureWidth);
  }
  const embedUrl = new URL(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.id)}`);
  embedUrl.search = new URLSearchParams({
    enablejsapi: 1, origin: location.origin, hl: 'pt-PT', playsinline: 1,
    autoplay: Number(autoplay), controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3,
    mute: 1,
  });
  const position = livePosition();
  if (position > 0) embedUrl.searchParams.set('start', position);
  iframe.title = `${video.title} — YouTube`;
  iframe.tabIndex = -1;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
  iframe.src = embedUrl.href;
  slot.append(iframe);
  let seekPending = startAt === null && duration === null;
  let captionsConfigured = false;
  const setCaptionsDefault = (target) => {
    // The player can select a track from the viewer's preferences after it becomes ready.
    if (captionsConfigured || !target.getOptions?.('captions')?.includes('track')) return;
    captionsConfigured = true;
    target.setOption('captions', 'track', {});
  };
  const watch = () => waitForPicture(() => state.playerReady && player.getPlayerState() === api.PlayerState.PLAYING);
  watchAfterSeek = () => { stopWaiting(); watch(); };
  const onPlaying = (target) => {
    if (state.menuOpen || state.recordingPaused) {
      if (state.menuOpen && !state.needsPlayback && !state.recordingPaused) state.resumeAfterMenu = true;
      stopWaiting();
      target.pauseVideo();
      return;
    }
    setCaptionsDefault(target);
    // Only videos without a catalogue duration need to seek after playback starts.
    if (seekPending) {
      const loadedDuration = target.getDuration();
      if (loadedDuration > 0) {
        seekPending = false;
        if (loadedDuration > 4) target.seekTo(randomPosition(loadedDuration), true);
      }
    }
    if (!state.playing) watch();
  };
  try {
    player = new api.Player(iframe, {
      events: {
        onReady: ({ target }) => {
          if (!current()) return;
          state.playerReady = true;
          syncPlayerSound();
          setCaptionsDefault(target);
          const playerState = target.getPlayerState();
          if (state.needsPlayback || !autoplay) {
            showPlaybackButton();
          } else if (state.menuOpen) {
            stopWaiting();
            state.resumeAfterMenu = true;
            target.pauseVideo();
          } else if (playerState === api.PlayerState.PLAYING) {
            onPlaying(target);
          } else if (playerState !== api.PlayerState.BUFFERING) {
            target.playVideo();
          }
        },
        onApiChange: ({ target }) => {
          if (current()) setCaptionsDefault(target);
        },
        onStateChange: ({ data, target }) => {
          if (!current()) return;
          if (data === api.PlayerState.ENDED) next();
          else if (data === api.PlayerState.PLAYING) onPlaying(target);
          else if (data === api.PlayerState.BUFFERING) watch();
          else if (data === api.PlayerState.PAUSED && state.playing && !state.menuOpen && !recordingSeek
            && target.getPlayerState() === api.PlayerState.PAUSED) showPlaybackButton();
        },
        onAutoplayBlocked: () => {
          if (!state.playing || state.buffering) showPlaybackButton();
        },
        onError: ({ data }) => {
          next(data === 153 ? 'youtubeReferrer' : 'noChannelVideos', { retryable: data === 5, skipYouTube: data === 153 });
        },
      },
    });
  } catch {
    next('youtubeUnavailable', { skipYouTube: true });
    return;
  }
  state.player = player;
  startPlayback = () => requestPlayback(() => player.playVideo(), watch);
  watch();
}

function mountArchive(video, {
  livePosition, randomPosition, autoplay, current, next, stopWaiting, waitForPicture, requestPlayback, showPlaybackButton,
}) {
  const media = document.createElement('video');
  media.playsInline = true;
  media.muted = true;
  media.preload = 'auto';
  media.setAttribute('aria-label', video.title);
  const failed = () => next('archiveUnavailable');
  const watch = () => waitForPicture(
    () => !media.paused && !media.seeking && media.readyState >= 2,
    'archiveUnavailable', archivePictureTimeout,
  );
  watchAfterSeek = () => { stopWaiting(); watch(); };
  const playVideo = () => {
    media.play()?.catch((error) => {
      if (!current() || state.menuOpen || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') showPlaybackButton();
      else failed();
    });
  };
  startPlayback = () => requestPlayback(playVideo, watch);
  media.addEventListener('loadedmetadata', () => {
    if (!current()) return;
    state.playerReady = true;
    if (Number.isFinite(media.duration) && media.duration > 0) {
      const position = livePosition() ?? (media.duration > 4 ? randomPosition(media.duration) : 0);
      if (position > 0) media.currentTime = Math.min(position, Math.max(0, media.duration - .25));
    }
    if (!autoplay) showPlaybackButton();
    else if (state.menuOpen) {
      stopWaiting();
      state.resumeAfterMenu = true;
    } else playVideo();
  }, { once: true });
  media.addEventListener('playing', () => {
    if (!current()) return;
    if (state.menuOpen || state.recordingPaused) {
      if (state.menuOpen && !state.needsPlayback && !state.recordingPaused) state.resumeAfterMenu = true;
      stopWaiting();
      media.pause();
    } else if (!state.playing) watch();
  });
  media.addEventListener('pause', () => {
    if (current() && media.paused && state.playing && !media.ended && !state.menuOpen && !recordingSeek) showPlaybackButton();
  });
  media.addEventListener('waiting', () => {
    if (current() && !media.paused) watch();
  });
  media.addEventListener('ended', () => next());
  media.addEventListener('error', failed);
  slot.append(media);
  if (archiveId(video.archiveItem, video.archiveFile) === video.id) {
    media.src = archiveMediaUrl(video.archiveItem, video.archiveFile);
    watch();
  } else {
    state.timer = setTimeout(failed, 0);
  }
  return {
    pauseVideo: () => media.pause(),
    getCurrentTime: () => media.currentTime,
    getDuration: () => media.duration,
    seekTo: (position) => { media.currentTime = position; },
    mute: () => { media.muted = true; },
    unMute: () => { media.muted = false; },
    setVolume: (volume) => { media.volume = volume / 100; },
    destroy: () => {
      media.pause();
      media.removeAttribute('src');
      media.load();
    },
  };
}

function updateFeedbackLinks() {
  const video = state.video;
  const watch = $('#watch-current');
  const watchKey = video?.source === 'archive' ? 'watchArchive' : 'watchCurrent';
  const watchUrl = video ? videoWatchUrl(video) : '';
  watch.dataset.i18n = watchKey;
  watch.textContent = t(watchKey);
  watch.hidden = !watchUrl;
  if (watchUrl) watch.href = watchUrl;
  else watch.removeAttribute('href');

  const repository = state.catalog?.repository;
  if (!repository) return;
  const details = video ? t('reportDetails', {
    title: video.title, url: watchUrl, channel: currentStation()?.name,
  }) : t('reportEmpty');
  for (const [id, title, body] of [
    ['suggest', t('suggestTitle'), t('suggestBody')],
    ['report', video ? t('reportTitle', { title: video.title }) : t('reportGeneric'), `${details}\n${t('reportQuestion')}`],
  ]) {
    const fields = new URLSearchParams({ title, body });
    $(`#${id}`).href = `${repository}/issues/new?${fields}`;
  }
}

function renderCredits() {
  const credits = new Map();
  for (const { videos } of state.catalog?.channels ?? []) {
    for (const video of videos) {
      const { name, url } = video.publisher ?? { name: video.title, url: videoWatchUrl(video) };
      credits.set(`${name}\n${url}`, { name, url });
    }
  }
  const sorted = [...credits.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-PT'));
  $('#credit-list').replaceChildren(...sorted.map(({ name, url }) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = name;
    item.append(link);
    return item;
  }));
}

const exitButton = $('.cinema-close');
let fullscreenOrigin;
let fullscreenExitTimer;
let fullscreenTransition = false;

function revealFullscreenExit() {
  if (!state.pictureOnly || !tv.classList.contains('is-expanded')) return;
  tv.classList.add('show-fullscreen-exit');
  clearTimeout(fullscreenExitTimer);
  fullscreenExitTimer = setTimeout(() => tv.classList.remove('show-fullscreen-exit'), 2500);
}

function syncFullscreen() {
  const active = document.fullscreenElement === tv || tv.classList.contains('is-fullscreen');
  const wasActive = tv.classList.contains('is-expanded');
  tv.classList.toggle('is-expanded', active);
  $('#fullscreen-label').textContent = t(active ? 'exitFullscreen' : 'fullscreen');
  document.body.classList.toggle('expanded', active);
  if (active !== wasActive) renderNoise(screenText.type);
  if (active && !wasActive) {
    revealFullscreenExit();
    exitButton.focus({ preventScroll: true });
  } else if (!active && wasActive) {
    clearTimeout(fullscreenExitTimer);
    tv.classList.remove('show-fullscreen-exit');
    const { focus, x, y } = fullscreenOrigin ?? {};
    fullscreenOrigin = undefined;
    (focus?.getClientRects().length ? focus : $('#expand-button')).focus({ preventScroll: true });
    if (x !== undefined) window.scrollTo({ left: x, top: y, behavior: 'instant' });
  }
  publishRemoteState();
}

async function toggleFullscreen({ native = true } = {}) {
  if (fullscreenTransition) return;
  if (!tv.classList.contains('is-expanded')) {
    fullscreenOrigin = { focus: document.activeElement, x: window.scrollX, y: window.scrollY };
  }
  setMenu(false);
  fullscreenTransition = true;
  try {
    if (document.fullscreenElement === tv) {
      await document.exitFullscreen();
    } else if (tv.classList.contains('is-fullscreen')) {
      tv.classList.remove('is-fullscreen');
    } else if (native && document.fullscreenEnabled && tv.requestFullscreen) {
      try {
        await tv.requestFullscreen();
      } catch {
        tv.classList.add('is-fullscreen');
      }
    } else {
      tv.classList.add('is-fullscreen');
    }
  } finally {
    fullscreenTransition = false;
    syncFullscreen();
  }
}

const commands = {
  power: () => setPower(!state.power),
  'channel-up': () => changeChannel(1),
  'channel-down': () => changeChannel(-1),
  'volume-up': () => changeVolume(5),
  'volume-down': () => changeVolume(-5),
  'reload-picture': () => reloadPicture?.(),
  'retro-session': startRetroSession,
  recordings: openRecordings,
  menu: () => {
    setMenu(!state.menuOpen);
    if (state.menuOpen) menu.scrollIntoView({ block: 'nearest' });
  },
  view: () => {
    setMenu(false);
    setView(remotePanel.hidden, true);
  },
  mute: () => {
    state.muted = !state.muted;
    updateSound(true);
    rememberPreferences();
  },
  fullscreen: toggleFullscreen,
  retro: () => {
    state.retro = !state.retro;
    updateOptions();
    rememberPreferences();
  },
};

const remoteCommands = new Set(['power', 'channel-up', 'channel-down', 'volume-up', 'volume-down', 'mute', 'reload-picture', 'retro-session']);
const recordingCommands = new Map([
  ['recording-toggle', toggleRecordingPlayback],
  ['recording-back', () => seekRecording(-recordingJump)],
  ['recording-forward', () => seekRecording(recordingJump)],
  ['recording-restart', () => seekRecording()],
  ['recording-previous', () => stepRecording(-1)],
  ['recording-next', () => stepRecording(1)],
]);
window.retroTV = {
  readState: readRemoteState,
  recordingUrl,
  subscribe(listener) {
    remoteListeners.add(listener);
    return () => remoteListeners.delete(listener);
  },
  command(action, value) {
    if (action === 'fullscreen') void toggleFullscreen({ native: false });
    else if (remoteCommands.has(action)) commands[action]();
    else if (isRecordings() && recordingCommands.has(action)) recordingCommands.get(action)();
    else if (action === 'channel' && typeof value === 'string') {
      const channel = state.channels.find(({ id }) => id === value);
      if (channel) selectChannel(channel);
    } else if (action === 'mode' && typeof value === 'string') {
      const mode = availableModes().find(({ id }) => id === value);
      if (mode) selectMode(mode);
    }
  },
};

for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', commands[button.dataset.command]);
}
for (const button of decadeButtons) {
  button.addEventListener('click', () => selectDecade(Number(button.dataset.decade)));
}
for (const button of channelStars) {
  button.addEventListener('click', () => {
    if (state.channel && !isRecordings() && !isRetroSession()) favorites.toggleChannel(state.channel.id);
  });
}
favorites.subscribe(updateChannelStars);
renderDecade();
recordingsDialog.addEventListener('close', () => {
  if (!recordingsDialog.hasAttribute('open')) setMenu(false);
});
screenAction.addEventListener('click', () => {
  $('.tv-power').focus({ preventScroll: true });
  if (screenAction.dataset.action === 'power') commands.power();
  else if (screenAction.dataset.action === 'recordings') openRecordings();
  else if (screenAction.dataset.action === 'session') startRetroSession();
  else if (state.catalog) tune();
  else void loadCatalog();
});
$('#retro').addEventListener('click', commands.retro);
$('#clock-toggle').addEventListener('click', () => {
  state.clock = !state.clock;
  updateOptions();
  rememberPreferences();
});
$('#sleep').addEventListener('change', (event) => setSleep(Number(event.target.value)));
$('#fullscreen').addEventListener('click', toggleFullscreen);
$('#fullscreen-picture-only').addEventListener('click', () => {
  state.pictureOnly = !state.pictureOnly;
  updateOptions();
  rememberPreferences();
  revealFullscreenExit();
});
$('#expand-button').addEventListener('click', toggleFullscreen);
exitButton.addEventListener('click', toggleFullscreen);
$('#glass').addEventListener('click', revealFullscreenExit);
tv.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'mouse') revealFullscreenExit();
});
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement === tv || tv.classList.contains('is-expanded')) syncFullscreen();
});
menuButton.addEventListener('click', () => setMenu(!state.menuOpen));
$('[data-menu-close]').addEventListener('click', () => setMenu(false));
$('#menu-back').addEventListener('click', () => showMenuPage('home'));
for (const button of menu.querySelectorAll('[data-menu-target]')) {
  button.addEventListener('click', () => showMenuPage(button.dataset.menuTarget));
}
autoplayRetry.addEventListener('click', () => {
  if (state.needsPlayback) startPlayback?.();
});
for (const trigger of document.querySelectorAll('[data-dialog]')) {
  trigger.addEventListener('click', () => {
    if (trigger.dataset.dialog === 'credits-dialog') renderCredits();
    window.retroTVDialog.open(document.getElementById(trigger.dataset.dialog));
  });
}
for (const button of document.querySelectorAll('[data-dialog-close]')) {
  button.addEventListener('click', () => window.retroTVDialog.close(button.closest('dialog')));
}

const shortcuts = {
  ' ': 'power', ArrowUp: 'channel-up', ArrowDown: 'channel-down', ArrowLeft: 'volume-down',
  ArrowRight: 'volume-up', m: 'mute', f: 'fullscreen', r: 'retro', i: 'view',
};
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  const dialog = $('dialog[open]');
  if (dialog) {
    if (event.key === 'Escape' && !dialog.showModal && dialog.querySelector('[data-dialog-close]')) {
      window.retroTVDialog.close(dialog);
    }
    return;
  }
  if (event.key === 'Escape' && state.menuOpen) {
    event.preventDefault();
    setMenu(false);
    return;
  }
  if (event.key === 'Escape' && tv.classList.contains('is-fullscreen')) {
    void toggleFullscreen();
    return;
  }
  if (event.target.closest('input, select, textarea, [contenteditable]') ||
      ([' ', 'Enter'].includes(event.key) && event.target.closest('button, a'))) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) setMenu(!state.menuOpen);
    return;
  }
  const command = shortcuts[event.key] ?? shortcuts[event.key.toLowerCase()];
  if (!command) return;
  event.preventDefault();
  if (event.repeat && !event.key.startsWith('Arrow')) return;
  commands[command]();
});

let swipe;
let lastTap;
let lastTouchFullscreen = -Infinity;
const isTvSurface = (target) => !target.closest('button, a, #tv-menu');
tv.addEventListener('dblclick', (event) => {
  if (isTvSurface(event.target) && performance.now() - lastTouchFullscreen > 500) {
    void toggleFullscreen();
  }
});
tv.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' || !event.isPrimary || !isTvSurface(event.target)) return;
  swipe = { x: event.clientX, y: event.clientY, pointer: event.pointerId };
  event.target.setPointerCapture(event.pointerId);
});
tv.addEventListener('pointercancel', () => { swipe = null; });
tv.addEventListener('pointerup', (event) => {
  if (!swipe || swipe.pointer !== event.pointerId) return;
  const x = event.clientX - swipe.x;
  const y = event.clientY - swipe.y;
  swipe = null;
  if (Math.abs(x) >= 42 && Math.abs(x) >= Math.abs(y) * 1.25) {
    lastTap = null;
    changeChannel(x < 0 ? 1 : -1);
  } else if (Math.hypot(x, y) < 12) {
    const now = performance.now();
    if (lastTap && now - lastTap.time <= 330 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 32) {
      lastTap = null;
      lastTouchFullscreen = now;
      void toggleFullscreen();
    } else {
      lastTap = { x: event.clientX, y: event.clientY, time: now };
    }
  }
});

let catalogRequest;
function loadCatalog() {
  if (catalogRequest) return catalogRequest;
  catalogRequest = (async () => {
    try {
      const catalog = await fetchCatalogue();
      state.catalog = catalog;
      recordings.setCatalogue(catalog);
      state.mode = availableModes().find(({ id }) => id === pageOptions.get('modo')) ?? catalog.modes[0];
      state.channel = catalog.channels.find(({ id }) => id === pageOptions.get('canal')) ?? null;
      $('#cinema-mode').textContent = modeLabel(state.mode);
      renderModes();
      renderChannels();
      showChannel();
      renderCredits();
      updateFeedbackLinks();
      $('#catalog-error').hidden = true;
      if (isRecordings()) {
        const recording = recordings.fromLink(pageOptions);
        if (recording) {
          selectRecording(recording, false);
          return;
        }
        else if (!$('#tv-pair-dialog').hasAttribute('open')) openRecordings({ showFavorites: pageOptions.get('estante') === '1' });
      }
      if (state.power) void tune();
    } catch {
      recordings.setCatalogue(null);
      state.catalog = null;
      state.mode = null;
      $('#catalog-error').textContent = t('catalogError');
      $('#catalog-error').hidden = false;
      if (state.power) showNoSignal('noCatalog');
    } finally {
      catalogRequest = null;
      publishRemoteState();
    }
  })();
  return catalogRequest;
}

function refreshLanguage() {
  $('#menu-title').textContent = t(menuTitles[menuPage]);
  $('#fullscreen-label').textContent = t(tv.classList.contains('is-expanded') ? 'exitFullscreen' : 'fullscreen');
  $('#catalog-error').textContent = t('catalogError');
  renderScreenText();
  renderLiveLineup(readLiveLineup());
  renderPowerControls();
  renderSoundControls();
  updateChannelStars();
  if (state.catalog) {
    $('#cinema-mode').textContent = modeLabel(state.mode);
    renderModes();
    $('#channel-count').textContent = t('availableChannels', { count: number(state.channels.length) });
  }
  updateFeedbackLinks();
  tick();
}

setView(pageOptions.get('vista') === 'comando');
if (window.ResizeObserver) {
  const roomObserver = new ResizeObserver(alignRoomBackdrop);
  for (const element of [room, $('.viewing-layout'), tv]) roomObserver.observe(element);
} else {
  window.addEventListener('resize', alignRoomBackdrop);
  alignRoomBackdrop();
}
updateOptions();
refreshLanguage();
window.retroLocale.subscribe(refreshLanguage);
setInterval(tick, 1_000);
window.addEventListener('pagehide', () => saveRecordingProgress?.(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveRecordingProgress?.(true);
});
void loadCatalog();
