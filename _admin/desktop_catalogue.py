"""Regras do catálogo e da hora de Lisboa na aplicação de secretária."""

import json
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from internet_archive import archive_id


try:
    LISBON = ZoneInfo("Europe/Lisbon")
except ZoneInfoNotFoundError:
    with Path(__file__).with_name("Lisbon.tzif").open("rb") as zone_file:
        LISBON = ZoneInfo.from_file(zone_file, key="Europe/Lisbon")

DAYS = ("seg", "ter", "qua", "qui", "sex", "sab", "dom")
DAY_LABELS = ("Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom")
PERIOD_LABELS = {"manha": "Manhã", "tarde": "Tarde", "noite": "Noite"}
YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{11}")
CHANNEL_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def plain(text):
    return "".join(char for char in unicodedata.normalize("NFD", text.casefold())
                   if not unicodedata.combining(char)).strip()


def slug(value):
    return re.sub(r"[^a-z0-9]+", "-", plain(value)).strip("-")


def youtube_id(value):
    raw = value.strip()
    if YOUTUBE_ID.fullmatch(raw):
        return raw
    try:
        url = urlsplit(raw if "://" in raw else f"https://{raw}")
        if url.scheme not in ("http", "https"):
            return None
        parts = url.path.strip("/").split("/")
        if url.hostname == "youtu.be":
            raw = parts[0]
        elif url.hostname in ("youtube.com", "www.youtube.com", "m.youtube.com",
                               "youtube-nocookie.com", "www.youtube-nocookie.com"):
            if parts[0] == "watch":
                raw = parse_qs(url.query).get("v", [""])[0]
            elif len(parts) == 2 and parts[0] in ("shorts", "embed", "live", "v"):
                raw = parts[1]
            else:
                return None
        else:
            return None
        return raw if YOUTUBE_ID.fullmatch(raw) else None
    except ValueError:
        return None


def from_lisbon(date, hour):
    try:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", f"{date} {hour}"):
            raise ValueError()
        wall = datetime.fromisoformat(f"{date}T{hour}")
    except ValueError:
        raise ValueError("Indica uma data AAAA-MM-DD e uma hora HH:MM válidas.") from None
    try:
        choices = {wall.replace(tzinfo=LISBON, fold=fold).astimezone(timezone.utc) for fold in (0, 1)}
        valid = [time for time in choices if time.astimezone(LISBON).replace(tzinfo=None) == wall]
    except OverflowError:
        raise ValueError("A data está fora do intervalo permitido.") from None
    if not valid:
        raise ValueError("Esta hora é saltada na mudança de hora em Lisboa.")
    if len(valid) > 1:
        raise ValueError("Esta hora repete-se na mudança de hora em Lisboa. Escolhe outra hora.")
    return valid[0].isoformat(timespec="milliseconds").replace("+00:00", "Z")


def broadcast_window(entry, video):
    start = datetime.fromisoformat(entry["startsAt"])
    return start, start + timedelta(seconds=video["durationSeconds"])


def catalogue_bytes(data):
    return (json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def positive(value):
    return type(value) is int and value > 0


def text(value):
    return isinstance(value, str) and value.strip()


def valid_url(value):
    if not text(value):
        return False
    try:
        parsed = urlsplit(value)
        return parsed.scheme in ("https", "http") and parsed.hostname
    except ValueError:
        return False


def valid_video_source(video):
    source = video.get("source", "youtube")
    if source == "archive":
        return video["id"] == archive_id(video.get("archiveItem"), video.get("archiveFile"))
    return source == "youtube" and YOUTUBE_ID.fullmatch(video["id"])


def validate(data):
    require(isinstance(data, dict) and isinstance(data.get("channels"), list)
            and isinstance(data.get("modes"), list) and isinstance(data.get("periods"), dict),
            "O ficheiro precisa de listas de canais, modos e períodos.")
    periods = data["periods"]
    for period, hours in periods.items():
        require(isinstance(hours, list) and len(hours) == 2 and hours[0] != hours[1]
                and all(type(hour) is int and 0 <= hour <= 1440 for hour in hours),
                f"O horário «{period}» é inválido.")
    modes = data["modes"]
    require(modes and all(isinstance(item, dict) and text(item.get("id")) and text(item.get("label"))
                          and ("categories" not in item or (isinstance(item["categories"], list)
                               and all(text(category) for category in item["categories"]))) for item in modes)
            and len({mode["id"] for mode in modes}) == len(modes)
            and any(mode.get("schedule") for mode in modes), "O catálogo precisa de modos válidos e de um modo com grelha.")
    ids, numbers = set(), set()
    for channel in data["channels"]:
        require(isinstance(channel, dict) and text(channel.get("name")) and text(channel.get("id"))
                and CHANNEL_ID.fullmatch(channel["id"]) and positive(channel.get("number"))
                and isinstance(channel.get("videos"), list), "Há um canal com dados inválidos.")
        name, identifier, number = channel["name"], channel["id"], channel["number"]
        require(identifier not in ids, "Já existe um canal com esse identificador.")
        require(number not in numbers, "Já existe um canal com esse número.")
        ids.add(identifier)
        numbers.add(number)
        videos = {}
        for video in channel["videos"]:
            require(isinstance(video, dict) and text(video.get("id")) and valid_video_source(video)
                    and text(video.get("title")) and positive(video.get("year")) and text(video.get("category")),
                    f"Há um vídeo com dados inválidos em {name}.")
            require(video["id"] not in videos, f"Já existe um vídeo com esse ID em {name}.")
            videos[video["id"]] = video
            require("durationSeconds" not in video or (positive(video["durationSeconds"]) and video["durationSeconds"] <= 604800),
                    f"A duração de «{video['title']}» tem de estar entre 1 e 604800 segundos.")
            if "publisher" in video:
                credit = video["publisher"]
                require(isinstance(credit, dict) and text(credit.get("name")) and valid_url(credit.get("url")),
                        "Os créditos precisam de um nome e de uma ligação HTTP ou HTTPS.")
            rules = video.get("schedule", [])
            require(isinstance(rules, list) and all(isinstance(rule, dict) and text(rule.get("period"))
                    and rule["period"] in periods and isinstance(rule.get("days"), list) and rule["days"]
                    and all(day in DAYS for day in rule["days"]) for rule in rules),
                    f"A grelha semanal de «{video['title']}» é inválida.")
        available_series = {item["series"] for item in videos.values() if text(item.get("series")) and item.get("durationSeconds")}
        marathons = channel.get("marathons", [])
        require(isinstance(marathons, list), f"As maratonas de {name} são inválidas.")
        for entry in marathons:
            require(isinstance(entry, dict) and text(entry.get("startDate")) and isinstance(entry.get("series"), list)
                    and ("title" not in entry or text(entry["title"]))
                    and entry["series"] and all(text(item) and item in available_series for item in entry["series"]),
                    f"Uma maratona de {name} ficaria sem episódios com duração.")
            try:
                day = DAYS[datetime.strptime(entry["startDate"], "%Y-%m-%d").weekday()]
            except ValueError:
                day = None
            require(day is not None and day == entry.get("day"), f"A data da maratona de {name} é inválida.")
        entries = channel.get("broadcasts", [])
        require(isinstance(entries, list), f"As emissões de {name} são inválidas.")
        windows = []
        for entry in entries:
            require(isinstance(entry, dict) and text(entry.get("startsAt")) and text(entry.get("videoId")),
                    f"Há uma emissão inválida em {name}.")
            video = videos.get(entry["videoId"])
            require(video and video.get("durationSeconds"), f"Cada emissão de {name} precisa de um vídeo desse canal com duração.")
            try:
                start, end = broadcast_window(entry, video)
                require(start.isoformat(timespec="milliseconds").replace("+00:00", "Z") == entry["startsAt"]
                        and entry["startsAt"].endswith(":00.000Z"), "A data da emissão é inválida.")
            except (ValueError, OverflowError):
                raise ValueError(f"A data de uma emissão de {name} é inválida.") from None
            windows.append((start, end, video["title"]))
        windows.sort()
        for previous, following in zip(windows, windows[1:]):
            require(previous[1] <= following[0], f"Emissões sobrepostas em {name} («{previous[2]}» e «{following[2]}»).")
    return data
