'use strict';

(() => {
  const { lisbonTime, broadcastWindow, marathonTitle } = window.retroSchedule;
  const { archiveId, parseArchive, watchUrl } = window.retroVideoSource;
  const { weekdays, parseYouTube, lisbonInput, fromLisbon, validateCatalogue,
    catalogueVersion, getPublishedCatalogue, getArchiveMetadata, publishCatalogue, serializeCatalogue } = window.retroAdmin;
  const $ = (selector) => document.querySelector(selector);
  const workspace = $('#workspace');
  const dialog = $('#editor');
  const publishForm = $('#publish-form');
  const storageKey = 'tuga-retro-admin:/admin.html';
  const pageSize = 12;
  const dayLabels = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const periodLabels = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
  const dateFormat = new Intl.DateTimeFormat('pt-PT', {
    timeZone: 'Europe/Lisbon', dateStyle: 'medium', timeStyle: 'short',
  });
  const secondFormat = new Intl.DateTimeFormat('pt-PT', {
    timeZone: 'Europe/Lisbon', dateStyle: 'medium', timeStyle: 'medium',
  });
  let websiteCatalogue;
  let websiteVersion;
  let baseVersion;
  let catalogue;
  let dirty = false;
  let saved = true;
  let selectedChannel;
  let page = 1;
  let focusBeforeEditor;
  const renderChecks = window.retroAdminChecks($('#checks'), {
    channelOption, record, button,
    onEdit(channelId, videoId) {
      const channel = getChannel(catalogue, channelId);
      const video = channel?.videos.find(({ id }) => id === videoId);
      if (video) editVideo(channel, video);
    },
  });

  function node(tag, className = '', label = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = label;
    return element;
  }

  function button(label, listener, className = 'button compact') {
    const element = node('button', className, label);
    element.type = 'button';
    element.addEventListener('click', listener);
    return element;
  }

  function notify(message, type = 'info', url) {
    const notice = $('#notice');
    notice.hidden = !message;
    notice.dataset.type = type;
    notice.textContent = message;
    if (url) {
      const link = node('a', '', 'Ver commit');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      notice.append(' ', link);
    }
  }

  function persist() {
    try {
      if (dirty) {
        localStorage.setItem(storageKey, JSON.stringify({ catalogue, baseVersion, dirty }));
      } else {
        localStorage.removeItem(storageKey);
      }
      saved = true;
    } catch {
      saved = false;
    }
  }

  function change(edit) {
    const next = structuredClone(catalogue);
    edit(next);
    catalogue = validateCatalogue(next);
    dirty = true;
    persist();
  }

  function renderStatus() {
    const status = $('#draft-state');
    status.dataset.dirty = dirty;
    status.textContent = !saved ? 'Rascunho em memória'
      : dirty ? 'Rascunho guardado no navegador' : 'Catálogo do principal';
    $('#publish-button').disabled = !dirty;
    $('#discard').disabled = !dirty;
  }

  function normalise(value) {
    return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  }

  function channelLabel(channel) {
    return `${String(channel.number).padStart(2, '0')} · ${channel.name}`;
  }

  function channelOption(channel) {
    return new Option(channelLabel(channel), channel.id);
  }

  function getChannel(source, id = selectedChannel) {
    return source.channels.find((channel) => channel.id === id);
  }

  function updateChannels() {
    selectedChannel = (getChannel(catalogue) ?? catalogue.channels[0])?.id;
    $('#channel-total').textContent = String(catalogue.channels.length);
    $('#channel-list').replaceChildren(...catalogue.channels.map((channel) => {
      const item = button('', () => {
        if (selectedChannel === channel.id) return;
        selectedChannel = channel.id;
        page = 1;
        $('#video-search').value = '';
        updateChannels();
        renderVideos();
        $('#channel-list').querySelector('[aria-pressed="true"]')?.focus();
      }, 'channel-choice');
      item.setAttribute('aria-pressed', channel.id === selectedChannel);
      item.append(
        node('span', 'channel-code', String(channel.number).padStart(2, '0')),
        node('span', 'channel-name', channel.name),
        node('span', 'channel-count', String(channel.videos.length)),
      );
      return item;
    }));
    const filter = $('#broadcast-filter');
    const previous = filter.value;
    filter.replaceChildren(new Option('Todos os canais', ''), ...catalogue.channels.map(channelOption));
    if (getChannel(catalogue, previous)) filter.value = previous;
  }

  function record(title, metadata, ...actions) {
    const row = node('li', 'record');
    const info = node('div', 'record-info');
    info.append(node('strong', '', title), node('p', '', metadata));
    const commands = node('div', 'actions record-actions');
    commands.append(...actions);
    row.append(info, commands);
    return row;
  }

  function empty(label) {
    return node('li', 'empty', label);
  }

  function renderVideos() {
    const channel = getChannel(catalogue);
    const search = normalise($('#video-search').value);
    $('#channel-title').textContent = channel?.name ?? 'Vídeos';
    $('#edit-channel').disabled = !channel;
    $('#new-video').disabled = !channel;
    $('#video-search').disabled = !channel;
    const videos = (channel?.videos ?? []).filter((video) =>
      normalise(`${video.title} ${video.id} ${video.year} ${video.category} ${video.series ?? ''}`).includes(search));
    const total = channel?.videos.length ?? 0;
    $('#video-total').textContent = search ? `${videos.length} de ${total} vídeos` : `${total} ${total === 1 ? 'vídeo' : 'vídeos'}`;
    const pages = Math.max(1, Math.ceil(videos.length / pageSize));
    page = Math.min(page, pages);
    const list = videos.slice((page - 1) * pageSize, page * pageSize).map((video) => {
      const schedule = video.schedule?.length ? 'Grelha semanal' : '';
      const metadata = [video.year, video.category, schedule].filter(Boolean).join(' · ');
      const watch = node('a', 'text-button', video.source === 'archive' ? 'Internet Archive' : 'YouTube');
      watch.href = watchUrl(video);
      watch.target = '_blank';
      watch.rel = 'noopener';
      const scheduleButton = button('Agendar', () => editBroadcast({ channelId: channel.id, videoId: video.id }));
      scheduleButton.setAttribute('aria-label', `Agendar ${video.title}`);
      const edit = button('Editar', () => editVideo(channel, video));
      edit.setAttribute('aria-label', `Editar ${video.title}`);
      return record(video.title, metadata, watch, scheduleButton, edit);
    });
    $('#video-list').replaceChildren(...(list.length ? list : [empty(channel
      ? search ? 'Nenhum vídeo corresponde à pesquisa.' : 'Adiciona o primeiro vídeo a este canal.'
      : 'Cria um canal para começares a adicionar vídeos.')]));
    $('#pagination').hidden = pages <= 1;
    $('#previous-page').disabled = page <= 1;
    $('#next-page').disabled = page >= pages;
    $('#page-number').textContent = `Página ${page} de ${pages}`;
  }

  function renderBroadcasts() {
    const filter = $('#broadcast-filter').value;
    const date = $('#broadcast-date').value;
    const channels = catalogue.channels.filter(({ id }) => !filter || filter === id);
    $('#new-broadcast').disabled = !catalogue.channels.some(({ videos }) => videos.length);
    const all = channels.flatMap((channel) =>
      (channel.broadcasts ?? []).map((entry) => ({ channel, entry, ...broadcastWindow(channel, entry) })));
    const entries = all.filter(({ start, end }) => !date
      || (lisbonTime(new Date(start)).date <= date && date <= lisbonTime(new Date(end - 1)).date));
    entries.sort((a, b) => a.start - b.start);
    const rows = entries.map(({ channel, entry, video, start, end }) => {
      const format = end % 60_000 ? secondFormat : dateFormat;
      const details = `${channel.name} · ${format.formatRange(start, end)}`;
      return record(video.title, details, button('Editar emissão', () => editBroadcast({ channelId: channel.id, entry })));
    });
    $('#broadcast-records').replaceChildren(...(rows.length ? rows : [empty('Nenhuma emissão pontual para esta seleção.')]));
    const day = date ? lisbonTime(new Date(`${date}T12:00:00Z`)).day : null;
    const marathons = channels.flatMap((channel) => (channel.marathons ?? [])
      .filter((marathon) => !day || (marathon.day === day && marathon.startDate <= date))
      .map((marathon) => record(marathonTitle(channel, marathon),
        `${channel.name} · ${dayLabels[weekdays.indexOf(marathon.day)]} · Desde ${marathon.startDate.split('-').reverse().join('/')}`)));
    $('#marathon-records').replaceChildren(...(marathons.length ? marathons : [empty('Nenhuma maratona para esta seleção.')]));
  }

  function render() {
    renderStatus();
    updateChannels();
    renderVideos();
    renderBroadcasts();
    renderChecks(catalogue);
  }

  function showEditor(template, title) {
    focusBeforeEditor = document.activeElement;
    dialog.replaceChildren($(`#${template}-template`).content.cloneNode(true));
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.scrollTop = 0;
    const form = dialog.querySelector('form');
    form.addEventListener('submit', (event) => event.preventDefault());
    dialog.showModal();
    return form;
  }

  function formAction(form, action) {
    try {
      action();
      dialog.close();
      notify(saved ? '' : 'O navegador bloqueou a gravação do rascunho. Exporta o JSON antes de fechar esta página.', 'warning');
      render();
    } catch (error) {
      const message = form.querySelector('.form-error');
      message.textContent = error.message;
      message.hidden = false;
      message.scrollIntoView({ block: 'nearest' });
    }
  }

  function removeButton(form, confirmation, action) {
    const remove = form.querySelector('[data-delete]');
    remove.hidden = false;
    remove.addEventListener('click', () => {
      if (confirm(confirmation)) formAction(form, action);
    });
  }

  function slug(value) {
    return normalise(value).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).replace(/-$/, '');
  }

  function editChannel(channel) {
    const form = showEditor('channel', channel ? 'Editar canal' : 'Novo canal');
    const { name, number, id } = form.elements;
    name.value = channel?.name ?? '';
    number.value = channel?.number ?? Math.max(0, ...catalogue.channels.map((item) => item.number)) + 1;
    id.value = channel?.id ?? '';
    id.readOnly = Boolean(channel);
    let customId = false;
    id.addEventListener('input', () => { customId = Boolean(id.value); });
    name.addEventListener('input', () => {
      if (!channel && !customId) id.value = slug(name.value);
    });
    form.addEventListener('submit', () => formAction(form, () => {
      const details = { id: id.value.trim(), name: name.value.trim(), number: Number(number.value) };
      change((next) => {
        if (channel) {
          Object.assign(getChannel(next, channel.id), details);
        } else {
          const index = next.channels.findIndex((item) => item.number > details.number);
          next.channels.splice(index < 0 ? next.channels.length : index, 0, { ...details, videos: [] });
        }
      });
      selectedChannel = details.id;
      page = 1;
      $('#video-search').value = '';
    }));
    if (channel && !channel.videos.length) {
      removeButton(form, `Remover o canal “${channel.name}” do rascunho?`, () =>
        change((next) => { next.channels = next.channels.filter(({ id }) => id !== channel.id); }));
    }
    name.focus();
  }

  function addRule(container, rule = {}) {
    const block = node('fieldset', 'weekly-rule');
    block.append(node('legend', '', 'Horário semanal'));
    const controls = node('div', 'weekly-controls');
    const label = node('label', '', 'Período');
    const select = node('select');
    select.name = 'period';
    const hour = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    for (const [period, [start, end]] of Object.entries(catalogue.periods)) {
      select.add(new Option(`${periodLabels[period] ?? period} · ${hour(start)}–${hour(end)}`, period));
    }
    if (rule.period) select.value = rule.period;
    label.append(select);
    controls.append(label, button('Remover horário', () => {
      const parent = block.closest('.weekly');
      block.remove();
      parent.querySelector('[data-add-rule]').focus();
    }));
    const days = node('div', 'weekday-select');
    for (const [index, day] of weekdays.entries()) {
      const label = node('label');
      const item = node('input');
      item.type = 'checkbox';
      item.name = 'day';
      item.value = day;
      item.checked = rule.days?.includes(day) ?? false;
      label.append(item, node('span', '', dayLabels[index]));
      days.append(label);
    }
    block.append(controls, days);
    container.append(block);
    return select;
  }

  function archiveEditor(form, video) {
    const { sourceUrl, archiveFile, title, year, duration, publisher, publisherUrl } = form.elements;
    const container = form.querySelector('[data-archive]');
    const fileLabel = form.querySelector('[data-archive-files]');
    const load = form.querySelector('[data-load-archive]');
    const status = form.querySelector('[data-archive-status]');
    let activeItem = video?.archiveItem;
    let files = video?.source === 'archive' ? [{ name: video.archiveFile, durationSeconds: video.durationSeconds }] : [];
    let request;
    let chosenId = video?.id;
    let filledCredit;

    function renderFiles(selected = '') {
      fileLabel.hidden = !files.length;
      archiveFile.replaceChildren(new Option('Escolhe o ficheiro MP4', ''), ...files.map(({ name }) => new Option(name, name)));
      archiveFile.value = files.some(({ name }) => name === selected) ? selected : files.length === 1 ? files[0].name : '';
    }

    function fillDuration() {
      const id = archiveId(activeItem, archiveFile.value);
      if (id !== chosenId || !duration.value) {
        duration.value = files.find(({ name }) => name === archiveFile.value)?.durationSeconds ?? '';
      }
      chosenId = id;
    }

    sourceUrl.addEventListener('input', () => {
      request?.abort();
      load.disabled = false;
      const reference = parseArchive(sourceUrl.value.trim());
      container.hidden = !reference;
      status.textContent = '';
      if (filledCredit && reference?.item !== filledCredit.item) {
        if (publisher.value === filledCredit.name && publisherUrl.value === filledCredit.url) {
          publisher.value = '';
          publisherUrl.value = '';
        }
        filledCredit = null;
      }
      if (reference?.item !== activeItem || (reference?.file && reference.file !== archiveFile.value)) {
        files = [];
        renderFiles();
      }
    });
    archiveFile.addEventListener('change', fillDuration);
    load.addEventListener('click', async () => {
      const reference = parseArchive(sourceUrl.value.trim());
      if (!reference) return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      load.disabled = true;
      status.textContent = 'A consultar o Internet Archive…';
      try {
        const result = await getArchiveMetadata(reference.item, controller.signal);
        if (controller.signal.aborted || !dialog.open || !form.isConnected) return;
        const previous = activeItem === reference.item ? archiveFile.value : '';
        activeItem = reference.item;
        files = result.files;
        renderFiles(previous || reference.file);
        if (reference.file && !previous && !files.some(({ name }) => name === reference.file)) {
          archiveFile.value = '';
          status.textContent = 'O ficheiro da ligação já não está disponível. Escolhe outro MP4 público.';
        } else {
          status.textContent = result.license ? 'O item indica uma licença. Confirma-a na página original.'
            : 'O item não indica uma licença.';
        }
        title.value ||= result.title;
        year.value ||= result.year ?? '';
        if (result.credit && !publisher.value.trim() && !publisherUrl.value.trim()) {
          publisher.value = result.credit.name;
          publisherUrl.value = result.credit.url;
          filledCredit = { ...result.credit, item: reference.item };
        }
        fillDuration();
      } catch (error) {
        if (!controller.signal.aborted && form.isConnected) status.textContent = error.message;
      } finally {
        if (request === controller) load.disabled = false;
      }
    });
    if (files.length) {
      container.hidden = false;
      renderFiles(video.archiveFile);
    }
    return () => {
      const value = sourceUrl.value.trim();
      const reference = parseArchive(value);
      if (!reference) {
        const id = parseYouTube(value);
        if (!id) throw new Error('Introduz uma ligação válida do YouTube ou do Internet Archive.');
        return { id };
      }
      const file = archiveFile.value;
      const id = reference.item === activeItem && archiveId(reference.item, file);
      if (!id) throw new Error('Consulta o Internet Archive e escolhe um ficheiro MP4.');
      return { id, source: 'archive', archiveItem: reference.item, archiveFile: file };
    };
  }

  function editVideo(channel, video) {
    const form = showEditor('video', video ? 'Editar vídeo' : 'Adicionar vídeo');
    const fields = form.elements;
    form.querySelector('[data-editor-context]').textContent = channelLabel(channel);
    const rules = form.querySelector('[data-rules]');
    const fillDatalist = (selector, values) => form.querySelector(selector).replaceChildren(
      ...[...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt')).map((value) => new Option(value)),
    );
    fillDatalist('#categories', catalogue.channels.flatMap(({ videos }) => videos.map(({ category }) => category)));
    fillDatalist('#video-series', channel.videos.map(({ series }) => series));
    if (video) {
      fields.sourceUrl.value = video.source === 'archive' ? watchUrl(video) : video.id;
      fields.title.value = video.title;
      fields.year.value = video.year;
      fields.category.value = video.category;
      fields.recordingType.value = video.recordingType ?? '';
      fields.duration.value = video.durationSeconds ?? '';
      fields.series.value = video.series ?? '';
      fields.publisher.value = video.publisher?.name ?? '';
      fields.publisherUrl.value = video.publisher?.url ?? '';
      for (const rule of video.schedule ?? []) addRule(rules, rule);
    }
    const readSource = archiveEditor(form, video);
    form.querySelector('[data-add-rule]').addEventListener('click', () => {
      if (Object.keys(catalogue.periods).length) addRule(rules).focus();
    });
    form.addEventListener('submit', () => formAction(form, () => {
      const source = readSource();
      const { id } = source;
      const schedule = Array.from(rules.children, (rule) => ({
        period: rule.querySelector('select').value,
        days: [...rule.querySelectorAll('input:checked')].map(({ value }) => value),
      }));
      if (schedule.some(({ days }) => !days.length)) throw new Error('Seleciona pelo menos um dia em cada horário semanal.');
      const values = {
        ...video, ...source, title: fields.title.value.trim(), year: Number(fields.year.value), category: fields.category.value.trim(),
      };
      if (!source.source) {
        delete values.source;
        delete values.archiveItem;
        delete values.archiveFile;
      }
      const publisher = fields.publisher.value.trim();
      const publisherUrl = fields.publisherUrl.value.trim();
      const optional = {
        durationSeconds: Number(fields.duration.value),
        recordingType: fields.recordingType.value,
        series: fields.series.value.trim(),
        publisher: publisher || publisherUrl ? { ...video?.publisher, name: publisher, url: publisherUrl } : null,
        schedule: schedule.length ? schedule : null,
      };
      for (const [key, value] of Object.entries(optional)) {
        if (value) values[key] = value;
        else delete values[key];
      }
      change((next) => {
        const target = getChannel(next, channel.id);
        if (video) {
          const index = target.videos.findIndex((item) => item.id === video.id);
          target.videos[index] = values;
          for (const entry of target.broadcasts ?? []) {
            if (entry.videoId === video.id) entry.videoId = id;
          }
        } else {
          target.videos.push(values);
        }
      });
      if (!video) {
        $('#video-search').value = id;
        page = 1;
      }
    }));
    if (video) removeButton(form, `Remover “${video.title}” do rascunho?`, () => {
      if (channel.broadcasts?.some(({ videoId }) => videoId === video.id)) {
        throw new Error('Remove primeiro as emissões agendadas para este vídeo.');
      }
      change((next) => {
        const target = getChannel(next, channel.id);
        target.videos = target.videos.filter(({ id }) => id !== video.id);
      });
    });
    (video ? fields.title : fields.sourceUrl).focus();
  }

  function editBroadcast({ channelId, entry, videoId = entry?.videoId } = {}) {
    const form = showEditor('broadcast', entry ? 'Editar emissão' : 'Agendar emissão');
    const fields = form.elements;
    const info = form.querySelector('[data-broadcast-info]');
    const channels = catalogue.channels.filter(({ videos }) => videos.length);
    fields.channel.replaceChildren(...channels.map(channelOption));
    if (channels.some(({ id }) => id === channelId)) fields.channel.value = channelId;
    fields.startsAt.value = lisbonInput(entry?.startsAt ?? Math.ceil(Date.now() / 1_800_000) * 1_800_000);
    function updateInfo() {
      const video = getChannel(catalogue, fields.channel.value)?.videos.find(({ id }) => id === fields.video.value);
      info.textContent = !video ? 'Escolhe um vídeo para ver a hora de fim.'
        : !video.durationSeconds ? 'Preenche a duração deste vídeo no catálogo para o poderes agendar.'
          : `Duração: ${video.durationSeconds} segundos.`;
      if (video?.durationSeconds && fields.startsAt.value) {
        try {
          const end = Date.parse(fromLisbon(fields.startsAt.value)) + video.durationSeconds * 1_000;
          const format = end % 60_000 ? secondFormat : dateFormat;
          info.textContent = `Fim previsto em Lisboa: ${format.format(end)}.`;
        } catch (error) {
          info.textContent = error.message;
        }
      }
    }
    function updateOptions(selected = fields.video.value) {
      const search = normalise(fields.searchVideo.value);
      const videos = getChannel(catalogue, fields.channel.value)?.videos ?? [];
      const matches = videos.filter(({ id, title }) => normalise(`${title} ${id}`).includes(search));
      fields.video.replaceChildren(new Option(matches.length ? 'Escolhe um vídeo' : 'Nenhum resultado', ''),
        ...matches.map(({ id, title, durationSeconds }) => new Option(durationSeconds ? title : `${title} · sem duração`, id)));
      if (matches.some(({ id }) => id === selected)) fields.video.value = selected;
      updateInfo();
    }
    updateOptions(videoId);
    fields.channel.addEventListener('change', () => {
      fields.searchVideo.value = '';
      updateOptions('');
    });
    fields.searchVideo.addEventListener('input', () => updateOptions());
    fields.video.addEventListener('change', updateInfo);
    fields.startsAt.addEventListener('change', updateInfo);
    const remove = (next) => {
      const original = getChannel(next, channelId);
      original.broadcasts = original.broadcasts.filter(({ startsAt }) => startsAt !== entry.startsAt);
      if (!original.broadcasts.length) delete original.broadcasts;
    };
    form.addEventListener('submit', () => formAction(form, () => {
      const startsAt = fromLisbon(fields.startsAt.value);
      const videoId = fields.video.value;
      change((next) => {
        if (entry) remove(next);
        const target = getChannel(next, fields.channel.value);
        target.broadcasts ??= [];
        target.broadcasts.push({ ...entry, startsAt, videoId });
        target.broadcasts.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      });
    }));
    if (entry) removeButton(form, 'Remover esta emissão do rascunho?', () => change(remove));
    (videoId ? fields.startsAt : fields.channel).focus();
  }

  function showTab(id) {
    for (const tab of workspace.querySelectorAll('[data-tab]')) {
      const active = tab.dataset.tab === id;
      if (active) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
      document.getElementById(tab.dataset.tab).hidden = !active;
    }
  }

  for (const tab of workspace.querySelectorAll('[data-tab]')) tab.addEventListener('click', () => showTab(tab.dataset.tab));
  $('#new-channel').addEventListener('click', () => editChannel());
  $('#edit-channel').addEventListener('click', () => editChannel(getChannel(catalogue)));
  $('#new-video').addEventListener('click', () => editVideo(getChannel(catalogue)));
  $('#new-broadcast').addEventListener('click', () => editBroadcast({ channelId: $('#broadcast-filter').value || selectedChannel }));
  $('#video-search').addEventListener('input', () => { page = 1; renderVideos(); });
  $('#previous-page').addEventListener('click', () => { page -= 1; renderVideos(); });
  $('#next-page').addEventListener('click', () => { page += 1; renderVideos(); });
  $('#broadcast-filter').addEventListener('change', renderBroadcasts);
  $('#broadcast-date').addEventListener('change', renderBroadcasts);
  dialog.addEventListener('close', () => {
    const fallback = workspace.querySelector('[aria-current="true"]');
    (focusBeforeEditor?.isConnected ? focusBeforeEditor : fallback)?.focus();
  });

  $('#export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([serializeCatalogue(catalogue)], { type: 'application/json' }));
    const link = node('a');
    link.href = url;
    link.download = 'videos.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  });
  $('#import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async ({ target }) => {
    const [file] = target.files;
    target.value = '';
    if (!file || (dirty && !confirm('Substituir o rascunho atual pelo ficheiro importado?'))) return;
    workspace.inert = true;
    try {
      const imported = validateCatalogue(JSON.parse(await file.text()));
      catalogue = imported;
      dirty = true;
      persist();
      page = 1;
      $('#video-search').value = '';
      render();
      notify(saved ? 'Catálogo importado como rascunho.' : 'Catálogo importado em memória. Exporta-o antes de fechar a página.');
    } catch (error) {
      notify(`A importação falhou. ${error.message}`, 'error');
    } finally {
      workspace.inert = false;
    }
  });
  $('#discard').addEventListener('click', () => {
    if (!confirm('Voltar à versão que o site está a servir?')) return;
    catalogue = websiteCatalogue;
    baseVersion = websiteVersion;
    dirty = false;
    persist();
    page = 1;
    $('#video-search').value = '';
    render();
    notify('Versão do site carregada.');
  });
  publishForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!dirty) return;
    workspace.inert = true;
    notify('A publicar no principal e a sincronizar a main do portefólio…');
    try {
      const { version, commitUrl } = await publishCatalogue(baseVersion, catalogue);
      baseVersion = websiteVersion = version;
      websiteCatalogue = catalogue;
      dirty = false;
      persist();
      renderStatus();
      notify('As duas branches main têm o mesmo commit. O GitHub Pages ainda pode estar a atualizar o site principal.', 'success', commitUrl);
    } catch (error) {
      notify(`Publicação por concluir. ${error.message}`, 'error');
    } finally {
      workspace.inert = false;
    }
  });

  async function start() {
    try {
      const published = await getPublishedCatalogue();
      websiteCatalogue = published.catalogue;
      websiteVersion = published.version;
      catalogue = websiteCatalogue;
      baseVersion = websiteVersion;
      try {
        const draft = JSON.parse(localStorage.getItem(storageKey));
        if (draft) {
          const restored = validateCatalogue(draft.catalogue);
          if (draft.dirty) {
            const signature = await catalogueVersion(websiteCatalogue);
            catalogue = restored;
            baseVersion = draft.baseVersion === signature ? websiteVersion : draft.baseVersion;
            dirty = true;
            if (baseVersion !== websiteVersion) {
              notify('A main do principal mudou desde a base do rascunho. O painel confirma a versão no GitHub antes de publicar.', 'warning');
            }
          } else {
            persist();
          }
        }
      } catch {
        notify('Não foi possível ler o rascunho guardado neste navegador.', 'warning');
      }
      render();
      workspace.hidden = false;
    } catch (error) {
      $('#draft-state').textContent = 'Catálogo indisponível';
      notify(`Não foi possível abrir o catálogo. ${error.message}`, 'error');
    }
  }

  void start();
})();
