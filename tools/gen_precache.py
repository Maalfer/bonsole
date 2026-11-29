#!/usr/bin/env python3
"""Genera `frontend/precache-manifest.js` para el service worker de Bonsole.

Lista los recursos del "app shell" (HTML, CSS, JS, iconos) y les asigna una
versión. El despliegue lo ejecuta con la marca de tiempo del release; en local
puede ejecutarse sin argumentos.

    python3 tools/gen_precache.py [version]
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
OUT = FRONTEND / "js" / "precache-manifest.js"

# Carpetas cuyos ficheros forman parte del app shell.
INCLUDE_DIRS = ("js", "css", "icons")
# Ficheros raíz que siempre se precargan.
ROOT_FILES = ("index.html", "offline.html", "manifest.webmanifest")


def build_file_list() -> list[str]:
    files = ["/"]
    for name in ROOT_FILES:
        if (FRONTEND / name).exists():
            files.append("/" + name)
    for folder in INCLUDE_DIRS:
        base = FRONTEND / folder
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(FRONTEND)
            # Las pantallas de inicio de iOS no se usan offline: no se precargan.
            if "splash" in rel.parts:
                continue
            # El propio manifiesto se importa con importScripts, no se precarga.
            if rel.name == "precache-manifest.js":
                continue
            files.append("/" + rel.as_posix())
    # Deduplica preservando el orden.
    return list(dict.fromkeys(files))


def main() -> None:
    version = sys.argv[1] if len(sys.argv) > 1 else str(int(time.time()))
    files = build_file_list()
    # Estas dos URLs se referencian versionadas desde index.html (evita cachés
    # obsoletas de CDN/Cloudflare): el precache debe usar exactamente las mismas.
    versioned = {"/css/styles.css", "/js/main.js"}
    files = [(f + "?v=" + version) if f in versioned else f for f in files]
    body = (
        "/* Generado por tools/gen_precache.py — no editar a mano. */\n"
        f"self.BONSOLE_VERSION = {json.dumps(version)};\n"
        "self.BONSOLE_PRECACHE = "
        + json.dumps(files, indent=2)
        + ";\n"
    )
    OUT.write_text(body, encoding="utf-8")
    print(f"precache-manifest.js → {len(files)} recursos (versión {version})")


if __name__ == "__main__":
    main()
