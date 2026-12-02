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
    };
  }

  function activeMarathon(channel, time) {
    return channel?.marathons?.find(({ day, startDate }) => day === time.day && time.date >= startDate) ?? null;
  }

  function matchingVideos(channel, time, mode, periods, marathon) {
    if (!channel) return [];
    const videos = marathon
      ? marathon.series.flatMap((series) => channel.videos.filter((video) =>
        video.series === series && Number.isInteger(video.durationSeconds) && video.durationSeconds > 0,
      ))
      : channel.videos;
    return videos.filter((video) => {
      if (mode.categories?.length && !mode.categories.includes(video.category)) return false;
      if (!mode.schedule || marathon) return true;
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
    const response = await fetch('./videos.json?v=10', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const catalog = await response.json();
    if (!catalog.modes?.length || !Array.isArray(catalog.channels) || !catalog.periods) throw new Error('Catálogo inválido.');
    return catalog;
  }

  window.retroSchedule = { lisbonTime, activeMarathon, matchingVideos, fetchCatalogue };
})();
