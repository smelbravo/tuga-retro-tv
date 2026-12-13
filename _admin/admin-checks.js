'use strict';

(() => {
  const { getArchiveMetadata, getYouTubeStatus } = window.retroAdmin;
  const { watchUrl } = window.retroVideoSource;
  const sources = { youtube: 'YouTube', archive: 'Internet Archive' };

  function groupVideos(catalogue, channelId, sourceFilter) {
    const groups = new Map();
    for (const channel of catalogue.channels) {
      if (channelId && channel.id !== channelId) continue;
      for (const video of channel.videos) {
        const source = video.source ?? 'youtube';
        if (sourceFilter && source !== sourceFilter) continue;
        const id = source === 'archive' ? video.archiveItem : video.id;
        const key = `${source}:${id}`;
        if (!groups.has(key)) groups.set(key, { source, id, entries: [] });
        groups.get(key).entries.push({ channelId: channel.id, channelName: channel.name, video });
      }
    }
    return [...groups.values()];
  }

  async function checkGroup({ source, id }, signal) {
    try {
      if (source === 'youtube') return await getYouTubeStatus(id, signal);
      const { files } = await getArchiveMetadata(id, signal);
      return { status: 'found', files: new Set(files.map(({ name }) => name)) };
    } catch (error) {
      if (error.status === 400) return { status: 'review', message: error.message };
      if (error.status === 429) return { status: 'limited', message: error.message };
      return { status: 'unknown', message: `Não foi possível verificar a referência em ${sources[source]}.` };
    }
  }

  window.retroAdminChecks = (panel, { channelOption, record, button, onEdit }) => {
    const $ = (name) => panel.querySelector(`[data-check-${name}]`);
    const channelFilter = $('channel');
    const sourceFilter = $('source');
    const start = $('start');
    const cancel = $('cancel');
    const summary = $('summary');
    const progress = $('progress');
    const results = $('results');
    const stale = $('stale');
    let catalogue;
    let report;

    function currentVideo(channelId, videoId) {
      return catalogue?.channels.find(({ id }) => id === channelId)?.videos.find(({ id }) => id === videoId);
    }

    function statusLine(text) {
      if (summary.textContent !== text) summary.textContent = text;
    }

    function setRunning(running) {
      channelFilter.disabled = sourceFilter.disabled = start.disabled = running;
      cancel.hidden = !running;
    }

    function renderResults() {
      const issues = [];
      for (const group of report.groups) {
        for (const { status, channelId, channelName, video, message } of group.outcomes ?? []) {
          if (status === 'found') continue;
          const label = status === 'review' ? 'A rever' : 'Por confirmar';
          const file = group.source === 'archive' ? ` · ${video.archiveFile}` : '';
          const edit = button('Editar', () => onEdit(channelId, video.id));
          edit.disabled = !currentVideo(channelId, video.id);
          edit.setAttribute('aria-label', `Editar ${video.title}`);
          const origin = document.createElement('a');
          origin.className = 'button compact';
          origin.href = watchUrl(video);
          origin.target = '_blank';
          origin.rel = 'noopener';
          origin.textContent = 'Abrir origem';
          origin.setAttribute('aria-label', `Abrir origem de ${video.title}`);
          issues.push(record(video.title, `${label} · ${channelName} · ${sources[group.source]}${file} — ${message}`, edit, origin));
        }
      }
      results.replaceChildren(...issues);
    }

    function finish(cancelled = false) {
      const restoreFocus = document.activeElement === cancel;
      setRunning(false);
      if (restoreFocus) start.focus();
      const { count, total } = report;
      const state = cancelled ? 'Verificação interrompida' : 'Verificação concluída';
      const checked = count.found + count.review + count.unknown;
      const found = count.found === 1 ? '1 referência encontrada' : `${count.found} referências encontradas`;
      statusLine(`${state}. ${checked} de ${total} ${total === 1 ? 'vídeo' : 'vídeos'}, ${found}, `
        + `${count.review} a rever e ${count.unknown} por confirmar.`);
      renderResults();
    }

    function stop() {
      if (cancel.hidden) return;
      report.controller.abort();
      finish(true);
    }

    async function run() {
      const groups = groupVideos(catalogue, channelFilter.value, sourceFilter.value);
      const total = groups.reduce((count, { entries }) => count + entries.length, 0);
      results.replaceChildren();
      stale.hidden = true;
      progress.hidden = !total;
      if (!total) {
        report = undefined;
        statusLine('Nenhum vídeo para esta seleção.');
        return;
      }
      const controller = new AbortController();
      const { signal } = controller;
      const count = { found: 0, review: 0, unknown: 0 };
      report = { catalogue, groups, total, controller, count };
      const limits = new Map();
      let nextGroup = 0;
      let checked = 0;
      const showProgress = () => {
        progress.value = checked;
        statusLine(`A verificar referências… ${checked} de ${total} vídeos.`);
      };
      progress.max = total;
      showProgress();
      const moveFocus = document.activeElement === start;
      setRunning(true);
      if (moveFocus) cancel.focus();

      async function worker() {
        while (!signal.aborted && nextGroup < groups.length) {
          const group = groups[nextGroup++];
          const result = limits.get(group.source) ?? await checkGroup(group, signal);
          if (signal.aborted) return;
          if (result.status === 'limited') limits.set(group.source, result);
          group.outcomes = group.entries.map((entry) => {
            let { status, message } = result;
            if (result.files && !result.files.has(entry.video.archiveFile)) {
              status = 'review';
              message = 'O MP4 indicado não consta dos ficheiros públicos deste item.';
            }
            if (status !== 'found' && status !== 'review') status = 'unknown';
            count[status]++;
            return { ...entry, status, message };
          });
          checked += group.entries.length;
          showProgress();
        }
      }

      await Promise.all([worker(), worker(), worker()]);
      if (!signal.aborted) finish();
    }

    function clearReport() {
      report = undefined;
      progress.hidden = stale.hidden = true;
      results.replaceChildren();
      statusLine('Escolhe o que queres verificar.');
    }

    start.addEventListener('click', () => void run());
    cancel.addEventListener('click', stop);
    channelFilter.addEventListener('change', clearReport);
    sourceFilter.addEventListener('change', clearReport);
    return (nextCatalogue) => {
      if (catalogue === nextCatalogue) return;
      const selectedChannel = channelFilter.value;
      catalogue = nextCatalogue;
      channelFilter.replaceChildren(new Option('Todos os canais', ''), ...catalogue.channels.map(channelOption));
      if (catalogue.channels.some(({ id }) => id === selectedChannel)) channelFilter.value = selectedChannel;
      if (report) {
        stale.hidden = report.catalogue === catalogue;
        if (cancel.hidden) renderResults();
        else stop();
      }
    };
  };
})();
