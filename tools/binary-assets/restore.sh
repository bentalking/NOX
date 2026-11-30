#!/usr/bin/env bash
# Stellt Binärdateien (Icons, Splash, gradle-wrapper.jar, gradlew-Rechte/CRLF) aus binary-assets.tgz.b64 wieder her.
# Grund: Der Branch wurde über die GitHub-API gepusht, die nur Textdateien übertragen kann.
# Einmal ausführen (vom Repo-Root aus), danach können die Dateien normal committet werden:
#   bash tools/binary-assets/restore.sh && git add -A && git commit -m "Binärdateien wiederhergestellt"
set -euo pipefail
cd "$(dirname "$0")/../.."
base64 -d tools/binary-assets/binary-assets.tgz.b64 | tar xzf -
chmod +x NOX-Android-Studio/web/android/gradlew 2>/dev/null || true
echo "Binärdateien wiederhergestellt:"
base64 -d tools/binary-assets/binary-assets.tgz.b64 | tar tzf - | wc -l
