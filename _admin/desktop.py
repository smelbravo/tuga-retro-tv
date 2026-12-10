"""Aplicação de secretária para gerir a Tuga Retro TV."""

import json
import os
import tkinter as tk
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from tkinter import filedialog, messagebox, ttk

from catalogo import Catalogue, CatalogueConflict, GitError, PRIMARY, version
from desktop_catalogue import (DAYS, DAY_LABELS, LISBON, PERIOD_LABELS, broadcast_window,
                               catalogue_bytes, from_lisbon, plain, require, slug, validate, youtube_id)
from internet_archive import archive_id, item_metadata, parse_archive, watch_url


SITE = Path(__file__).resolve().parent.parent
DRAFT = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "Tuga Retro TV" / "admin-draft.json"
PUBLIC = "https://tugaretrotv.github.io"
TITLE = "Tuga Retro TV · Administração"


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            file.write(data)
            file.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def integer(value, label):
    try:
        return int(value)
    except ValueError:
        raise ValueError(f"{label} precisa de um número inteiro.") from None


def channel_label(channel):
    return f"{channel['number']:02d} · {channel['name']}"


def period_label(period, hours):
    def clock(value):
        return f"{value // 60:02d}:{value % 60:02d}"
    return f"{PERIOD_LABELS.get(period, period)} · {clock(hours[0])}–{clock(hours[1])}"


def style(root):
    colors = {"background": "#111814", "panel": "#1c2820", "raised": "#283a2e",
              "text": "#ebf2ed", "muted": "#b2c2b5", "accent": "#b9f08f"}
    root.configure(background=colors["background"])
    theme = ttk.Style(root)
    theme.theme_use("clam")
    theme.configure(".", font=("Segoe UI", 10), background=colors["background"], foreground=colors["text"])
    theme.configure("Title.TLabel", font=("Segoe UI", 24, "bold"))
    theme.configure("Brand.TLabel", font=("Segoe UI", 11, "bold"), foreground=colors["accent"])
    theme.configure("Muted.TLabel", foreground=colors["muted"])
    theme.configure("TButton", background=colors["raised"], padding=(11, 6), borderwidth=0)
    theme.map("TButton", background=[("active", "#35543d")], foreground=[("disabled", "#839389")])
    theme.configure("Accent.TButton", background=colors["accent"], foreground="#132016")
    theme.map("Accent.TButton", background=[("disabled", "#34483a"), ("active", "#d0ffad")],
              foreground=[("disabled", "#9cad9e"), ("!disabled", "#132016")])
    theme.configure("TEntry", fieldbackground=colors["panel"], insertcolor=colors["text"], padding=5)
    theme.configure("TCombobox", fieldbackground=colors["panel"], insertcolor=colors["text"],
                    selectbackground="#35543d", selectforeground=colors["text"], padding=5,
                    arrowcolor=colors["text"])
    theme.map("TCombobox", fieldbackground=[("readonly", colors["panel"])])
    root.option_add("*TCombobox*Listbox.background", colors["panel"])
    root.option_add("*TCombobox*Listbox.foreground", colors["text"])
    root.option_add("*TCombobox*Listbox.selectBackground", "#35543d")
    theme.configure("Treeview", background=colors["panel"], fieldbackground=colors["panel"], rowheight=32)
    theme.configure("Treeview.Heading", background=colors["raised"], padding=(5, 6), font=("Segoe UI", 10, "bold"))
    theme.map("Treeview", background=[("selected", "#35543d")], foreground=[("selected", "#ffffff")])
    theme.configure("TNotebook", borderwidth=0)
    theme.configure("TNotebook.Tab", padding=(16, 8), background=colors["panel"])
    theme.map("TNotebook.Tab", background=[("selected", colors["raised"])],
              foreground=[("selected", colors["accent"])])
    return colors["background"]


def actions(parent, commands):
    row = ttk.Frame(parent)
    buttons = []
    for label, callback, *accent in commands:
        button = ttk.Button(row, text=label, command=callback, style="Accent.TButton" if accent else "TButton")
        button.pack(side="left", padx=(0, 7))
        buttons.append(button)
    return row, buttons


def table(parent, columns):
    panel = ttk.Frame(parent)
    tree = ttk.Treeview(panel, columns=[key for key, _, _ in columns], show="headings", selectmode="browse")
    scrollbar = ttk.Scrollbar(panel, orient="vertical", command=tree.yview)
    tree.configure(yscrollcommand=scrollbar.set)
    tree.pack(side="left", fill="both", expand=True)
    scrollbar.pack(side="right", fill="y")
    for index, (key, title, width) in enumerate(columns):
        tree.heading(key, text=title, anchor="w")
        tree.column(key, stretch=(index == 0), width=width, minwidth=min(width, 72))
    panel.pack(fill="both", expand=True)
    return tree


class Form:
    def __init__(self, app, title):
        self.window = tk.Toplevel(app.root, background=app.background)
        self.window.withdraw()
        self.window.title(title)
        self.window.transient(app.root)
        self.frame = ttk.Frame(self.window, padding=18)
        self.frame.pack(fill="both", expand=True)
        self.frame.columnconfigure(1, weight=1)
        self.row = 0
        self.first = None

    def field(self, label, value="", choices=None, readonly=False):
        variable = tk.StringVar(self.window, value=str(value))
        if choices is not None:
            widget = ttk.Combobox(self.frame, width=48, textvariable=variable, values=choices,
                                  state="readonly" if readonly else "normal")
        else:
            widget = ttk.Entry(self.frame, width=50, textvariable=variable, state="readonly" if readonly else "normal")
        ttk.Label(self.frame, text=label).grid(row=self.row, column=0, sticky="w", padx=(0, 12), pady=4)
        widget.grid(row=self.row, column=1, sticky="ew", pady=4)
        if self.first is None:
            self.first = widget
        self.row += 1
        return variable, widget

    def finish(self, save):
        def submit():
            try:
                save()
            except (ValueError, OSError) as error:
                messagebox.showerror("Verifica os dados", str(error), parent=self.window)
                return
            self.window.destroy()

        footer, _ = actions(self.frame, [("Cancelar", self.window.destroy), ("Guardar", submit, True)])
        footer.grid(row=self.row, column=0, columnspan=2, sticky="e", pady=(14, 0))
        self.window.bind("<Escape>", lambda _: self.window.destroy())
        self.window.deiconify()
        self.window.wait_visibility()
        self.window.grab_set()
        self.first.focus_set()


class Desktop:
    def __init__(self, root, directory, draft=DRAFT):
        self.root = root
        self.directory = directory
        self.draft = draft
        self.git = None
        self.catalogue = None
        self.base = None
        self.dirty = False
        self.operation = None
        self.channel = None
        self.broadcast_refs = []
        self.worker = ThreadPoolExecutor(max_workers=1)
        self.status = tk.StringVar(root)
        self.background = style(root)
        root.title(TITLE)
        root.geometry("1120x720")
        root.minsize(890, 570)
        root.protocol("WM_DELETE_WINDOW", self.close)
        try:
            self.icon = tk.PhotoImage(file=SITE / "favicon.png")
            root.iconphoto(True, self.icon)
        except tk.TclError:
            pass
        self.build()
        self.load()

    def build(self):
        wrapper = ttk.Frame(self.root, padding=18)
        wrapper.pack(fill="both", expand=True)
        header = ttk.Frame(wrapper)
        header.pack(fill="x", pady=(0, 12))
        ttk.Label(header, text="TUGA RETRO TV", style="Brand.TLabel").pack(anchor="w")
        ttk.Label(header, text="Administração", style="Title.TLabel").pack(anchor="w")
        shortcuts, _ = actions(header, [
            ("Grelha pública", lambda: webbrowser.open(f"{PUBLIC}/programacao.html")),
            ("Ver TV", lambda: webbrowser.open(f"{PUBLIC}/tv.html")),
        ])
        shortcuts.place(relx=1, rely=1, anchor="se")
        self.tabs = ttk.Notebook(wrapper)
        self.tabs.pack(fill="both", expand=True)
        catalogue = ttk.Frame(self.tabs, padding=12)
        schedule = ttk.Frame(self.tabs, padding=12)
        publish = ttk.Frame(self.tabs, padding=16)
        self.tabs.add(catalogue, text="Catálogo")
        self.tabs.add(schedule, text="Programação")
        self.tabs.add(publish, text="Publicação")
        self.build_catalogue(catalogue)
        self.build_schedule(schedule)
        ttk.Label(publish, text="Publicar no GitHub", style="Title.TLabel").pack(anchor="w", pady=(0, 8))
        ttk.Label(publish, text="O mesmo commit segue para a main dos dois repositórios. "
                  "O GitHub Pages atualiza o site principal.",
                  wraplength=680, style="Muted.TLabel").pack(anchor="w", pady=(0, 14))
        row, buttons = actions(publish, [("Publicar catálogo", self.publish, True),
                                         ("Repositório principal", lambda: webbrowser.open(PRIMARY))])
        self.publish_button = buttons[0]
        row.pack(anchor="w", pady=(0, 22))
        row, _ = actions(publish, [("Exportar JSON", self.export_file), ("Importar JSON", self.import_file),
                                  ("Recarregar catálogo", self.load), ("Descartar rascunho", self.discard)])
        row.pack(anchor="w")
        ttk.Separator(wrapper).pack(fill="x", pady=(12, 7))
        ttk.Label(wrapper, textvariable=self.status, style="Muted.TLabel", wraplength=810).pack(anchor="w")

    def build_catalogue(self, parent):
        left, right = ttk.Frame(parent), ttk.Frame(parent)
        left.pack(side="left", fill="y", padx=(0, 14))
        right.pack(side="left", fill="both", expand=True)
        channel_actions, _ = actions(left, [("Novo canal", lambda: self.edit_channel(new=True), True),
                                             ("Editar", self.edit_channel), ("Remover", self.remove_channel)])
        channel_actions.pack(anchor="w", pady=(0, 8))
        self.channels = table(left, [("channel", "Canal", 165), ("count", "Vídeos", 64)])
        self.channels.bind("<<TreeviewSelect>>", self.select_channel)
        self.channels.bind("<Double-1>", lambda _: self.edit_channel())
        header = ttk.Frame(right)
        header.pack(fill="x", pady=(0, 8))
        ttk.Label(header, text="Pesquisar vídeos").pack(side="left", padx=(0, 8))
        self.query = tk.StringVar(self.root)
        ttk.Entry(header, textvariable=self.query).pack(side="left", fill="x", expand=True)
        self.query.trace_add("write", lambda *_: self.render_videos())
        video_actions, _ = actions(right, [("Adicionar vídeo", lambda: self.edit_video(new=True), True),
                                           ("Editar", self.edit_video), ("Agendar", self.schedule_video),
                                           ("Abrir origem", self.open_video), ("Remover", self.remove_video)])
        video_actions.pack(anchor="w", pady=(0, 8))
        self.videos = table(right, [("title", "Título", 325), ("year", "Ano", 65), ("category", "Categoria", 95)])
        self.videos.bind("<Double-1>", lambda _: self.edit_video())

    def build_schedule(self, parent):
        row, _ = actions(parent, [("Agendar emissão", self.edit_broadcast, True),
                                  ("Editar", lambda: self.edit_broadcast(edit=True)),
                                  ("Remover", self.remove_broadcast)])
        row.pack(anchor="w", pady=(0, 8))
        ttk.Label(parent, text="Emissões pontuais · Hora de Lisboa", style="Muted.TLabel").pack(anchor="w", pady=(0, 8))
        self.broadcasts = table(parent, [("title", "Vídeo", 330), ("channel", "Canal", 145),
                                         ("start", "Início", 145), ("end", "Fim", 145)])
        self.broadcasts.bind("<Double-1>", lambda _: self.edit_broadcast(edit=True))
        ttk.Label(parent, text="Maratonas semanais", style="Muted.TLabel").pack(anchor="w", pady=(12, 8))
        self.marathons = table(parent, [("title", "Maratona", 405), ("channel", "Canal", 145),
                                        ("day", "Dia", 80), ("start", "Desde", 110)])
        self.marathons.configure(height=5)

    def idle(self, need_catalogue=True):
        return self.operation is None and (self.catalogue is not None or not need_catalogue)

    def run(self, action, callback, progress):
        self.operation = self.worker.submit(action)
        self.status.set(progress)
        self.root.config(cursor="watch")
        self.refresh_buttons()
        self.root.after(70, self.poll, callback)

    def poll(self, callback):
        if not self.operation.done():
            self.root.after(70, self.poll, callback)
            return
        operation, self.operation = self.operation, None
        self.root.config(cursor="")
        try:
            callback(operation.result())
        except (ValueError, OSError, GitError, CatalogueConflict) as error:
            self.status.set("A operação ficou por concluir. O teu rascunho continua disponível." if self.dirty
                            else "A operação ficou por concluir.")
            messagebox.showerror(TITLE, str(error), parent=self.root)
        self.refresh_buttons()

    def load(self):
        if not self.idle(need_catalogue=False):
            return

        def fetch():
            if self.git is None:
                self.git = Catalogue(SITE, self.directory)
            data = self.git.load()
            return validate(json.loads(data)), version(data)

        def loaded(payload):
            self.catalogue, self.base = payload
            self.dirty = False
            if self.draft.is_file():
                try:
                    saved = json.loads(self.draft.read_bytes())
                    require(isinstance(saved, dict) and isinstance(saved.get("base"), str), "Rascunho inválido.")
                    self.catalogue = validate(saved.get("catalogue"))
                    self.base = saved["base"]
                    self.dirty = True
                except (ValueError, OSError) as error:
                    messagebox.showerror("Rascunho por carregar", str(error), parent=self.root)
            self.refresh()
            self.status.set("Rascunho recuperado. O principal será verificado antes de publicar."
                            if self.dirty and self.base != payload[1] else
                            "Rascunho guardado neste computador." if self.dirty else "Catálogo do repositório principal.")

        self.run(fetch, loaded, "A carregar o catálogo do repositório principal…")

    def refresh_buttons(self):
        self.publish_button.state(["!disabled"] if self.idle() and self.dirty else ["disabled"])

    def close(self):
        if self.operation is not None:
            messagebox.showinfo(TITLE, "Aguarda que a operação termine.", parent=self.root)
            return
        self.worker.shutdown(wait=False)
        self.root.destroy()

    def get_channel(self, identifier=None):
        return next((channel for channel in self.catalogue["channels"] if channel["id"] == (identifier or self.channel)), None)

    def select_channel(self, _):
        selection = self.channels.selection()
        if selection and selection[0] != self.channel:
            self.channel = selection[0]
            self.query.set("")

    def refresh(self):
        self.channels.delete(*self.channels.get_children())
        channels = self.catalogue["channels"]
        for channel in channels:
            self.channels.insert("", "end", iid=channel["id"], values=(channel_label(channel), len(channel["videos"])))
        self.channel = self.channel if self.get_channel() else channels[0]["id"] if channels else None
        if self.channel:
            self.channels.selection_set(self.channel)
            self.channels.see(self.channel)
        self.render_videos()
        self.render_broadcasts()
        self.refresh_buttons()

    def render_videos(self):
        if not self.catalogue:
            return
        choice = self.videos.selection()
        self.videos.delete(*self.videos.get_children())
        channel = self.get_channel()
        if channel:
            search = plain(self.query.get())
            for video in channel["videos"]:
                title, year, category = video["title"], video["year"], video["category"]
                if search in plain(f"{title} {video['id']} {year} {category}"):
                    self.videos.insert("", "end", iid=video["id"], values=(title, year, category))
        if choice and self.videos.exists(choice[0]):
            self.videos.selection_set(choice[0])

    def render_broadcasts(self):
        self.broadcasts.delete(*self.broadcasts.get_children())
        self.marathons.delete(*self.marathons.get_children())
        rows = []
        for channel in self.catalogue["channels"]:
            videos = {video["id"]: video for video in channel["videos"]}
            for marathon in channel.get("marathons", []):
                titles = dict.fromkeys(video["title"].split(" — ", 1)[0] for series in marathon["series"]
                                       for video in videos.values() if video.get("series") == series and video.get("durationSeconds"))
                start_date = datetime.fromisoformat(marathon["startDate"]).strftime("%d/%m/%Y")
                self.marathons.insert("", "end", values=(marathon.get("title") or " · ".join(titles),
                                      channel["name"], DAY_LABELS[DAYS.index(marathon["day"])], start_date))
            for entry in channel.get("broadcasts", []):
                video = videos[entry["videoId"]]
                start, end = broadcast_window(entry, video)
                rows.append((start, end, channel, entry, video))
        self.broadcast_refs = sorted(rows, key=lambda row: row[0])
        for index, (start, end, channel, _, video) in enumerate(self.broadcast_refs):
            def stamp(value):
                return value.astimezone(LISBON).strftime("%d/%m/%Y %H:%M:%S" if value.second else "%d/%m/%Y %H:%M")
            self.broadcasts.insert("", "end", iid=str(index), values=(video["title"], channel["name"], stamp(start), stamp(end)))

    def selected_video(self):
        chosen = self.videos.selection()
        channel = self.get_channel()
        return next((item for item in channel["videos"] if chosen and item["id"] == chosen[0]), None) if channel else None

    def change(self, catalogue):
        validate(catalogue)
        atomic_write(self.draft, catalogue_bytes({"base": self.base, "catalogue": catalogue}))
        self.catalogue = catalogue
        self.dirty = True
        self.refresh()
        self.status.set("Rascunho guardado neste computador.")

    def edit_channel(self, new=False):
        if not self.idle():
            return
        channel = None if new else self.get_channel()
        if not new and not channel:
            return
        form = Form(self, "Novo canal" if new else "Editar canal")
        default = max((item["number"] for item in self.catalogue["channels"]), default=0) + 1
        name, _ = form.field("Nome do canal", channel["name"] if channel else "")
        number, _ = form.field("Número", channel["number"] if channel else default)
        identifier, _ = form.field("Identificador", channel["id"] if channel else "", readonly=not new)
        if new:
            ttk.Label(form.frame, text="Podes deixar o identificador em branco para o gerar a partir do nome.",
                      style="Muted.TLabel").grid(row=form.row, column=0, columnspan=2, sticky="w", pady=(6, 0))
            form.row += 1

        def save():
            data = deepcopy(self.catalogue)
            details = {"id": identifier.get().strip() or slug(name.get()), "name": name.get().strip(),
                       "number": integer(number.get(), "O número do canal")}
            if channel:
                next(item for item in data["channels"] if item["id"] == channel["id"]).update(details)
            else:
                index = next((index for index, item in enumerate(data["channels"]) if item["number"] > details["number"]),
                             len(data["channels"]))
                data["channels"].insert(index, {**details, "videos": []})
            previous = self.channel
            self.channel = details["id"]
            try:
                self.change(data)
            except (ValueError, OSError):
                self.channel = previous
                raise

        form.finish(save)

    def safely(self, operation):
        try:
            operation()
        except (ValueError, OSError) as error:
            messagebox.showerror(TITLE, str(error), parent=self.root)

    def remove_channel(self):
        if not self.idle() or not (channel := self.get_channel()):
            return
        if channel["videos"]:
            messagebox.showinfo(TITLE, "Remove os vídeos do canal antes de o remover.", parent=self.root)
            return
        if messagebox.askyesno(TITLE, f"Remover «{channel['name']}» do rascunho?", parent=self.root):
            data = deepcopy(self.catalogue)
            data["channels"] = [item for item in data["channels"] if item["id"] != channel["id"]]
            self.safely(lambda: self.change(data))

    def archive_fields(self, form, video, source, title, year, duration, credit_fields):
        publisher, publisher_url = credit_fields
        controls = ttk.Frame(form.frame)
        controls.grid(row=form.row, column=1, sticky="ew", pady=(0, 4))
        form.row += 1
        notice = tk.StringVar(form.window)
        lookup = ttk.Button(controls, text="Consultar Internet Archive")
        lookup.pack(anchor="w")
        ttk.Label(controls, textvariable=notice, wraplength=355).pack(anchor="w", fill="x")
        file, file_select = form.field("Ficheiro do Internet Archive", choices=[], readonly=True)
        file_label = form.frame.grid_slaves(row=form.row - 1, column=0)[0]
        active_item = video.get("archiveItem")
        active_files = ({video["archiveFile"]: video.get("durationSeconds")} if video.get("source") == "archive" else {})
        chosen_id = video.get("id")
        pending = None
        filled_credit = None

        def display_files(preferred=""):
            file_select.configure(values=list(active_files))
            file.set(preferred if preferred in active_files else next(iter(active_files)) if len(active_files) == 1 else "")
            for widget in (file_select, file_label):
                if active_files:
                    widget.grid()
                else:
                    widget.grid_remove()

        def select_file(_=None):
            nonlocal chosen_id
            identifier = archive_id(active_item, file.get())
            if identifier != chosen_id or not duration.get().strip():
                duration.set(active_files.get(file.get()) or "")
            chosen_id = identifier

        def refresh(*_):
            nonlocal filled_credit
            reference = parse_archive(source.get())
            lookup.configure(state="normal" if pending is None else "disabled")
            if reference:
                controls.grid()
            else:
                controls.grid_remove()
            notice.set("")
            if filled_credit and (not reference or reference[0] != filled_credit[0]):
                _, name, url = filled_credit
                if publisher.get() == name and publisher_url.get() == url:
                    publisher.set("")
                    publisher_url.set("")
                filled_credit = None
            if not reference or reference[0] != active_item or (reference[1] and reference[1] != file.get()):
                active_files.clear()
            display_files(file.get())

        def complete(reference):
            nonlocal pending, active_item, active_files, filled_credit
            if not form.window.winfo_exists():
                return
            if not pending.done():
                self.root.after(80, complete, reference)
                return
            operation, pending = pending, None
            lookup.configure(state="normal")
            if parse_archive(source.get()) != reference:
                return
            try:
                result = operation.result()
            except (ValueError, OSError) as error:
                notice.set(str(error))
                return
            item, requested = reference
            previous = file.get() if active_item == item else ""
            active_item = item
            active_files = {entry["name"]: entry["durationSeconds"] for entry in result["files"]}
            display_files(previous or requested)
            if requested and not previous and requested not in active_files:
                file.set("")
                notice.set("O ficheiro da ligação já não está disponível. Escolhe outro MP4 público.")
            else:
                notice.set("O item indica uma licença. Confirma-a na página original." if result["license"]
                           else "O item não indica uma licença.")
            if not title.get().strip():
                title.set(result["title"])
            if not year.get().strip() and result["year"]:
                year.set(result["year"])
            credit = result.get("credit")
            if credit and not publisher.get().strip() and not publisher_url.get().strip():
                publisher.set(credit["name"])
                publisher_url.set(credit["url"])
                filled_credit = (item, credit["name"], credit["url"])
            select_file()

        def load():
            nonlocal pending
            reference = parse_archive(source.get())
            if reference and pending is None:
                lookup.configure(state="disabled")
                notice.set("A consultar o Internet Archive…")
                pending = self.worker.submit(item_metadata, reference[0])
                self.root.after(80, complete, reference)

        def read_source():
            reference = parse_archive(source.get())
            if reference:
                item, _ = reference
                filename = file.get()
                identifier = archive_id(item, filename)
                require(item == active_item and filename in active_files and identifier,
                        "Consulta o Internet Archive e escolhe um ficheiro MP4.")
                return {"id": identifier, "source": "archive", "archiveItem": item, "archiveFile": filename}
            identifier = youtube_id(source.get())
            require(identifier, "Indica uma ligação válida do YouTube ou do Internet Archive.")
            return {"id": identifier}

        lookup.configure(command=load)
        file_select.bind("<<ComboboxSelected>>", select_file)
        source.trace_add("write", refresh)
        if active_files:
            file.set(video["archiveFile"])
        refresh()
        return read_source

    def edit_video(self, new=False):
        if not self.idle() or not (channel := self.get_channel()):
            return
        video = {} if new else self.selected_video()
        if video is None:
            return
        form = Form(self, f"{'Adicionar' if new else 'Editar'} vídeo · {channel['name']}")
        source, _ = form.field("YouTube ou Internet Archive", watch_url(video) if video.get("source") == "archive"
                               else video.get("id", ""))
        title, _ = form.field("Título", video.get("title", ""))
        year, _ = form.field("Ano", video.get("year", ""))
        categories = sorted({item["category"] for item in self.catalogue["channels"] for item in item["videos"]})
        category, _ = form.field("Categoria", video.get("category", ""), categories)
        film = tk.BooleanVar(form.window, value=video.get("recordingType") == "filme")
        ttk.Checkbutton(form.frame, text="Filme ou especial em Gravações", variable=film).grid(
            row=form.row, column=0, columnspan=2, sticky="w")
        form.row += 1
        duration, _ = form.field("Duração em segundos", video.get("durationSeconds", ""))
        series, _ = form.field("Série", video.get("series", ""))
        credit = video.get("publisher", {})
        publisher, _ = form.field("Nome nos créditos", credit.get("name", ""))
        publisher_url, _ = form.field("Ligação para os créditos", credit.get("url", ""))
        read_source = self.archive_fields(form, video, source, title, year, duration, (publisher, publisher_url))
        weekly = ttk.LabelFrame(form.frame, text="Grelha semanal", padding=8)
        weekly.grid(row=form.row, column=0, columnspan=2, sticky="ew", pady=(10, 0))
        form.row += 1
        rules = {}
        for row, (period, hours) in enumerate(self.catalogue["periods"].items()):
            ttk.Label(weekly, text=period_label(period, hours)).grid(row=row, column=0, sticky="w", padx=(0, 10))
            scheduled = {day for rule in video.get("schedule", []) if rule["period"] == period for day in rule["days"]}
            rules[period] = {}
            for column, (day, label) in enumerate(zip(DAYS, DAY_LABELS), start=1):
                item = tk.BooleanVar(form.window, value=day in scheduled)
                rules[period][day] = item
                ttk.Checkbutton(weekly, text=label, variable=item).grid(row=row, column=column, sticky="w", padx=2)

        def save():
            source_fields = read_source()
            identifier = source_fields["id"]
            values = {**video, **source_fields, "title": title.get().strip(), "year": integer(year.get(), "O ano"),
                      "category": category.get().strip()}
            if "source" not in source_fields:
                for key in ("source", "archiveItem", "archiveFile"):
                    values.pop(key, None)
            schedule = [{"period": period, "days": [day for day, selected in days.items() if selected.get()]}
                        for period, days in rules.items()]
            optional = {
                "durationSeconds": integer(duration.get(), "A duração") if duration.get().strip() else None,
                "recordingType": "filme" if film.get() else None,
                "series": series.get().strip() or None,
                "publisher": {**credit, "name": publisher.get().strip(), "url": publisher_url.get().strip()}
                if publisher.get().strip() or publisher_url.get().strip() else None,
                "schedule": [rule for rule in schedule if rule["days"]] or None,
            }
            for key, value in optional.items():
                if value is None:
                    values.pop(key, None)
                else:
                    values[key] = value
            data = deepcopy(self.catalogue)
            target = next(item for item in data["channels"] if item["id"] == channel["id"])
            if new:
                target["videos"].append(values)
            else:
                index = next(index for index, item in enumerate(target["videos"]) if item["id"] == video["id"])
                target["videos"][index] = values
                for entry in target.get("broadcasts", []):
                    if entry["videoId"] == video["id"]:
                        entry["videoId"] = identifier
            self.change(data)
            if self.videos.exists(identifier):
                self.videos.selection_set(identifier)
                self.videos.see(identifier)

        form.finish(save)

    def open_video(self):
        if self.idle() and (video := self.selected_video()):
            webbrowser.open(watch_url(video))

    def remove_video(self):
        if not self.idle() or not (video := self.selected_video()):
            return
        channel = self.get_channel()
        if any(entry["videoId"] == video["id"] for entry in channel.get("broadcasts", [])):
            messagebox.showinfo(TITLE, "Remove primeiro as emissões agendadas para este vídeo.", parent=self.root)
            return
        if messagebox.askyesno(TITLE, f"Remover «{video['title']}» do rascunho?", parent=self.root):
            data = deepcopy(self.catalogue)
            target = next(item for item in data["channels"] if item["id"] == channel["id"])
            target["videos"] = [item for item in target["videos"] if item["id"] != video["id"]]
            self.safely(lambda: self.change(data))

    def schedule_video(self):
        if self.idle() and (video := self.selected_video()):
            self.edit_broadcast(video=video)

    def selection_broadcast(self):
        selection = self.broadcasts.selection()
        return self.broadcast_refs[int(selection[0])] if selection else None

    def edit_broadcast(self, edit=False, video=None):
        if not self.idle():
            return
        existing = self.selection_broadcast() if edit else None
        if edit and not existing:
            return
        channels = {channel_label(item): item for item in self.catalogue["channels"] if item["videos"]}
        if not channels:
            messagebox.showinfo(TITLE, "Adiciona um vídeo a um canal para o agendar.", parent=self.root)
            return
        selected = existing[2] if existing else self.get_channel()
        selected = selected if selected and selected["videos"] else next(iter(channels.values()))
        current = existing[0].astimezone(LISBON) if existing else datetime.now(LISBON)
        form = Form(self, "Editar emissão" if edit else "Agendar emissão")
        channel, _ = form.field("Canal", channel_label(selected), list(channels), readonly=True)
        search, _ = form.field("Pesquisar vídeo")
        chosen, combo = form.field("Vídeo", choices=[], readonly=True)
        date, _ = form.field("Data de Lisboa (AAAA-MM-DD)", current.strftime("%Y-%m-%d"))
        hour, _ = form.field("Hora de Lisboa (HH:MM)", current.strftime("%H:%M"))
        note = tk.StringVar(form.window)
        ttk.Label(form.frame, textvariable=note, style="Muted.TLabel").grid(row=form.row, column=0, columnspan=2, sticky="w")
        form.row += 1
        choices = {}

        def update_note(*_):
            item = choices.get(chosen.get(), {})
            seconds = item.get("durationSeconds")
            note.set(f"Duração do vídeo · {seconds} segundos" if seconds else
                     "O vídeo precisa de duração no catálogo para ser agendado.")

        def choices_for(*_, default=None):
            previous = chosen.get()
            choices.clear()
            query = plain(search.get())
            for item in channels[channel.get()]["videos"]:
                if query in plain(f"{item['title']} {item['id']}"):
                    choices[f"{item['title']} [{item['id']}]"] = item
            combo.configure(values=list(choices))
            keep = next((label for label, item in choices.items() if item["id"] == default), None)
            chosen.set(keep or (previous if previous in choices else ""))

        chosen.trace_add("write", update_note)
        search.trace_add("write", choices_for)
        channel.trace_add("write", choices_for)
        default_video = existing[4] if existing else video
        choices_for(default=default_video["id"] if default_video else None)

        def save():
            item = choices.get(chosen.get())
            require(item and item.get("durationSeconds"), "Escolhe um vídeo com duração definida.")
            entry = {"startsAt": from_lisbon(date.get().strip(), hour.get().strip()), "videoId": item["id"]}
            data = deepcopy(self.catalogue)
            if existing:
                self.delete_entry(data, existing[2], existing[3])
            target = next(item for item in data["channels"] if item["id"] == channels[channel.get()]["id"])
            target.setdefault("broadcasts", []).append(entry)
            target["broadcasts"].sort(key=lambda item: item["startsAt"])
            self.change(data)
            self.tabs.select(1)

        form.finish(save)

    @staticmethod
    def delete_entry(data, channel, entry):
        target = next(item for item in data["channels"] if item["id"] == channel["id"])
        target["broadcasts"] = [item for item in target["broadcasts"] if item["startsAt"] != entry["startsAt"]]
        if not target["broadcasts"]:
            del target["broadcasts"]

    def remove_broadcast(self):
        if not self.idle() or not (existing := self.selection_broadcast()):
            return
        if messagebox.askyesno(TITLE, "Remover esta emissão do rascunho?", parent=self.root):
            data = deepcopy(self.catalogue)
            self.delete_entry(data, existing[2], existing[3])
            self.safely(lambda: self.change(data))

    def export_file(self):
        if not self.idle():
            return
        path = filedialog.asksaveasfilename(parent=self.root, initialfile="videos.json", defaultextension=".json",
                                            filetypes=[("Catálogo JSON", "*.json")])
        if path:
            self.safely(lambda: Path(path).write_bytes(catalogue_bytes(self.catalogue)))

    def import_file(self):
        if not self.idle() or (self.dirty and not messagebox.askyesno(TITLE, "Substituir o rascunho atual?",
                                                                    parent=self.root)):
            return
        path = filedialog.askopenfilename(parent=self.root, filetypes=[("Catálogo JSON", "*.json")])
        if path:
            self.safely(lambda: self.change(json.loads(Path(path).read_bytes())))

    def discard(self):
        if self.idle() and self.dirty and messagebox.askyesno(TITLE, "Descartar o rascunho deste computador?",
                                                               parent=self.root):
            def remove():
                self.draft.unlink(missing_ok=True)
                self.dirty = False
                self.load()
            self.safely(remove)

    def publish(self):
        if not self.idle() or not self.dirty:
            return
        if not messagebox.askyesno("Publicar catálogo",
                                   "Publicar este rascunho no principal e sincronizar a main do portefólio?",
                                   parent=self.root):
            return
        payload = catalogue_bytes(self.catalogue)

        def published(result):
            self.draft.unlink(missing_ok=True)
            self.dirty = False
            self.base = result["version"]
            self.status.set("As duas branches main têm o mesmo commit. O Pages atualiza apenas o site principal.")

        self.run(lambda: self.git.publish(self.base, payload), published, "A publicar o mesmo commit nos dois repositórios…")


def main():
    with TemporaryDirectory(prefix="tugaretv-desktop-") as directory:
        root = tk.Tk()
        Desktop(root, Path(directory) / "catalogue")
        root.mainloop()


if __name__ == "__main__":
    main()
