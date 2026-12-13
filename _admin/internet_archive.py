"""Consulta e valida referências de vídeo do Internet Archive."""

import json
import math
import re
from urllib.error import HTTPError
from urllib.parse import quote, unquote, urlsplit
from urllib.request import Request, urlopen


ORIGIN = "https://archive.org"
ITEM = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}")


class ArchiveRateLimit(OSError):
    pass


def archive_id(item, file):
    if (isinstance(item, str) and ITEM.fullmatch(item) and isinstance(file, str)
            and file.lower().endswith(".mp4") and not re.search(r"[\\\x00-\x1f\x7f\ud800-\udfff]", file)
            and all(part not in ("", ".", "..") for part in file.split("/"))):
        return f"archive:{item}/{file}"
    return None


def parse_archive(value):
    value = value.strip()
    try:
        url = urlsplit(value if "://" in value else f"https://{value}")
        if (url.scheme not in ("http", "https") or url.hostname not in ("archive.org", "www.archive.org")
                or url.username is not None or url.password is not None or url.port is not None):
            return None
        route, raw_item, *parts = url.path.removeprefix("/").removesuffix("/").split("/")
        item = unquote(raw_item, errors="strict")
        file = "/".join(unquote(part, errors="strict") for part in parts)
        if route in ("details", "embed", "download") and ITEM.fullmatch(item) and (not file or archive_id(item, file)):
            return item, file
    except ValueError:
        pass
    return None


def watch_url(video):
    if video.get("source") == "archive":
        return f"{ORIGIN}/details/{quote(video['archiveItem'], safe='')}"
    return f"https://www.youtube.com/watch?v={video['id']}"


def media_url(item, file):
    return f"{ORIGIN}/download/{quote(item, safe='')}/{quote(file)}"


def duration_seconds(value):
    try:
        parts = str(value).split(":")
        if len(parts) > 3:
            return None
        seconds = sum(float(part) * 60 ** i for i, part in enumerate(reversed(parts)))
        if math.isfinite(seconds) and 0 < seconds <= 604800:
            return max(1, math.floor(seconds + .5))
    except ValueError:
        pass
    return None


def item_metadata(item):
    if not ITEM.fullmatch(item):
        raise ValueError("Indica um identificador válido do Internet Archive.")
    request = Request(f"{ORIGIN}/metadata/{item}", headers={"User-Agent": "TugaRetroTV-Admin/1.0"})
    try:
        with urlopen(request, timeout=12) as response:
            data = json.loads(response.read(16_000_001))
    except HTTPError as error:
        error.close()
        if error.code == 429:
            raise ArchiveRateLimit("O Internet Archive limitou as consultas. Tenta novamente mais tarde.") from error
        if error.code == 404:
            raise ValueError("O Internet Archive não encontrou este item.") from error
        raise OSError("Não foi possível consultar o Internet Archive. Tenta novamente.") from error
    except (OSError, ValueError) as error:
        raise OSError("Não foi possível consultar o Internet Archive. Tenta novamente.") from error
    if data == {}:
        raise ValueError("O Internet Archive não encontrou este item.")
    if not isinstance(data, dict) or not isinstance(data.get("metadata"), dict):
        raise OSError("O Internet Archive devolveu uma resposta inesperada.")
    metadata = data["metadata"]
    if any(str(value).lower() in ("true", "1", "yes") for value in
           (data.get("is_dark"), metadata.get("access-restricted-item"))):
        raise ValueError("O item tem acesso restrito no Internet Archive.")
    raw_files = data.get("files", [])
    if not isinstance(raw_files, list):
        raise OSError("O Internet Archive devolveu uma lista de ficheiros inválida.")
    files = [
        {"name": file["name"], "durationSeconds": duration_seconds(file.get("length"))}
        for file in raw_files
        if isinstance(file, dict) and archive_id(item, file.get("name"))
        and str(file.get("private")).lower() not in ("true", "1", "yes")
    ]
    if not files:
        raise ValueError("Este item não tem ficheiros MP4 públicos.")
    def file_order(file):
        name = file["name"].casefold()
        parts = re.split(r"([0-9]+)", name)
        natural_order = [int(part) if index % 2 else part for index, part in enumerate(parts)]
        return not name.endswith(".ia.mp4"), natural_order

    files.sort(key=file_order)
    date = str(metadata.get("year") or metadata.get("date") or "")
    year = re.match(r"[1-9]\d{3}(?:-|$)", date)
    creator = metadata.get("creator")
    names = [creator] if isinstance(creator, str) else creator if isinstance(creator, list) else []
    credit = ", ".join(name.strip() for name in names if isinstance(name, str) and name.strip())
    return {
        "title": metadata.get("title") if isinstance(metadata.get("title"), str) else "",
        "year": int(date[:4]) if year else None,
        "files": files,
        "credit": {"name": credit, "url": watch_url({"source": "archive", "archiveItem": item})} if credit else None,
        "license": metadata.get("licenseurl") if isinstance(metadata.get("licenseurl"), str) else None,
    }
