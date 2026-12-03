"""Lê e publica o catálogo nas duas branches main da Tuga Retro TV."""

import hashlib
import os
import subprocess
from threading import Lock


PRIMARY = "https://github.com/tugaretrotv/tugaretrotv.github.io"
MIRROR = "https://github.com/smelbravo/tuga-retro-tv"
MAIN = "refs/heads/main"


class CatalogueConflict(Exception):
    pass


class GitError(Exception):
    pass


def version(data):
    return '"' + hashlib.sha256(data).hexdigest() + '"'


def git(directory, *args, check=True):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
    try:
        result = subprocess.run(
            ["git", "-C", str(directory), *args], env=env, capture_output=True, timeout=60,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except FileNotFoundError as error:
        raise GitError("Instala o Git para abrir o catálogo.") from error
    except subprocess.TimeoutExpired as error:
        raise GitError("O Git demorou demasiado a responder.") from error
    if check and result.returncode:
        detail = result.stderr.decode("utf-8", errors="replace").strip()
        raise GitError(detail or "O Git não conseguiu concluir a operação.")
    return result


class Catalogue:
    def __init__(self, source, directory, primary=PRIMARY, mirror=MIRROR):
        self.source = source
        self.directory = directory
        self.primary = primary
        self.mirror = mirror
        self.lock = Lock()
        git(source, "clone", "--no-checkout", "--shared", "--quiet", str(source), str(directory))

    def _head(self, repo):
        git(self.directory, "fetch", "--quiet", "--no-tags", repo, MAIN)
        return self._read("rev-parse", "FETCH_HEAD").decode().strip()

    def _read(self, *args):
        return git(self.directory, *args).stdout

    def load(self):
        with self.lock:
            return self._read("show", f"{self._head(self.primary)}:videos.json")

    def publish(self, expected, data):
        with self.lock:
            primary = self._head(self.primary)
            current = self._read("show", f"{primary}:videos.json")
            if data != current and expected != version(current):
                raise CatalogueConflict(
                    "O catálogo do principal mudou desde a base do rascunho. "
                    "Exporta o rascunho e revê as versões antes de publicar."
                )
            mirror = self._head(self.mirror)
            if git(self.directory, "merge-base", "--is-ancestor", mirror, primary, check=False).returncode:
                raise CatalogueConflict(
                    "A main do secundário contém commits que ainda não estão no principal. "
                    "As duas branches precisam de ser conciliadas antes de publicar."
                )

            commit = primary
            if data != current:
                name = git(self.source, "config", "--get", "user.name").stdout.decode("utf-8").strip()
                email = git(self.source, "config", "--get", "user.email").stdout.decode("utf-8").strip()
                self._read("checkout", "--quiet", "--detach", "--force", primary)
                (self.directory / "videos.json").write_bytes(data)
                self._read("add", "--", "videos.json")
                self._read("-c", f"user.name={name}", "-c", f"user.email={email}",
                           "commit", "--quiet", "-m", "Atualizar o catálogo da Tuga Retro TV")
                commit = self._read("rev-parse", "HEAD").decode().strip()

            refspec = f"{commit}:{MAIN}"
            if commit != primary:
                self._read("push", "--quiet", self.primary, refspec)
            if commit != mirror:
                try:
                    self._read("push", "--quiet", self.mirror, refspec)
                except GitError as error:
                    raise GitError(
                        f"O principal já contém {commit[:7]}. A sincronização do secundário falhou. "
                        f"Volta a publicar este rascunho para repetir a sincronização. {error}"
                    ) from error
            return {"version": version(data), "commitUrl": f"{PRIMARY}/commit/{commit}"}
