"""Consulta os metadados públicos de incorporação de um vídeo do YouTube."""

import json
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from internet_archive import watch_url


def check_video(video_id):
    query = urlencode({"url": watch_url({"id": video_id}), "format": "json"})
    request = Request(f"https://www.youtube.com/oembed?{query}", headers={"Accept": "application/json"})
    try:
        with urlopen(request, timeout=12) as response:
            info = json.loads(response.read(65_537))
    except HTTPError as error:
        error.close()
        if error.code == 429:
            return {"status": "limited", "message": "O YouTube limitou as consultas. Tenta novamente mais tarde."}
        if error.code in (401, 404, 410):
            return {"status": "review", "message": "O YouTube não devolveu dados de incorporação para este vídeo."}
        return {"status": "unknown", "message": f"O YouTube respondeu com HTTP {error.code}."}
    except (OSError, ValueError):
        return {"status": "unknown", "message": "Não foi possível consultar o YouTube."}
    if not isinstance(info, dict) or info.get("type") != "video" or not info.get("html"):
        return {"status": "unknown", "message": "O YouTube devolveu uma resposta inesperada."}
    return {"status": "found", "message": "O YouTube devolveu dados de incorporação."}
