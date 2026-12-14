[🇬🇧 English](#english) | [🇵🇹 Português](#português)

## English

# Tuga Retro TV

Tuga Retro TV is a browser-based simulation of Portuguese television from the 1990s and 2000s. A CRT set with physical-style buttons and an on-screen menu lets viewers channel-surf through programmes, cartoons, adverts, title sequences and music videos in European Portuguese. The catalogue includes RTP1, RTP2, SIC, TVI, Canal Panda, Disney Channel, Panda Biggs and Jim Jam, alongside themed channels for cartoons, animated films, youth series and Portuguese music inspired by MTV Portugal.

### Features

- 4:3 CRT frame with curved glass, power animations, scanlines, static between channels and a no-signal screen.
- Cabinet buttons and an on-screen menu for channels, modes and settings. The volume has a green segmented display.
- A landing page with a guide and two viewing layouts. **Só TV** shows the set and its cabinet buttons. **Com comando** adds a remote, direct channel selection and viewing modes. Press **I** to switch layouts during playback.
- **Watch on TV** shows a QR code to pair your phone. Use the phone remote to control power, channels, viewing modes and volume, reload the picture, or switch to fullscreen. On a Chromecast, cast the Chrome tab from a computer and use the same phone remote.
- Mute, double-click fullscreen on the cabinet, an optional Lisbon clock and a sleep timer.
- Four viewing modes. **Classic** shuffles the catalogue. **Live** follows a simulated weekly schedule in mainland Portugal time. **Kids** filters for cartoons and children's programmes. **Music** filters for music videos.
- The **90** and **2000** buttons under the TV and in **Menu → Viewing modes** filter the active mode by the video's catalogue year. Select the active decade again to see all years.
- **Recordings** opens a VHS-style library. Search by title, filter by type and channel, and play a result on the TV. CH− and CH+ move through the series in episode order, or through the filtered results for a standalone video. **Watch on TV** can open the selected recording in TV mode.
- In **Live**, Canal Panda airs Nutri Ventures on Fridays, Oliver e Benji and Road to 2002 on Saturdays, and all 52 Portuguese-dubbed episodes of MegaMan NT Warrior on Sundays. The longer Oliver e Benji marathon carries on across successive Saturdays.
- Desenhos Animados airs all 26 episodes of Conan, o Rapaz do Futuro on Fridays, the available episodes of Homem-Aranha (1994) on Saturdays and all 26 episodes of Dartacão on Sundays.
- Code Lyoko's prologue and first three seasons air on Mondays on Canal Panda. Disney Channel airs the first and third seasons of Par de Reis on Saturdays and Sundays respectively. Jim Jam airs the complete 18th season of Thomas e os Seus Amigos on Sundays.
- The **Schedule** link on the home page opens a separate guide to the next seven days of programming in Lisbon time. Select a day and time slot to see the stations, examples from the regular rotation, and any marathons. The current slot links directly to each station in Live mode.
- Tuning joins the programme in progress. The TV skips failed embeds and tunes to the next channel with programming when the current channel’s regular queue ends.
- European Portuguese and English interfaces. Choose a language on the home page or in **Menu → Picture and sound**. The video catalogue stays in Portuguese.
- **CH+**, **CH−**, the up and down arrow keys, and swiping on the screen, frame or status strip change channels within the active mode. If only one channel is available, the same controls change videos. Select a station directly under **Channels**. Open **Menu → About** to watch the current video on YouTube or the Internet Archive.
- Video suggestions and fault reports open pre-filled drafts in GitHub Issues.

### Technology

HTML, CSS, vanilla JavaScript and a JSON catalogue. The TV uses the official YouTube IFrame Player API and plays public Internet Archive MP4s using HTML video. Runs on a static host with no build step. The phone remote uses WebRTC data channels and PeerJS Cloud for signaling. [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference) · [Internet Archive API](https://archive.org/developers/md-read.html) · [PeerJS Cloud](https://peerjs.com/server/cloud)

### Screenshots

<!-- Add desktop and mobile screenshots here. -->

### Online demo

[Open Tuga Retro TV on GitHub Pages](https://tugaretrotv.github.io/)

### Run locally

1. Open the project directory in a terminal. To obtain a copy from GitHub, run `git clone https://github.com/tugaretrotv/tugaretrotv.github.io.git tuga-retro-tv` and then `cd tuga-retro-tv`.
2. Start a local HTTP server with `python -m http.server 8000 --bind 127.0.0.1`. If your Python command is `python3` or `py`, use that in place of `python`.
3. Open [http://localhost:8000](http://localhost:8000). An internet connection is required for playback.

**Android TV test (this branch):** If you don't already have `fix/android-tv-layout` checked out, use `git clone --depth 1 --branch fix/android-tv-layout https://github.com/smelbravo/tuga-retro-tv.git tuga-retro-tv-box-test` instead of the clone command above, then `cd tuga-retro-tv-box-test`. Run `python -m http.server 8000 --bind 0.0.0.0` on a trusted local network. On the TV, open `http://<computer-local-IP>:8000/tv/`. The redirect should include `tv-layout=1`. Use the arrow buttons to move focus, OK to select and Back to leave a menu if the browser forwards it. A browser that does not identify itself as a TV can use **Android TV mode** on the home page. The phone remote is optional. Do not expose the test server to the Internet; stop it with Ctrl+C.

### Manage the catalogue on your computer

On Windows, double-click **Abrir painel.cmd** in the `_admin` folder. You can also run `python _admin/abrir.py` from the project directory. The launcher opens the panel using a private link for this session. Close the launcher window to end that session. GitHub Pages excludes the panel from the public site.

For the Windows desktop app, double-click **Abrir app.cmd** in the same folder. It opens its own window and requires Python 3.11 or newer with Tkinter, plus Git. The app and browser panel use the same published catalogue and keep local drafts separately. You can use JSON export and import to move a draft between them.

Select a channel to add a YouTube or Internet Archive video. In either admin panel, paste an Internet Archive item or MP4 link and select **Consultar Internet Archive**. Choose the file and review the title, year, duration and creator filled in when the item provides them. The menu builds its credits from the published catalogue and uses the original video link when no credit has been entered. **Programação** lets you set up a one-off broadcast on a channel. Enter the start time in mainland Portugal time and set the video's duration in the catalogue. The programme takes precedence over the channel’s rotation and marathons while it runs.

In the browser admin panel, open **Verificação** to check YouTube and Internet Archive references in the open catalogue or draft. Filter by channel or source to narrow the check. The report flags references to review and queries the panel could not complete. Open a result's source or edit its catalogue entry from the report.

The panel loads the catalogue from `main` in [the main repository](https://github.com/tugaretrotv/tugaretrotv.github.io) and saves drafts in the current browser. In **Publicação**, export `videos.json` or publish using your existing Git sign-in with write access to both repositories. The panel checks the source version and pushes the same commit to both `main` branches. It runs Git in a temporary checkout. Pull from the main repository to bring a local copy up to date.

### Edit the catalogue manually

Edit [videos.json](videos.json). The catalogue order sets the zapping order.

- **Channel.** Add an object to `channels` with a unique `id`, a display `number`, a `name` and a `videos` array.
- **Video.** Add an object to the channel's `videos` array with the 11-character YouTube `id`, `title`, `year` and `category`. Use the original release year or the premiere year for episodes grouped by series. Check for existing IDs and other uploads of the same episode or opening. Choose versions with European Portuguese audio and embedding enabled. Add `publisher.name` and `publisher.url` to list the uploader in the credits. The optional `durationSeconds` field lets the TV start at the tuning point immediately.
- **Internet Archive video.** Set `source` to `"archive"`, `archiveItem` to the item identifier and `archiveFile` to the exact public MP4 filename. Set `id` to `archive:<item>/<file>` using the unencoded values. Include the same title, year, category, duration and credit fields as for a YouTube video.
- **Schedule.** Add one or more `schedule` entries with a `period` defined in `periods` and `days` chosen from `seg`, `ter`, `qua`, `qui`, `sex`, `sab` and `dom` (Monday to Sunday). Periods are pairs of minutes since midnight, with an inclusive start and an exclusive end. For example, `[360, 720]` means 06:00–12:00. A period that crosses midnight belongs to the day it starts. Videos without a schedule can play in the other modes.
- **Marathon.** Add an entry to the channel's `marathons` array with the weekday in `day`, the matching first broadcast date in `startDate` (YYYY-MM-DD), and an ordered list of series IDs in `series`. An optional `title` appears in the guide and both admin panels. On that weekday, the marathon takes over the channel in Live from midnight. Give each episode a matching `series` ID and its `durationSeconds`, then put episodes in order in `videos`. A marathon longer than 24 hours resumes at the next episode or point in the same episode on the following week's broadcast day.
- **Mode.** Add an object to `modes` with a unique `id` and a Portuguese `label`. Add `labelEn` for the English interface. Set `categories` to filter the catalogue and `schedule: true` to apply the timetable. The first entry is the default mode.

For example, this RTP1 entry plays on Monday and Tuesday mornings in Live mode.

```json
{
  "id": "squdOvGrx-I",
  "title": "Telejornal — Genérico e tema",
  "year": 1990,
  "category": "generico",
  "schedule": [{ "days": ["seg", "ter"], "period": "manha" }]
}
```

### Publish for free on GitHub Pages

The project deploys from `main` in `tugaretrotv/tugaretrotv.github.io`. The [portfolio repository](https://github.com/smelbravo/tuga-retro-tv) shares the same `main` commits. Its Pages deployment is disabled.

To publish your own copy:

1. Create an empty public repository named `tuga-retro-tv` on GitHub. Leave the README, licence and gitignore options unselected. [Create a repository](https://github.com/new)
2. From the project folder, run the commands below and replace `YOUR-USERNAME` with your GitHub username. If a command says your repository already has an `origin`, use `git remote set-url origin <new-url>` instead of adding it again. If the files are already committed, skip the commit step.

   ```console
   git init -b main
   git add index.html programacao.html tv.html comando.html tv/ *.css *.js videos.json sala-retro.webp favicon.png fonts/ vendor/ README.md _config.yml _admin/
   git commit -m "Build Tuga Retro TV"
   git remote add origin https://github.com/YOUR-USERNAME/tuga-retro-tv.git
   git push -u origin main
   ```

3. Open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/(root)**, and click **Save**. [GitHub Pages publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
4. Once the deployment succeeds, open the URL shown in **Settings → Pages**. Update the demo and clone links in both README sections and the `repository` URL in `videos.json` if you publish under another account. Ensure **Issues** is enabled in the repository settings for the two feedback links.

### Credits

Tuga Retro TV draws inspiration from MyRetroTVs and TV90. Thanks to the artists, archives and YouTube channels that make the featured material available. The site lists uploaders from the catalogue in its **Créditos** section. [MyRetroTVs](https://www.myretrotvs.com/) · [TV90](https://tv90.com.br/)

VT323 and Barlow Condensed are served with the site under the SIL Open Font License. [VT323 licence](fonts/vt323-OFL.txt) · [Barlow Condensed licence](fonts/barlow-condensed-OFL.txt)

### Legal notice

Tuga Retro TV is an independent project. Videos play directly from YouTube and the Internet Archive. Rights to the videos, programmes and trademarks belong to their respective owners. Availability depends on the uploader and hosting service. Use **Reportar vídeo** on the site to flag a problem. [YouTube Terms of Service](https://www.youtube.com/t/terms) · [Internet Archive rights guidance](https://help.archive.org/help/rights/)

---

## Português

# Tuga Retro TV

A Tuga Retro TV é uma simulação da televisão portuguesa dos anos 90 e 2000 que funciona no navegador. Uma televisão CRT com botões na caixa e um menu no ecrã permite fazer zapping por programas, desenhos animados, anúncios, genéricos e videoclipes em português de Portugal. O catálogo inclui RTP1, RTP2, SIC, TVI, Canal Panda, Disney Channel, Panda Biggs e Jim Jam, além de canais temáticos de desenhos animados, filmes animados, séries juvenis e música portuguesa inspirada na MTV Portugal.

### Funcionalidades

- Moldura CRT 4:3 com vidro curvo, animações de ligar e desligar, linhas de varrimento, estática entre canais e ecrã sem sinal.
- Botões na caixa e menu no ecrã para canais, modos e definições. O volume tem um indicador verde segmentado.
- Página de entrada com um guia e duas vistas. **Só TV** mostra a televisão e os botões da caixa. **Com comando** acrescenta um comando, seleção direta de canais e modos de emissão. Carrega em **I** para mudar de vista durante a emissão.
- **Ver na TV** mostra um código QR para ligar o telemóvel. Usa o comando para ligar ou desligar a emissão, mudar de canal ou de modo, ajustar o volume, recarregar a imagem ou passar para ecrã inteiro. Para Chromecast, transmite o separador do Chrome a partir de um computador e usa o mesmo comando.
- Opção de silenciar, duplo clique na moldura para abrir o ecrã inteiro, relógio de Lisboa opcional e temporizador de sono.
- Quatro modos de emissão. O **Clássico** baralha o catálogo. O modo **Em direto** segue uma grelha semanal simulada à hora de Portugal continental. O modo **Infantil** filtra desenhos animados e programas infantis. O modo **Música** filtra videoclipes.
- Os botões **90** e **2000** na base da TV e em **Menu → Modos de emissão** filtram o modo ativo pelo ano do vídeo no catálogo. Carrega novamente na década selecionada para voltar a todos os anos.
- **Gravações** abre uma coleção de cassetes VHS. Pesquisa por título, filtra por tipo e canal e reproduz um resultado na TV. CH− e CH+ percorrem os episódios da série por ordem ou os resultados filtrados para um vídeo avulso. Em **Ver na TV**, podes abrir a mesma gravação no modo TV.
- No modo **Em direto**, o Canal Panda passa Nutri Ventures às sextas-feiras, Oliver e Benji e Road to 2002 aos sábados e os 52 episódios de MegaMan NT Warrior em português aos domingos. A maratona mais longa, de Oliver e Benji, continua nos sábados seguintes.
- O canal Desenhos Animados passa os 26 episódios de Conan, o Rapaz do Futuro às sextas-feiras, os episódios disponíveis de Homem-Aranha (1994) aos sábados e os 26 episódios de Dartacão aos domingos.
- O prólogo e as primeiras três temporadas de Code Lyoko passam às segundas-feiras no Canal Panda. O Disney Channel passa a primeira temporada de Par de Reis aos sábados e a terceira aos domingos. Aos domingos, o Jim Jam passa a temporada 18 completa de Thomas e os Seus Amigos.
- A ligação **Programação** na página inicial abre uma grelha dos próximos sete dias à hora de Lisboa. Escolhe um dia e um horário para ver os canais, exemplos da programação regular e as maratonas. O horário atual permite sintonizar diretamente cada estação em Em direto.
- Ao sintonizar, apanhas a emissão em curso. A televisão salta as incorporações que falham e sintoniza o canal seguinte com programação quando termina a fila regular do canal atual.
- Interface em português de Portugal e inglês. Escolhe o idioma na página inicial ou em **Menu → Imagem e som**. O catálogo de vídeos fica em português.
- Usa **CH+**, **CH−**, as setas para cima e para baixo ou desliza no ecrã, na moldura ou na faixa de estado para mudar de canal no modo ativo. Se só houver um canal disponível, os mesmos controlos mudam de vídeo. Escolhe uma emissora diretamente em **Canais**. Abre **Menu → Informações** para veres o vídeo atual no YouTube ou no Internet Archive.
- As sugestões de vídeos e os relatos de problemas abrem rascunhos pré-preenchidos no GitHub Issues.

### Tecnologias

HTML, CSS, JavaScript simples e um catálogo JSON. A TV usa a API oficial YouTube IFrame Player e reproduz os MP4 públicos do Internet Archive com o leitor de vídeo HTML. Funciona em alojamento estático, sem compilação. O comando usa canais de dados WebRTC e o PeerJS Cloud para estabelecer a ligação. [API YouTube IFrame](https://developers.google.com/youtube/iframe_api_reference) · [API do Internet Archive](https://archive.org/developers/md-read.html) · [PeerJS Cloud](https://peerjs.com/server/cloud)

### Capturas de ecrã

<!-- Adicionar aqui capturas das versões para computador e telemóvel. -->

### Demo online

[Abrir a Tuga Retro TV no GitHub Pages](https://tugaretrotv.github.io/)

### Correr localmente

1. Abre a pasta do projeto num terminal. Para obteres uma cópia a partir do GitHub, corre `git clone https://github.com/tugaretrotv/tugaretrotv.github.io.git tuga-retro-tv` e depois `cd tuga-retro-tv`.
2. Inicia um servidor HTTP local com `python -m http.server 8000 --bind 127.0.0.1`. Se o teu comando do Python for `python3` ou `py`, usa-o no lugar de `python`.
3. Abre [http://localhost:8000](http://localhost:8000). A reprodução de vídeos precisa de uma ligação à Internet.

**Teste em Android TV (nesta branch):** Se ainda não tens a branch `fix/android-tv-layout` selecionada, usa `git clone --depth 1 --branch fix/android-tv-layout https://github.com/smelbravo/tuga-retro-tv.git tuga-retro-tv-box-test` em vez do comando de clone acima e depois `cd tuga-retro-tv-box-test`. Numa rede local de confiança, corre `python -m http.server 8000 --bind 0.0.0.0` no computador. Na box abre `http://<IP-local-do-PC>:8000/tv/`. O redirecionamento deve incluir `tv-layout=1`. Usa as setas para mudar o foco, OK para escolher e Voltar para fechar menus se o navegador enviar essa tecla ao site. Se o navegador não se identificar como TV, usa **Modo Android TV** na página inicial. O comando no telemóvel é opcional. Não exponhas o servidor à Internet e termina-o com Ctrl+C.

### Gerir o catálogo no teu computador

No Windows, abre **Abrir painel.cmd** na pasta `_admin` com um duplo clique. Também podes correr `python _admin/abrir.py` na pasta do projeto. O lançador abre o painel com uma ligação privada para essa sessão. Fecha a janela do lançador para terminares a sessão. O GitHub Pages exclui o painel do site público.

Para usar a aplicação de secretária no Windows, abre **Abrir app.cmd** na mesma pasta. Abre numa janela própria e usa Python 3.11 ou superior com Tkinter, além do Git. A aplicação e o painel no navegador leem o mesmo catálogo publicado e guardam os rascunhos em separado. Podes usar a exportação e a importação de JSON para passar um rascunho entre os dois.

Escolhe um canal para adicionar um vídeo do YouTube ou do Internet Archive. Em qualquer um dos painéis, cola a ligação do item ou do MP4 e carrega em **Consultar Internet Archive**. Escolhe o ficheiro e revê o título, o ano, a duração e o autor quando vierem nos metadados. O menu gera os créditos a partir do catálogo publicado e usa a ligação original do vídeo quando ainda não foi indicado um crédito. Em **Programação**, podes marcar uma emissão pontual. Indica a hora de início em Portugal continental e preenche a duração do vídeo no catálogo. A emissão tem prioridade sobre a rotação e as maratonas enquanto estiver no ar.

No painel do navegador, abre **Verificação** para consultar as referências do YouTube e do Internet Archive no catálogo ou rascunho aberto. Podes limitar a verificação por canal ou origem. O relatório indica as entradas a rever e as consultas inconclusivas, com acesso à origem e ao editor da entrada.

O painel carrega o catálogo da `main` do [repositório principal](https://github.com/tugaretrotv/tugaretrotv.github.io) e guarda os rascunhos no navegador atual. Em **Publicação**, podes exportar o `videos.json` ou publicar com a tua sessão Git, desde que tenha acesso de escrita aos dois repositórios. O painel confirma a versão do catálogo e envia o mesmo commit para as duas branches `main`. As operações Git correm numa cópia temporária. Para atualizares a tua cópia local, faz pull a partir do principal.

### Editar o catálogo manualmente

Edita o ficheiro [videos.json](videos.json). A ordem do catálogo define a ordem do zapping.

- **Canal.** Acrescenta um objeto a `channels` com um `id` único, um número de apresentação em `number`, um nome em `name` e uma lista `videos`.
- **Vídeo.** Acrescenta um objeto à lista `videos` do canal com o `id` de 11 caracteres do YouTube, o título em `title`, o ano em `year` e a categoria em `category`. Usa o ano de lançamento original ou o de estreia para episódios agrupados por série. Verifica se o ID, o episódio ou o genérico já está no catálogo. Escolhe versões com áudio em português de Portugal e incorporação autorizada. Preenche `publisher.name` e `publisher.url` para identificar nos créditos o canal que publicou o vídeo. O campo opcional `durationSeconds` permite arrancar logo no ponto de sintonização.
- **Vídeo do Internet Archive.** Usa `"archive"` em `source`, o identificador do item em `archiveItem` e o nome exato do MP4 público em `archiveFile`. Preenche `id` com `archive:<item>/<file>` sem codificar os valores. Usa os mesmos campos de título, ano, categoria, duração e créditos que num vídeo do YouTube.
- **Grelha.** Acrescenta uma ou mais entradas a `schedule` com um `period` definido em `periods` e escolhe os `days` entre `seg`, `ter`, `qua`, `qui`, `sex`, `sab` e `dom`. Cada período é um par de valores em minutos desde a meia-noite, com início incluído e fim excluído. Por exemplo, `[360, 720]` corresponde a 06:00–12:00. Um período que atravessa a meia-noite pertence ao dia em que começa. Os vídeos sem grelha podem ser reproduzidos nos outros modos.
- **Maratona.** Acrescenta uma entrada a `marathons` no canal com o dia da semana em `day`, a data da primeira emissão nesse dia em `startDate` (AAAA-MM-DD) e a lista ordenada de IDs das séries em `series`. O campo opcional `title` aparece na grelha e nos dois painéis. Nesse dia da semana, a maratona ocupa o canal em Em direto a partir da meia-noite. Dá a cada episódio o ID da série em `series` e a duração em `durationSeconds`, e ordena os episódios em `videos`. Se a maratona durar mais de 24 horas, retoma no episódio seguinte ou no mesmo ponto do episódio na emissão da semana seguinte.
- **Modo.** Acrescenta um objeto a `modes` com um `id` único e um nome em português em `label`. Acrescenta `labelEn` para a interface em inglês. Preenche `categories` para filtrar o catálogo e usa `schedule: true` para aplicar a grelha. A primeira entrada é o modo predefinido.

Por exemplo, esta entrada da RTP1 dá às segundas e terças de manhã no modo Em direto.

```json
{
  "id": "squdOvGrx-I",
  "title": "Telejornal — Genérico e tema",
  "year": 1990,
  "category": "generico",
  "schedule": [{ "days": ["seg", "ter"], "period": "manha" }]
}
```

### Publicar gratuitamente no GitHub Pages

O site é publicado a partir da `main` de `tugaretrotv/tugaretrotv.github.io`. O [repositório de portefólio](https://github.com/smelbravo/tuga-retro-tv) recebe os mesmos commits na `main` e tem o Pages desativado.

Para publicares uma cópia tua:

1. Cria no GitHub um repositório público vazio com o nome `tuga-retro-tv`. Deixa por selecionar as opções de README, licença e gitignore. [Criar um repositório](https://github.com/new)
2. Na pasta do projeto, corre os comandos abaixo e substitui `YOUR-USERNAME` pelo teu nome de utilizador do GitHub. Se um comando indicar que já existe um `origin`, usa `git remote set-url origin <novo-url>` em vez de o adicionar novamente. Se os ficheiros já estiverem num commit, salta esse passo.

   ```console
   git init -b main
   git add index.html programacao.html tv.html comando.html tv/ *.css *.js videos.json sala-retro.webp favicon.png fonts/ vendor/ README.md _config.yml _admin/
   git commit -m "Build Tuga Retro TV"
   git remote add origin https://github.com/YOUR-USERNAME/tuga-retro-tv.git
   git push -u origin main
   ```

3. Abre **Settings → Pages**. Em **Build and deployment**, escolhe **Deploy from a branch**, seleciona **main** e **/(root)** e clica em **Save**. [Guia de publicação do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
4. Quando a publicação terminar, abre o endereço indicado em **Settings → Pages**. Se publicares noutra conta, atualiza as ligações da demo e do clone nas duas versões deste README e o endereço `repository` em `videos.json`. Confirma que **Issues** está ativo nas definições do repositório para que as duas ligações de contacto funcionem.

### Créditos

A Tuga Retro TV inspira-se no MyRetroTVs e no TV90. Obrigado aos artistas, arquivos e canais do YouTube que disponibilizam estes conteúdos. A secção **Créditos** do site lista os canais identificados no catálogo. [MyRetroTVs](https://www.myretrotvs.com/) · [TV90](https://tv90.com.br/)

As fontes VT323 e Barlow Condensed são servidas com o site ao abrigo da SIL Open Font License. [Licença da VT323](fonts/vt323-OFL.txt) · [Licença da Barlow Condensed](fonts/barlow-condensed-OFL.txt)

### Aviso legal

A Tuga Retro TV é um projeto independente. Os vídeos são reproduzidos diretamente a partir do YouTube e do Internet Archive. Os direitos sobre os vídeos, programas e marcas pertencem aos respetivos titulares. A disponibilidade depende de quem publicou o vídeo e do serviço que o aloja. Usa **Reportar vídeo** no site para assinalar um problema. [Termos de Serviço do YouTube](https://www.youtube.com/t/terms) · [Guia de direitos do Internet Archive](https://help.archive.org/help/rights/)
