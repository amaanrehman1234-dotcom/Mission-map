#!/usr/bin/env bash
# usage: ./deploy.sh <path-to-public-repo-clone>  (static files only; Pages serves it)
set -euo pipefail
T="${1:?usage: ./deploy.sh <path-to-public-repo-clone>}"; [ -d "$T/.git" ] || { echo "not a git clone: $T"; exit 1; }
cd "$(dirname "$0")"
sed -i.bak "s/^const V = 'mm-[^']*'/const V = 'mm-$(date +%Y%m%d%H%M%S)'/" sw.js && rm -f sw.js.bak
mkdir -p "$T/js" "$T/icons" "$T/vendor"
cp index.html style.css nav.css manifest.webmanifest sw.js "$T/"
cp js/*.js js/mapstyle.json "$T/js/"; cp icons/*.png "$T/icons/"; cp -R vendor/. "$T/vendor/"
if grep -rEq 'GOCSPX|key=[A-Za-z0-9]{32}' "$T" --exclude-dir=.git; then echo "ABORT: secret pattern found in $T"; exit 1; fi
cd "$T" && git add -A && git commit -m "deploy $(date +%F)" && git push
