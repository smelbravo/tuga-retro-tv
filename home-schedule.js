'use strict';

(() => {
  const locale = window.retroLocale;
  const { t } = locale;
  const { lisbonTime, activeMarathon, broadcastWindow, matchingVideos, fetchCatalogue } = window.retroSchedule;
  const content = document.querySelector('#schedule-content');
  const message = document.querySelector('#schedule-message');
  const retry = document.querySelector('#schedule-retry');
  const days = document.querySelector('#schedule-days');
  const times = document.querySelector('#schedule-slots');
  const dateHeading = document.querySelector('#schedule-date');
  const channels = document.querySelector('#schedule-channels');
  const broadcastsSection = document.querySelector('#schedule-broadcasts');
  const broadcastList = document.querySelector('#broadcast-list');
  const periodLabels = { 0: 'scheduleOvernight', 360: 'scheduleMorning', 720: 'scheduleAfternoon', 1200: 'scheduleEvening' };
  let catalog;
  let liveMode;
  let blocks;
  let now;
  let selectedDate;
  let selectedBlock;
  let week;
  let broadcasts;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function makeBlocks(periods) {
    // Divide the day at every programme boundary, including midnight.
    const boundaries = [...new Set([0, 1440, ...Object.values(periods).flat()])].sort((a, b) => a - b);
    return boundaries.slice(0, -1).map((start, index) => ({ start, end: boundaries[index + 1] }));
  }

  function blockAt(minutes) {
    return blocks.find(({ start, end }) => minutes >= start && minutes < end);
  }

  function formatHour(minutes) {
    const pad = (value) => String(value).padStart(2, '0');
    return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
  }

  function formatDate(date, options) {
    return new Intl.DateTimeFormat(locale.language, { timeZone: 'UTC', ...options }).format(date);
  }

  function fullDate(day) {
    const label = formatDate(day.stamp, { dateStyle: 'full' });
    return day.date === now.date ? t('scheduleToday', { date: label }) : label;
  }

  function renderControls() {
    const first = new Date(`${now.date}T12:00:00Z`);
    week = Array.from({ length: 7 }, (_, offset) => {
      const stamp = new Date(first);
      stamp.setUTCDate(first.getUTCDate() + offset);
      return { ...lisbonTime(stamp), stamp };
    });
    days.replaceChildren(...week.map((day) => {
      const special = catalog.channels.some((channel) => activeMarathon(channel, day));
      const button = element('button', 'schedule-day');
      button.type = 'button';
      button.dataset.date = day.date;
      if (day.date === now.date) button.setAttribute('aria-current', 'date');
      button.setAttribute('aria-label', [fullDate(day), special && t('scheduleMarathon')].filter(Boolean).join(' · '));
      const weekday = formatDate(day.stamp, { weekday: 'short' }).replace(/\.$/, '');
      button.append(
        element('span', 'schedule-weekday', weekday),
        element('span', 'schedule-weekday-compact', weekday.slice(0, 3)),
        element('time', '', String(day.stamp.getUTCDate())),
      );
      button.lastElementChild.dateTime = day.date;
      if (special) button.classList.add('has-marathon');
      button.addEventListener('click', () => {
        selectedDate = day.date;
        renderProgramme();
      });
      return button;
    }));
    times.replaceChildren(...blocks.map((block) => {
      const button = element('button', 'schedule-slot');
      button.type = 'button';
      button.dataset.start = block.start;
      const label = t(periodLabels[block.start]);
      if (label) button.append(element('span', '', label));
      button.append(element('span', 'schedule-hours', `${formatHour(block.start)}–${formatHour(block.end)}`));
      button.addEventListener('click', () => {
        selectedBlock = block;
        renderProgramme();
      });
      return button;
    }));
    renderProgramme();
  }

  function tuneLink(channel) {
    const link = element('a', 'schedule-tune', `${t('scheduleTune')} →`);
    link.href = `./tv.html?${new URLSearchParams({ modo: liveMode.id, canal: channel.id, 'todas-decadas': '1' })}`;
    link.setAttribute('aria-label', t('scheduleTuneChannel', { channel: channel.name }));
    return link;
  }

  function programmeRow(channel, videos, marathon, isLive, day) {
    const row = element('li', marathon ? 'schedule-row is-marathon' : 'schedule-row');
    const position = element('span', 'schedule-number', String(channel.number).padStart(2, '0'));
    position.setAttribute('aria-hidden', 'true');
    const details = element('div', 'schedule-details');
    const title = element('div', 'schedule-station', channel.name);
    if (marathon) {
      const label = marathon.completeSeries ? 'scheduleCompleteSeries' : 'scheduleAllDay';
      title.append(element('span', 'schedule-tag', `${t('scheduleMarathon')} · ${t(label)}`));
    }
    const titles = [...new Set(videos.map(({ title }) => title.split(' — ')[0]))];
    const rotation = Math.floor(day.stamp.getTime() / 86_400_000) % titles.length;
    const programmes = marathon ? titles : [...titles.slice(rotation), ...titles.slice(0, rotation)].slice(0, 3);
    details.append(title, element('p', 'schedule-programmes', marathon?.title ?? programmes.join(' · ')));
    row.append(position, details);
    if (isLive) row.append(tuneLink(channel));
    return row;
  }

  function renderBroadcasts(day) {
    const format = (timestamp) => {
      const { display, seconds } = lisbonTime(new Date(timestamp));
      return seconds ? `${display}:${String(seconds).padStart(2, '0')}` : display;
    };
    const entries = broadcasts.filter(({ firstDay, lastDay }) => firstDay <= day.date && day.date <= lastDay);
    broadcastsSection.hidden = !entries.length;
    broadcastList.replaceChildren(...entries.map(({ channel, video, start, end, firstDay, lastDay }) => {
      const row = element('li', 'schedule-row');
      const hour = element('span', 'schedule-hours',
        `${firstDay < day.date ? '00:00' : format(start)}–${lastDay > day.date ? '00:00' : format(end)}`);
      const details = element('div', 'schedule-details');
      details.append(
        element('div', 'schedule-station', channel.name),
        element('p', 'schedule-programmes', video.title),
      );
      row.append(hour, details);
      if (day.date === now.date && start <= now.timestamp && now.timestamp < end) row.append(tuneLink(channel));
      return row;
    }));
  }

  function renderProgramme() {
    const day = week.find(({ date }) => date === selectedDate) ?? week[0];
    dateHeading.textContent = fullDate(day);
    for (const button of days.children) button.setAttribute('aria-pressed', button.dataset.date === day.date);
    for (const button of times.children) button.setAttribute('aria-pressed', Number(button.dataset.start) === selectedBlock.start);
    const isLive = day.date === now.date && selectedBlock === blockAt(now.minutes);
    // The rotation is described separately from programmes with a fixed start time.
    const time = { ...day, minutes: selectedBlock.start, timestamp: NaN };
    const rows = [];
    for (const channel of catalog.channels) {
      const marathon = activeMarathon(channel, time);
      const videos = matchingVideos(channel, time, liveMode, catalog.periods, marathon);
      if (videos.length) rows.push(programmeRow(channel, videos, marathon, isLive, day));
    }
    channels.replaceChildren(...(rows.length ? rows : [element('li', 'schedule-empty', t('noSchedule'))]));
    renderBroadcasts(day);
  }

  async function start() {
    retry.hidden = true;
    message.dataset.i18n = 'loadingSchedule';
    message.textContent = t('loadingSchedule');
    try {
      catalog = await fetchCatalogue();
      liveMode = catalog.modes.find(({ schedule }) => schedule);
      if (!liveMode) throw new Error('A grelha precisa de um modo com horários.');
      blocks = makeBlocks(catalog.periods);
      broadcasts = catalog.channels.flatMap((channel) => (channel.broadcasts ?? []).flatMap((entry) => {
        const window = broadcastWindow(channel, entry);
        if (!window || (liveMode.categories?.length && !liveMode.categories.includes(window.video.category))) return [];
        return [{
          ...window, channel, firstDay: lisbonTime(new Date(window.start)).date,
          lastDay: lisbonTime(new Date(window.end - 1)).date,
        }];
      })).sort((a, b) => a.start - b.start);
      now = lisbonTime();
      selectedDate = now.date;
      selectedBlock = blockAt(now.minutes);
      renderControls();
      message.hidden = true;
      content.hidden = false;
    } catch {
      message.dataset.i18n = 'scheduleError';
      message.textContent = t('scheduleError');
      retry.hidden = false;
      return;
    }
    locale.subscribe(renderControls);
    setInterval(() => {
      const time = lisbonTime();
      const previousBlock = blockAt(now.minutes);
      const newBlock = blockAt(time.minutes);
      const broadcastChanged = broadcasts.some(({ start, end }) =>
        (now.timestamp < start && start <= time.timestamp) || (now.timestamp < end && end <= time.timestamp));
      if (time.date === now.date && newBlock === previousBlock && !broadcastChanged) return;
      const dayChanged = time.date !== now.date;
      if (selectedDate === now.date && selectedBlock === previousBlock) selectedBlock = newBlock;
      if (selectedDate < time.date) selectedDate = time.date;
      now = time;
      if (dayChanged) renderControls();
      else renderProgramme();
    }, 15_000);
  }

  retry.addEventListener('click', start);
  void start();
})();
