'use strict';

const $ = (selector) => document.querySelector(selector);
const tv = $('#tv');
const slot = $('#player-slot');
const screenAction = $('#screen-action');
const number = (value) => String(value).padStart(2, '0');
const weekdays = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const lisbon = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const preferenceKey = 'tuga-retro-tv';

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(preferenceKey)) ?? {};
  } catch {
    return {};
  }
}

const preferences = readPreferences();
const state = {
  catalog: null, mode: null, channels: [], channel: null, power: false,
  volume: Number.isFinite(preferences.volume) ? Math.min(100, Math.max(0, preferences.volume)) : 65,
  muted: preferences.muted === true, retro: preferences.retro !== false, clock: preferences.clock !== false,
  sleepUntil: 0, generation: 0, video: null, player: null, timer: 0, lastSchedule: '',
};

function rememberPreferences() {
  const { volume, muted, retro, clock } = state;
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ volume, muted, retro, clock }));
  } catch {
    // Os comandos continuam disponíveis quando o navegador bloqueia o armazenamento local.
  }
}

function lisbonTime(date = new Date()) {
  const parts = Object.fromEntries(lisbon.formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    display: `${parts.hour}:${parts.minute}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    day: weekdays[dayNames.indexOf(parts.weekday)],
  };
}

function withinPeriod(minutes, [start, end]) {
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

function matchingVideos(channel, time = null) {
  if (!channel) return [];
  return channel.videos.filter((video) => {
    if (state.mode.categories?.length && !state.mode.categories.includes(video.category)) return false;
    if (!state.mode.schedule) return true;
    return video.schedule?.some(({ days, period }) => {
      const hours = state.catalog.periods[period];
      if (!hours) return false;
      if (!time) return days.length > 0;
      // Um período que atravessa a meia-noite pertence ao dia em que começa.
      const afterMidnight = hours[0] > hours[1] && time.minutes < hours[1];
      const day = afterMidnight ? weekdays[(weekdays.indexOf(time.day) + 6) % 7] : time.day;
      return days.includes(day) && withinPeriod(time.minutes, hours);
    });
  });
}

function shuffled(items) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function renderModes() {
  for (const mode of state.catalog.modes) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'mode';
    radio.value = mode.id;
    radio.checked = mode === state.mode;
    radio.className = 'sr-only';
    radio.addEventListener('change', () => {
      state.mode = mode;
      renderChannels();
      tune();
    });
    const text = document.createElement('span');
    text.textContent = mode.label;
    label.append(radio, text);
    $('#modes').append(label);
  }
}

function renderChannels() {
  state.channels = state.catalog.channels.filter((channel) => matchingVideos(channel).length);
  if (!state.channels.includes(state.channel)) state.channel = state.channels[0] ?? null;
  $('#channel-count').textContent = `${number(state.channels.length)} disponíveis`;
  $('#channels').replaceChildren(...state.channels.map((channel) => {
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
    button.addEventListener('click', () => {
      if (channel === state.channel && state.power && $('#glass').dataset.state !== 'no-signal') return;
      state.channel = channel;
      tune();
    });
    return button;
  }));
  showChannel();
}

function showChannel() {
  $('#tuner-number').textContent = state.channel ? number(state.channel.number) : '––';
  for (const button of document.querySelectorAll('[data-channel]')) {
    button.setAttribute('aria-pressed', button.dataset.channel === state.channel?.id);
  }
}

function showScreen(type, title, copy, status, action = '') {
  $('#glass').dataset.state = type;
  $('#screen-art').hidden = type === 'player';
  slot.hidden = type !== 'player';
  $('#screen-kicker').textContent = type === 'off' ? 'TUGA RETRO TV' : (state.channel?.name ?? 'TUGA RETRO TV');
  $('#screen-title').textContent = title;
  $('#screen-copy').textContent = copy;
  screenAction.hidden = !action;
  if (action) {
    screenAction.textContent = action === 'power' ? '⏻ Ligar televisão' : 'Tentar novamente';
    screenAction.setAttribute('aria-label', action === 'power' ? 'Ligar televisão' : 'Tentar novamente');
    screenAction.dataset.action = action;
  }
  $('#screen-status').textContent = status;
}

function showNoSignal(copy, retry = true) {
  const channel = state.channel?.name;
  showScreen('no-signal', 'Sem sinal', copy, channel ? `${channel} · Sem sinal` : 'Sem sinal', retry ? 'retry' : '');
}

function setPower(power) {
  state.power = power;
  tv.classList.toggle('is-on', power);
  for (const button of document.querySelectorAll('[data-command="power"]')) {
    button.setAttribute('aria-pressed', power);
    button.setAttribute('aria-label', power ? 'Desligar televisão' : 'Ligar televisão');
  }
  $('.power-label').textContent = power ? 'Desligar' : 'Ligar';
  if (!power) setSleep(0);
  else prepareStaticSound();
  tune();
}

function changeChannel(step) {
  if (!state.channels.length) return;
  const index = state.channels.indexOf(state.channel);
  const channel = state.channels[(index + step + state.channels.length) % state.channels.length];
  if (channel === state.channel) return;
  state.channel = channel;
  tune();
}

function updateSound() {
  const player = state.player;
  if (player?.setVolume) {
    player.setVolume(state.volume);
    if (state.muted) player.mute();
    else player.unMute();
  }
  $('#mute').setAttribute('aria-pressed', state.muted);
  $('#mute').textContent = state.muted ? 'Repor som' : 'Silenciar';
  $('#volume-value').textContent = state.muted ? 'SEM SOM' : `VOL ${state.volume}%`;
  $('#volume-mobile').textContent = state.muted ? ' 0' : ` ${state.volume}`;
}

function changeVolume(step) {
  state.volume = Math.min(100, Math.max(0, state.volume + step));
  if (step > 0) state.muted = false;
  updateSound();
  rememberPreferences();
}

function updateOptions() {
  tv.classList.toggle('retro-off', !state.retro);
  $('#retro').setAttribute('aria-pressed', state.retro);
  $('#clock-toggle').setAttribute('aria-pressed', state.clock);
  $('#clock').hidden = !state.clock;
}

function setSleep(minutes) {
  state.sleepUntil = minutes ? Date.now() + minutes * 60_000 : 0;
  $('#sleep').value = String(minutes);
  tick();
}

function tick() {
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
    countdown.textContent = `Sono ${number(Math.floor(seconds / 60))}:${number(seconds % 60)}`;
  }
  if (state.power && state.mode?.schedule) {
    const signature = matchingVideos(state.channel, time).map(({ id }) => id).join(',');
    if (signature !== state.lastSchedule) tune();
  }
}

let audio;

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
  clearTimeout(state.timer);
  state.player?.destroy();
  state.player = null;
  slot.replaceChildren();
}

async function tune() {
  const generation = ++state.generation;
  const previous = state.video?.id;
  clearPlayer();
  showChannel();
  state.video = null;
  updateFeedbackLinks();
  if (!state.power) {
    showScreen('off', 'Fora de emissão', 'Carrega em ligar para começar.', 'Em espera', 'power');
    return;
  }
  if (!state.mode) {
    showNoSignal('Não foi possível carregar a programação.');
    return;
  }
  const candidates = matchingVideos(state.channel, lisbonTime());
  state.lastSchedule = candidates.map(({ id }) => id).join(',');
  if (!candidates.length) {
    showNoSignal(state.mode.schedule ? 'Sem programação a esta hora.' : 'Este modo não tem vídeos disponíveis.', false);
    return;
  }
  let queue = shuffled(candidates);
  if (queue.length > 1 && queue[0].id === previous) queue.push(queue.shift());
  showScreen('tuning', 'A sintonizar…', state.channel.name, `${state.channel.name} · A sintonizar`);
  playStatic();
  try {
    const [api] = await Promise.all([loadYouTube(), new Promise((resolve) => setTimeout(resolve, 350))]);
    if (generation === state.generation) playQueue(api, generation, queue);
  } catch {
    if (generation === state.generation) showNoSignal('Não foi possível ligar ao leitor do YouTube.');
  }
}

function playQueue(api, generation, queue, index = 0, failed = new Set(), offset = true) {
  clearPlayer();
  const video = queue[index];
  state.video = video;
  updateFeedbackLinks();
  const host = document.createElement('div');
  slot.append(host);
  showScreen('player', '', '', `${state.channel.name} · A carregar`);

  let player;
  const current = () => generation === state.generation && state.player === player;
  const next = (failure = false) => {
    if (!current()) return;
    if (failure) failed.add(video.id);
    clearPlayer();
    const following = queue.slice(index + 1).findIndex((item) => !failed.has(item.id));
    const firstAvailable = queue.findIndex((item) => !failed.has(item.id));
    if (firstAvailable === -1) {
      showNoSignal('Os vídeos deste canal estão indisponíveis. Experimenta outro canal.');
      return;
    }
    const nextIndex = following === -1 ? firstAvailable : index + 1 + following;
    showScreen('tuning', 'A sintonizar…', state.channel.name, `${state.channel.name} · Vídeo seguinte`);
    state.timer = setTimeout(() => {
      if (generation === state.generation) playQueue(api, generation, queue, nextIndex, failed, failure && offset);
    }, 350);
  };
  const stopWaiting = () => clearTimeout(state.timer);
  let seekPending = offset;
  player = new api.Player(host, {
    videoId: video.id,
    playerVars: {
      origin: location.origin, hl: 'pt-PT', playsinline: 1, rel: 0,
    },
    events: {
      onReady: ({ target }) => {
        if (!current()) return;
        stopWaiting();
        target.getIframe().title = `${video.title} — YouTube`;
        updateSound();
        target.playVideo();
      },
      onStateChange: ({ data, target }) => {
        if (!current()) return;
        if (data === api.PlayerState.ENDED) {
          next();
        } else if (data === api.PlayerState.PLAYING) {
          stopWaiting();
          // A duração só é fiável após o YouTube carregar os metadados do vídeo.
          const duration = target.getDuration();
          if (seekPending && duration > 0) {
            seekPending = false;
            if (duration > 4) target.seekTo(duration * (.12 + Math.random() * .66), true);
          }
          $('#screen-status').textContent = `${state.channel.name} · ${video.title} (${video.year})`;
        }
      },
      onAutoplayBlocked: () => {
        if (!current()) return;
        stopWaiting();
        $('#screen-status').textContent = `${state.channel.name} · Carrega em Reproduzir no leitor`;
      },
      onError: ({ data }) => {
        if (!current()) return;
        if (data === 153) {
          clearPlayer();
          showNoSignal('O YouTube não reconheceu este site. Abre-o através de um servidor HTTP.');
          return;
        }
        next(true);
      },
    },
  });
  state.player = player;
  state.timer = setTimeout(() => next(true), 18_000);
}

function updateFeedbackLinks() {
  const repository = state.catalog?.repository;
  if (!repository) return;
  const video = state.video;
  const details = video ? `Vídeo: ${video.title}\nLigação: https://www.youtube.com/watch?v=${video.id}\nCanal: ${state.channel.name}\n` : 'Ligação do vídeo: \nCanal: \n';
  for (const [id, title, body] of [
    ['suggest', 'Sugestão de vídeo', 'Ligação do YouTube: \nEmissora e ano (se souberes): \n'],
    ['report', video ? `Problema com ${video.title}` : 'Problema com um vídeo', `${details}\nO que aconteceu? \n`],
  ]) {
    const fields = new URLSearchParams({ title, body });
    $(`#${id}`).href = `${repository}/issues/new?${fields}`;
  }
}

function renderCredits() {
  const publishers = new Map();
  for (const { videos } of state.catalog.channels) {
    for (const { publisher } of videos) {
      if (publisher) publishers.set(publisher.name, publisher.url);
    }
  }
  for (const [name, url] of [...publishers].sort(([a], [b]) => a.localeCompare(b, 'pt-PT'))) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = name;
    item.append(link);
    $('#credit-list').append(item);
  }
}

const exitButton = document.createElement('button');
exitButton.type = 'button';
exitButton.className = 'exit-fullscreen';
exitButton.textContent = 'Sair';
exitButton.setAttribute('aria-label', 'Sair do ecrã inteiro');
exitButton.hidden = true;
$('.tv-bottom > div:last-child').append(exitButton);

function syncFullscreen() {
  const active = document.fullscreenElement === tv || tv.classList.contains('is-fullscreen');
  const wasActive = $('#fullscreen').getAttribute('aria-pressed') === 'true';
  $('#fullscreen').setAttribute('aria-pressed', active);
  $('#fullscreen-label').textContent = active ? 'Sair do ecrã inteiro' : 'Ecrã inteiro';
  exitButton.hidden = !active;
  document.body.classList.toggle('expanded', active);
  if (active !== wasActive) (active ? exitButton : $('#fullscreen')).focus({ preventScroll: true });
}

async function toggleFullscreen() {
  if (document.fullscreenElement === tv) {
    await document.exitFullscreen();
    syncFullscreen();
  } else if (tv.classList.contains('is-fullscreen')) {
    tv.classList.remove('is-fullscreen');
    syncFullscreen();
  } else {
    try {
      await tv.requestFullscreen();
      syncFullscreen();
    } catch {
      tv.classList.add('is-fullscreen');
      syncFullscreen();
    }
  }
}

const commands = {
  power: () => setPower(!state.power),
  'channel-up': () => changeChannel(1),
  'channel-down': () => changeChannel(-1),
  'volume-up': () => changeVolume(5),
  'volume-down': () => changeVolume(-5),
  mute: () => {
    state.muted = !state.muted;
    updateSound();
    rememberPreferences();
  },
  fullscreen: toggleFullscreen,
  retro: () => {
    state.retro = !state.retro;
    updateOptions();
    rememberPreferences();
  },
};

for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', commands[button.dataset.command]);
}
screenAction.addEventListener('click', () => {
  $('.tv-power').focus({ preventScroll: true });
  if (screenAction.dataset.action === 'power') commands.power();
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
exitButton.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement === tv || $('#fullscreen').getAttribute('aria-pressed') === 'true') syncFullscreen();
});
for (const trigger of document.querySelectorAll('[data-dialog]')) {
  trigger.addEventListener('click', () => document.getElementById(trigger.dataset.dialog).showModal());
}

const shortcuts = {
  ' ': 'power', ArrowUp: 'channel-up', ArrowDown: 'channel-down', ArrowLeft: 'volume-down',
  ArrowRight: 'volume-up', m: 'mute', f: 'fullscreen', r: 'retro',
};
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || $('dialog[open]')) return;
  if (event.key === 'Escape' && tv.classList.contains('is-fullscreen')) {
    void toggleFullscreen();
    return;
  }
  if (event.target.closest('input, select, textarea, [contenteditable]') ||
      (event.key === ' ' && event.target.closest('button, a'))) return;
  const command = shortcuts[event.key] ?? shortcuts[event.key.toLowerCase()];
  if (!command) return;
  event.preventDefault();
  if (event.repeat && !event.key.startsWith('Arrow')) return;
  commands[command]();
});

let swipe;
tv.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' || !event.isPrimary || event.target.closest('button')) return;
  swipe = { x: event.clientX, y: event.clientY, pointer: event.pointerId };
  event.target.setPointerCapture(event.pointerId);
});
tv.addEventListener('pointercancel', () => { swipe = null; });
tv.addEventListener('pointerup', (event) => {
  if (!swipe || swipe.pointer !== event.pointerId) return;
  const x = event.clientX - swipe.x;
  const y = event.clientY - swipe.y;
  swipe = null;
  if (Math.abs(x) >= 42 && Math.abs(x) >= Math.abs(y) * 1.25) changeChannel(x < 0 ? 1 : -1);
});

let catalogRequest;
function loadCatalog() {
  if (catalogRequest) return catalogRequest;
  catalogRequest = (async () => {
    try {
      const response = await fetch('./videos.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const catalog = await response.json();
      if (!catalog.modes?.length || !Array.isArray(catalog.channels) || !catalog.periods) throw new Error('Catálogo inválido.');
      state.catalog = catalog;
      state.mode = catalog.modes[0];
      renderModes();
      renderChannels();
      renderCredits();
      updateFeedbackLinks();
      $('#catalog-error').hidden = true;
      if (state.power) tune();
    } catch {
      state.catalog = null;
      state.mode = null;
      $('#catalog-error').textContent = 'Não foi possível carregar o catálogo. Abre o site através de um servidor HTTP.';
      $('#catalog-error').hidden = false;
      if (state.power) showNoSignal('Não foi possível carregar o catálogo de canais.');
    } finally {
      catalogRequest = null;
    }
  })();
  return catalogRequest;
}

updateOptions();
updateSound();
tick();
setInterval(tick, 1_000);
void loadCatalog();
