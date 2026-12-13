'use strict';

(() => {
  const weekdays = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const lisbon = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });

  function lisbonTime(date = new Date()) {
    const parts = Object.fromEntries(lisbon.formatToParts(date).map(({ type, value }) => [type, value]));
    return {
      display: `${parts.hour}:${parts.minute}`,
      date: `${parts.year}-${parts.month}-${parts.day}`,
      minutes: Number(parts.hour) * 60 + Number(parts.minute),
      seconds: Number(parts.second),
      day: weekdays[dayNames.indexOf(parts.weekday)],
      timestamp: date.getTime(),
    };
  }

  function matchesMode(video, mode) {
    if (mode.categories?.length && !mode.categories.includes(video.category)) return false;
    return !mode.decade || (Number.isInteger(video.year) && video.year >= mode.decade && video.year < mode.decade + 10);
  }

  function marathonVideos(channel, marathon, mode) {
    return marathon.series.flatMap((series) => channel.videos.filter((video) =>
      video.series === series && Number.isInteger(video.durationSeconds) && video.durationSeconds > 0
      && matchesMode(video, mode),
    ));
  }

  function activeMarathon(channel, time, mode) {
    const marathon = channel?.marathons?.find(({ day, startDate }) => day === time.day && time.date >= startDate);
    if (marathon && mode?.decade && !marathonVideos(channel, marathon, mode).length) return null;
    return marathon ?? null;
  }

  function marathonTitle(channel, marathon) {
    if (marathon.title) return marathon.title;
    const titles = marathonVideos(channel, marathon, {}).map(({ title }) => title.split(' — ')[0]);
    return [...new Set(titles)].join(' · ');
  }

  function broadcastWindow(channel, broadcast) {
    const video = channel.videos.find(({ id }) => id === broadcast.videoId);
    const start = Date.parse(broadcast.startsAt);
    if (!video || !Number.isInteger(video.durationSeconds) || video.durationSeconds <= 0 || !Number.isFinite(start)) return null;
    return { video, start, end: start + video.durationSeconds * 1_000 };
  }

  function activeBroadcast(channel, time, mode) {
    if (!mode?.schedule || !Number.isFinite(time.timestamp)) return null;
    for (const broadcast of channel?.broadcasts ?? []) {
      const start = Date.parse(broadcast.startsAt);
      if (!(start <= time.timestamp)) continue;
      const window = broadcastWindow(channel, broadcast);
      if (window && time.timestamp < window.end && matchesMode(window.video, mode)) return window;
    }
    return null;
  }

  function upcomingBroadcast(channel, time, mode, until) {
    if (!mode?.schedule || !Number.isFinite(until) || until <= time.timestamp) return null;
    let next = null;
    for (const broadcast of channel?.broadcasts ?? []) {
      const start = Date.parse(broadcast.startsAt);
      if (!(start > time.timestamp && start <= until) || (next && start >= next.start)) continue;
      const window = broadcastWindow(channel, broadcast);
      if (window && matchesMode(window.video, mode)) next = window;
    }
    return next;
  }

  function matchingVideos(channel, time, mode, periods, marathon) {
    if (!channel) return [];
    const broadcast = activeBroadcast(channel, time, mode);
    if (broadcast) return [broadcast.video];
    if (marathon) return marathonVideos(channel, marathon, mode);
    return channel.videos.filter((video) => {
      if (!matchesMode(video, mode)) return false;
      if (!mode.schedule) return true;
      return video.schedule?.some(({ days, period }) => {
        const hours = periods[period];
        if (!hours) return false;
        const [start, end] = hours;
        // As horas de madrugada pertencem ao bloco que começou no dia anterior.
        const afterMidnight = start > end && time.minutes < end;
        const day = afterMidnight ? weekdays[(weekdays.indexOf(time.day) + 6) % 7] : time.day;
        return days.includes(day) && (start < end
          ? time.minutes >= start && time.minutes < end
          : time.minutes >= start || time.minutes < end);
      });
    });
  }

  async function fetchCatalogue() {
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 12_000);
    try {
      const response = await fetch('./videos.json?v=21', { cache: 'no-cache', signal: request.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const catalog = await response.json();
      if (!catalog.modes?.length || !Array.isArray(catalog.channels) || !catalog.periods) throw new Error('Catálogo inválido.');
      return catalog;
    } finally {
      clearTimeout(timeout);
    }
  }

  window.retroSchedule = { lisbonTime, activeMarathon, marathonTitle, activeBroadcast, upcomingBroadcast,
    broadcastWindow, matchingVideos, fetchCatalogue };
})();
