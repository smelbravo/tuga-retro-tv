"""Abre o painel de administração numa sessão privada neste computador."""

import json
import secrets
import socket
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

from catalogo import Catalogue, CatalogueConflict, GitError, version
from desktop_catalogue import YOUTUBE_ID, validate
from internet_archive import ArchiveRateLimit, item_metadata
from youtube import check_video


ADMIN = Path(__file__).resolve().parent
SITE = ADMIN.parent
HOST = "127.0.0.1"
PORT = 8123
PANEL_FILES = {
    name: ADMIN / name
    for name in ("admin.html", "admin.css", "admin.js", "admin-catalogue.js", "admin-checks.js")
}
PANEL_FILES.update({
    name: SITE / name
    for name in (
        "schedule.js", "video-source.js", "style.css", "favicon.png",
        "fonts/vt323.woff2", "fonts/barlow-condensed-700.woff2",
        "fonts/barlow-condensed-800.woff2",
    )
})


class AdminHandler(SimpleHTTPRequestHandler):
    def private_route(self):
        authority = f"{HOST}:{self.server.server_port}"
        parts = urlsplit(self.path).path.split("/", 2)
        if (self.headers.get("Host") == authority and len(parts) == 3 and parts[1].isascii()
                and secrets.compare_digest(parts[1], self.server.access_key)):
            return parts[2]
        return None

    def send_head(self):
        route = self.private_route()
        if route == "videos.json":
            try:
                data = self.server.catalogue.load()
                self.respond(200, data, version(data))
            except (GitError, OSError) as error:
                self.respond_json(502, {"error": str(error)})
        elif route == "archive-metadata":
            item = parse_qs(urlsplit(self.path).query).get("item", [""])[0]
            try:
                self.respond_json(200, item_metadata(item))
            except ValueError as error:
                self.respond_json(400, {"error": str(error)})
            except ArchiveRateLimit as error:
                self.respond_json(429, {"error": str(error)})
            except OSError as error:
                self.respond_json(502, {"error": str(error)})
        elif route == "youtube-check":
            video_id = parse_qs(urlsplit(self.path).query).get("id", [""])[0]
            if YOUTUBE_ID.fullmatch(video_id):
                self.respond_json(200, check_video(video_id))
            else:
                self.respond_json(400, {"error": "O identificador do YouTube é inválido."})
        elif route in PANEL_FILES:
            return super().send_head()
        else:
            self.send_error(404)
        return None

    def do_POST(self):
        if self.private_route() != "publish":
            self.send_error(404)
            return
        if self.headers.get("Origin") != f"http://{HOST}:{self.server.server_port}":
            self.send_error(403)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if self.headers.get_content_type() != "application/json" or not 0 < length <= 16_000_000:
                raise ValueError()
            data = self.rfile.read(length)
            validate(json.loads(data))
        except ValueError as error:
            self.respond_json(400, {"error": str(error) or "Catálogo inválido."})
            return
        try:
            result = self.server.catalogue.publish(self.headers.get("If-Match"), data)
            self.respond_json(200, result)
        except CatalogueConflict as error:
            self.respond_json(409, {"error": str(error)})
        except (GitError, OSError) as error:
            self.respond_json(502, {"error": str(error)})

    def respond(self, status, data, etag=None):
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            if etag:
                self.send_header("ETag", etag)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            self.close_connection = True

    def respond_json(self, status, payload):
        self.respond(status, json.dumps(payload, ensure_ascii=False).encode("utf-8"))

    def translate_path(self, path):
        name = urlsplit(path).path.split("/", 2)[2]
        return str(PANEL_FILES[name])

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, *_):
        # Os caminhos dos pedidos contêm a chave da sessão.
        pass


class AdminServer(ThreadingHTTPServer):
    allow_reuse_address = not hasattr(socket, "SO_EXCLUSIVEADDRUSE")

    def __init__(self, catalogue, port=PORT):
        self.access_key = secrets.token_urlsafe(32)
        self.catalogue = catalogue
        super().__init__((HOST, port), AdminHandler)

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    @property
    def url(self):
        return f"http://{HOST}:{self.server_port}/{self.access_key}/admin.html"


def main():
    try:
        with TemporaryDirectory(prefix="tuga-retro-admin-") as directory:
            catalogue = Catalogue(SITE, Path(directory) / "catalogue")
            with AdminServer(catalogue) as server:
                print("Painel privado a correr. Fecha esta janela para terminar a sessão.", flush=True)
                if not webbrowser.open(server.url):
                    print(f"Abre este endereço privado no navegador: {server.url}", flush=True)
                server.serve_forever()
    except KeyboardInterrupt:
        return 0
    except (GitError, OSError) as error:
        print(f"Não foi possível abrir o painel: {error}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
