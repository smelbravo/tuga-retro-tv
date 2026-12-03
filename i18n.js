'use strict';

(() => {
  const messages = {
    watchOnTV: ['Ver na TV', 'Watch on TV'],
    browserTV: ['Smart TV ou Android TV', 'Smart TV or Android TV'],
    browserTVInstructions: ['Abre este endereço no navegador da TV e lê o código QR com o telemóvel.', 'Open this address in your TV browser and scan the QR code with your phone.'],
    openTVMode: ['Abrir o modo TV neste ecrã', 'Open TV mode on this screen'],
    castInstructions: ['No Chrome do computador, abre o modo TV e lê o QR com o telemóvel. Depois, no menu do Chrome, escolhe «Transmitir» e seleciona a tua TV.', 'On a computer, open TV mode in Chrome and scan the QR code with your phone. Then choose “Cast” in the Chrome menu and select your TV.'],
    castAndroid: ['No Android também podes transmitir o ecrã pela app Google Home.', 'On Android, you can also mirror your screen through the Google Home app.'],
    castHelp: ['Ajuda do Google Cast ↗', 'Google Cast help ↗'],
    phoneRemote: ['Comando no telemóvel', 'Phone remote'],
    pairQR: ['Código QR para abrir o comando', 'QR code to open the remote'],
    pairScan: ['Aponta a câmara do telemóvel para o código QR e abre a ligação.', 'Point your phone camera at the QR code and open the link.'],
    pairNetwork: ['Liga a TV e o telemóvel à mesma rede Wi-Fi.', 'Connect your TV and phone to the same Wi-Fi network.'],
    copyRemoteLink: ['Copiar ligação do comando', 'Copy remote link'],
    openRemote: ['Abrir comando ↗', 'Open remote ↗'],
    remoteLink: ['Ligação do comando', 'Remote link'],
    remoteLinkCopied: ['Ligação copiada.', 'Link copied.'],
    continueWatching: ['Continuar a ver', 'Continue watching'],
    disconnectRemote: ['Desligar comando', 'Disconnect remote'],
    remoteConnecting: ['A estabelecer ligação…', 'Connecting…'],
    remoteWaiting: ['À espera do telemóvel', 'Waiting for your phone'],
    remoteConnected: ['Comando ligado', 'Remote connected'],
    remoteDisconnected: ['A ligação à TV caiu. Tenta novamente.', 'The connection to the TV dropped. Try again.'],
    remoteEnded: ['Sessão terminada na TV. Lê o novo QR para voltar a ligar.', 'The session ended on the TV. Scan the new QR code to reconnect.'],
    remoteDetached: ['Comando desligado.', 'Remote disconnected.'],
    remoteBusy: ['Já há um comando ligado à TV.', 'A remote is already connected to the TV.'],
    remoteHostError: ['Não foi possível abrir a ligação. Confirma que a TV tem acesso à Internet e tenta novamente.', 'Could not open the connection. Check that the TV has Internet access and try again.'],
    remoteJoinError: ['Não foi possível ligar à TV. Confirma a rede Wi-Fi ou lê o QR que aparece na TV.', 'Could not connect to the TV. Check your Wi-Fi network or scan the QR code shown on the TV.'],
    remoteUnsupported: ['Este navegador não suporta a ligação ao comando.', 'This browser does not support connecting a remote.'],
    remoteMissing: ['Para usar o comando, abre «Ver na TV» no ecrã onde queres ver a emissão e lê o código QR com este telemóvel.', 'To use the remote, open “Watch on TV” on the screen you want to watch and scan its QR code with this phone.'],
    remoteStartOnTV: ['Carrega em «Iniciar emissão» no ecrã da TV.', 'Select “Start broadcast” on the TV screen.'],
    reloadPicture: ['Recarregar imagem', 'Reload picture'],
    homeTitle: ['Tuga Retro TV · A televisão portuguesa dos anos 90 e 2000', 'Tuga Retro TV · Portuguese television from the 1990s and 2000s'],
    homeDescription: ['Faz zapping pela televisão portuguesa dos anos 90 e 2000 na Tuga Retro TV. Escolhe entre Só TV ou Com comando.', 'Channel-surf through Portuguese television from the 1990s and 2000s. Choose TV only or With remote.'],
    tvTitle: ['Televisão · Tuga Retro TV', 'Television · Tuga Retro TV'],
    tvDescription: ['Liga a Tuga Retro TV e faz zapping pela televisão portuguesa dos anos 90 e 2000.', 'Turn on Tuga Retro TV and channel-surf through Portuguese television from the 1990s and 2000s.'],
    language: ['Idioma do site', 'Site language'],
    home: ['Início', 'Home'],
    brandHome: ['Tuga Retro TV, início', 'Tuga Retro TV, home'],
    navigation: ['Navegação principal', 'Main navigation'],
    help: ['Como funciona', 'How it works'],
    scheduleNav: ['Programação', 'Schedule'],
    scheduledBroadcasts: ['Emissões agendadas', 'Scheduled broadcasts'],
    scheduleTitle: ['Programação · Tuga Retro TV', 'Schedule · Tuga Retro TV'],
    scheduleDescription: ['Consulta a programação e as maratonas da Tuga Retro TV para os próximos sete dias.', 'See the next seven days of programmes and marathons on Tuga Retro TV.'],
    weeklySchedule: ['Grelha da semana', 'Weekly TV guide'],
    scheduleIntro: ['Próximos sete dias · Hora de Lisboa', 'Next seven days · Lisbon time'],
    watchLive: ['Ver em direto', 'Watch live'],
    loadingSchedule: ['A carregar a programação…', 'Loading the schedule…'],
    scheduleError: ['Não foi possível carregar a programação. Atualiza a página para tentar de novo.', 'The schedule could not load. Refresh the page to try again.'],
    scheduleDays: ['Dia da programação', 'Schedule day'],
    scheduleSlots: ['Hora da programação', 'Schedule time'],
    scheduleToday: ['Hoje, {date}', 'Today, {date}'],
    scheduleOvernight: ['Madrugada', 'Overnight'],
    scheduleMorning: ['Manhã', 'Morning'],
    scheduleAfternoon: ['Tarde', 'Afternoon'],
    scheduleEvening: ['Noite', 'Evening'],
    scheduleMarathon: ['Maratona', 'Marathon'],
    scheduleAllDay: ['Todo o dia', 'All day'],
    scheduleCompleteSeries: ['Série completa', 'Complete series'],
    scheduleTune: ['Sintonizar', 'Tune in'],
    scheduleTuneChannel: ['Sintonizar {channel}', 'Tune in to {channel}'],
    scheduleNote: ['Nos blocos regulares, os títulos são exemplos da programação em rotação.', 'Titles in regular time slots are examples from the programme rotation.'],
    support: ['Paga-me uma Imperial ou um Fino', 'Buy me a beer'],
    supportCompact: ['Apoiar', 'Support'],
    homeEra: ['ANOS 90 / ANOS 2000', 'THE 1990s / THE 2000s'],
    heroLead: ['A televisão portuguesa', 'Portuguese television'],
    heroEnd: ['de outros tempos.', 'from years gone by.'],
    heroSummary: ['Faz zapping por programas, desenhos animados, anúncios e música que passaram na televisão portuguesa.', 'Channel-surf through shows, cartoons, adverts and music from Portuguese television.'],
    chooseView: ['Escolher a vista da televisão', 'Choose a TV layout'],
    tvOnly: ['Só TV', 'TV only'],
    tvOnlyDetails: ['Televisão e botões na caixa', 'Television and cabinet controls'],
    withRemote: ['Com comando', 'With remote'],
    withRemoteDetails: ['Canais e modos de emissão à vista', 'Channels and viewing modes on hand'],
    guideTuneTitle: ['Liga e muda de canal', 'Turn it on and change channels'],
    guideTune: ['Usa CH+ e CH− ou as setas ↑ e ↓ para mudar de canal. Também podes escolher uma emissora no menu Canais.', 'Use CH+ and CH− or the ↑ and ↓ keys to change channels. You can also select a station in the Channels menu.'],
    guideModesTitle: ['Escolhe a programação', 'Choose what to watch'],
    guideModes: ['Em direto segue a grelha semanal à hora de Lisboa. Também podes escolher Clássico, Infantil ou Música.', 'Live follows the weekly schedule in Lisbon time. You can also choose Classic, Kids or Music.'],
    guideViewTitle: ['Muda de vista', 'Switch layouts'],
    guideView: ['Carrega em I ou abre Menu → Imagem e som para mostrar o comando ou voltar à vista Só TV.', 'Press I or open Menu → Picture and sound to show the remote or return to TV only.'],
    independent: ['Tuga Retro TV · Um projeto independente', 'Tuga Retro TV · An independent project'],
    sourceCode: ['Código no GitHub ↗', 'Source code on GitHub ↗'],
    fullscreen: ['Ecrã inteiro', 'Fullscreen'],
    exitFullscreen: ['Sair do ecrã inteiro', 'Exit fullscreen'],
    channelNavigation: ['Mudar de canal', 'Change channels'],
    tvEra: ['PORTUGAL · ANOS 90 E 2000', 'PORTUGAL · THE 1990s AND 2000s'],
    standby: ['Em espera', 'Standby'],
    powerOn: ['Ligar a televisão', 'Turn on the television'],
    powerOff: ['Desligar a televisão', 'Turn off the television'],
    powerOnShort: ['Ligar', 'On'],
    powerOffShort: ['Desligar', 'Off'],
    switchingOn: ['A ligar', 'Switching on'],
    switchingOff: ['A desligar', 'Switching off'],
    retry: ['Tentar novamente', 'Try again'],
    menu: ['Menu', 'Menu'],
    backMenu: ['Voltar ao menu', 'Back to menu'],
    closeMenu: ['Fechar o menu', 'Close menu'],
    channels: ['Canais', 'Channels'],
    availableChannels: ['{count} disponíveis', '{count} available'],
    mode: ['Modo de emissão', 'Viewing mode'],
    modes: ['Modos de emissão', 'Viewing modes'],
    decade: ['Década', 'Decade'],
    videoDecade: ['Década dos vídeos', 'Video decade'],
    decade90: ['Anos 90', '1990s'],
    decade2000: ['Anos 2000', '2000s'],
    decadeReset: ['Carrega novamente na década selecionada para voltar a todas.', 'Select the active decade again to return to all years.'],
    settings: ['Imagem e som', 'Picture and sound'],
    about: ['Informações', 'About'],
    retro: ['Filtro retro', 'Retro filter'],
    clock: ['Relógio', 'Clock'],
    clockLabel: ['Hora de Portugal continental', 'Time in mainland Portugal'],
    mute: ['Silenciar', 'Mute'],
    unmute: ['Repor o som', 'Unmute'],
    muted: ['SEM SOM', 'MUTED'],
    volumeMeter: ['VOLUME {level}', 'VOLUME {level}'],
    remoteView: ['Vista com comando', 'View with remote'],
    sleepTimer: ['Temporizador de sono', 'Sleep timer'],
    disabled: ['Desligado', 'Off'],
    minutes15: ['15 minutos', '15 minutes'],
    minutes30: ['30 minutos', '30 minutes'],
    minutes60: ['60 minutos', '60 minutes'],
    minutes90: ['90 minutos', '90 minutes'],
    sleepCountdown: ['Sono {time}', 'Sleep {time}'],
    credits: ['Créditos', 'Credits'],
    suggestVideo: ['Sugerir um vídeo ↗', 'Suggest a video ↗'],
    reportVideo: ['Comunicar um problema ↗', 'Report a problem ↗'],
    selectedChannel: ['Canal selecionado', 'Selected channel'],
    startBroadcast: ['Iniciar emissão', 'Start broadcast'],
    controls: ['Controlos da televisão', 'TV controls'],
    lowerVolume: ['Baixar o volume', 'Decrease volume'],
    raiseVolume: ['Aumentar o volume', 'Increase volume'],
    channelMark: ['CANAL', 'CHANNEL'],
    previousChannel: ['Canal anterior', 'Previous channel'],
    nextChannel: ['Canal seguinte', 'Next channel'],
    remote: ['Comando', 'Remote'],
    viewOptions: ['Opções de visualização', 'Viewing options'],
    volume: ['Volume', 'Volume'],
    currentVolume: ['Volume atual', 'Current volume'],
    close: ['Fechar', 'Close'],
    helpControls: ['Usa CH+ e CH− para mudar de canal. Se só houver um canal disponível no modo ativo, os botões mudam de vídeo. Também podes escolher uma emissora em Menu → Canais ou no comando lateral.', 'Use CH+ and CH− to change channels. If there is only one channel available in the active mode, those buttons change videos. You can also select a station under Menu → Channels or on the side remote.'],
    helpGestures: ['Faz duplo clique ou dá dois toques no ecrã para entrar em ecrã inteiro. Também podes carregar em ⛶. Desliza no ecrã, na moldura ou na faixa de estado para mudar de canal.', 'Double-click or double-tap the screen to enter fullscreen. You can also press ⛶. Swipe on the screen, the frame or the status strip to change channels.'],
    helpView: ['Podes alternar entre Só TV e Com comando no Menu, em Imagem e som.', 'Switch between TV only and With remote in Menu → Picture and sound.'],
    helpSchedule: ['O modo Em direto segue uma grelha simulada à hora de Portugal continental. Se o navegador bloquear a reprodução automática, carrega em «Iniciar emissão».', 'Live follows a simulated schedule in mainland Portugal time. If your browser blocks autoplay, select “Start broadcast”.'],
    watchCurrent: ['Ver no YouTube ↗', 'Watch on YouTube ↗'],
    watchArchive: ['Ver no Internet Archive ↗', 'Watch on Internet Archive ↗'],
    shortcutChannel: ['Mudar de canal', 'Change channels'],
    shortcutVolume: ['Ajustar o volume', 'Adjust volume'],
    space: ['Espaço', 'Space'],
    shortcutPower: ['Ligar ou desligar', 'Turn on or off'],
    shortcutMute: ['Silenciar ou repor o som', 'Mute or unmute'],
    shortcutFullscreen: ['Alternar o ecrã inteiro', 'Toggle fullscreen'],
    shortcutRetro: ['Alternar o filtro retro', 'Toggle the retro filter'],
    shortcutView: ['Alternar entre Só TV e Com comando', 'Switch between TV only and With remote'],
    shortcutMenu: ['Abrir o menu', 'Open the menu'],
    inspiredBy: ['é um projeto independente inspirado em', 'is an independent project inspired by'],
    and: ['e', 'and'],
    thanks: ['Obrigado a quem partilha estes vídeos de arquivo e videoclipes no YouTube e no Internet Archive.', 'Thanks to everyone who shares these archive clips and music videos on YouTube and the Internet Archive.'],
    rights: ['Os vídeos são reproduzidos a partir do YouTube e do Internet Archive. Os direitos sobre os conteúdos e as marcas pertencem aos respetivos titulares.', 'Videos play from YouTube and the Internet Archive. The content and trademarks belong to their respective owners.'],
    javascript: ['Ativa o JavaScript para sintonizar a Tuga Retro TV.', 'Enable JavaScript to tune in to Tuga Retro TV.'],
    noSignal: ['Sem sinal', 'No signal'],
    noSchedule: ['Sem programação a esta hora.', 'Nothing is scheduled for this time.'],
    noModeVideos: ['Este modo não tem vídeos disponíveis.', 'There are no videos available in this mode.'],
    noDecadeVideos: ['Sem vídeos dessa década disponíveis neste modo.', 'No videos from this decade are available in this mode.'],
    noProgramme: ['Não foi possível carregar a programação.', 'The programme schedule could not load.'],
    tuning: ['A sintonizar…', 'Tuning…'],
    loading: ['A carregar', 'Loading'],
    nextVideo: ['Vídeo seguinte', 'Next video'],
    programmeEnded: ['A programação deste canal terminou.', 'This channel’s programme has ended.'],
    youtubeUnavailable: ['Não foi possível ligar ao leitor do YouTube.', 'Could not connect to the YouTube player.'],
    archiveUnavailable: ['Não foi possível reproduzir o vídeo do Internet Archive.', 'Could not play the Internet Archive video.'],
    noChannelVideos: ['Os vídeos deste canal estão indisponíveis. Experimenta outro canal.', 'The videos on this channel are unavailable. Try another channel.'],
    youtubeReferrer: ['O YouTube não reconheceu este site. Abre-o através de um servidor HTTP.', 'YouTube did not recognise this site. Open it through an HTTP server.'],
    noCatalog: ['Não foi possível carregar o catálogo de canais.', 'The channel catalogue could not load.'],
    catalogError: ['Não foi possível carregar o catálogo. Abre o site através de um servidor HTTP.', 'The catalogue could not load. Open the site through an HTTP server.'],
    suggestTitle: ['Sugestão de vídeo', 'Video suggestion'],
    suggestBody: ['Ligação do YouTube ou do Internet Archive: \nEmissora e ano (se souberes): \n', 'YouTube or Internet Archive link: \nBroadcaster and year (if known): \n'],
    reportTitle: ['Problema com {title}', 'Problem with {title}'],
    reportGeneric: ['Problema com um vídeo', 'Problem with a video'],
    reportDetails: ['Vídeo: {title}\nLigação: {url}\nCanal: {channel}\n', 'Video: {title}\nLink: {url}\nChannel: {channel}\n'],
    reportEmpty: ['Ligação do vídeo: \nCanal: \n', 'Video link: \nChannel: \n'],
    reportQuestion: ['O que aconteceu? \n', 'What happened? \n'],
  };
  const storageKey = 'tuga-retro-tv-language';
  const listeners = new Set();
  let language = 'pt-PT';
  try {
    if (localStorage.getItem(storageKey) === 'en') language = 'en';
  } catch {
    // A interface continua disponível sem armazenamento local.
  }

  function t(key, values = {}) {
    if (!key) return '';
    const message = messages[key]?.[language === 'en' ? 1 : 0] ?? key;
    return message.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
  }

  function render() {
    document.documentElement.lang = language;
    for (const element of document.querySelectorAll('[data-i18n]')) {
      element.textContent = t(element.dataset.i18n);
    }
    for (const [suffix, attribute] of [['label', 'aria-label'], ['title', 'title'], ['content', 'content']]) {
      for (const element of document.querySelectorAll(`[data-i18n-${suffix}]`)) {
        element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${suffix}`)));
      }
    }
    for (const select of document.querySelectorAll('[data-language]')) select.value = language;
  }

  for (const select of document.querySelectorAll('[data-language]')) {
    select.addEventListener('change', () => {
      language = select.value === 'en' ? 'en' : 'pt-PT';
      try {
        localStorage.setItem(storageKey, language);
      } catch {
        // A mudança continua a aplicar-se à página aberta.
      }
      render();
      for (const listener of listeners) listener();
    });
  }

  window.retroLocale = {
    t,
    get language() { return language; },
    subscribe(listener) { listeners.add(listener); },
  };
  render();
})();
