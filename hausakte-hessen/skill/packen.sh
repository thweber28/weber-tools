#!/usr/bin/env bash
# Kopiert die aktuellen Dateien in den Skill-Ordner und packt hausakte-hessen.zip (zum Hochladen in claude.ai: Einstellungen > Skills).
set -euo pipefail
cd "$(dirname "$0")"
cp ../hausakte.mjs hausakte-hessen/scripts/
cp ../PROMPT.md ../REGELN.md ../PLAN-bplan.md ../PLAN-wertermittlung.md hausakte-hessen/references/
rm -f hausakte-hessen.zip
python3 -c "import shutil; shutil.make_archive('hausakte-hessen', 'zip', '.', 'hausakte-hessen')"
echo "gepackt: $(pwd)/hausakte-hessen.zip"
