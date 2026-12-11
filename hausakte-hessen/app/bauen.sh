#!/bin/sh
# Baut app/hausakte-app.html: bettet hausakte.mjs (Base64) und den Programmstand ein.
set -e
cd "$(dirname "$0")/.."
B64=$(base64 -w0 hausakte.mjs)
STAND="$(date +%Y-%m-%d) · $(sha256sum hausakte.mjs | cut -c1-8)"
python3 - "$B64" "$STAND" <<'PY'
import sys
s=open('app/hausakte-app.src.html',encoding='utf8').read()
s=s.replace('__SKRIPT_B64__',sys.argv[1]).replace('__SKRIPT_STAND__',sys.argv[2])
open('app/hausakte-app.html','w',encoding='utf8').write(s)
PY
echo "gebaut: app/hausakte-app.html ($STAND)"
