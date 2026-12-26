#!/usr/bin/env bash
# Puts one version of the service on this server.
#   ./kur.sh            the current commit
#   ./kur.sh <commit>   that commit
#   ./kur.sh --geri     back to the version before this one (no build, a few seconds)
# Only committed files are built. If the new version does not answer, the old one is started again and this exits 1.
set -euo pipefail
cd "$(dirname "$0")"

[ -f .env ] || { echo "Önce: cp .env.example .env ve ALAN_ADI'nı yaz." >&2; exit 2; }
running=$(cat .surum 2>/dev/null || true)

if [ "${1:-}" = "--geri" ]; then
  version=$(cat .onceki 2>/dev/null || true)
  [ -n "$version" ] || { echo "Geri dönülecek sürüm yok." >&2; exit 2; }
else
  version=$(git rev-parse --short=12 --verify "${1:-HEAD}^{commit}")
fi

if ! docker image inspect "nutriscan-api:$version" >/dev/null 2>&1; then
  git -C "$(git rev-parse --show-toplevel)" archive --format=tar "$version" |
    docker build -f service/Dockerfile --build-arg "GIT_REVISION=$version" -t "nutriscan-api:$version" -
fi

start() {
  SURUM=$1 docker compose up -d --wait --wait-timeout 90 &&
    SURUM=$1 docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile &&
    SURUM=$1 docker compose exec -T api python -c "
import json, sys, urllib.request
kb = json.load(urllib.request.urlopen('http://127.0.0.1:8000/v1/version', timeout=5))['kb']
sys.exit(0 if kb.startswith(sys.argv[1]) else 'running version is ' + kb)" "$1"
}

if ! start "$version"; then
  echo "Sürüm $version açılmadı." >&2
  if [ -n "$running" ] && [ "$running" != "$version" ]; then
    start "$running" && echo "Eski sürüm ($running) yeniden çalışıyor." >&2
  fi
  exit 1
fi

if [ "$running" != "$version" ]; then
  [ -z "$running" ] || echo "$running" > .onceki
  echo "$version" > .surum
fi
# Keep this version and the one to go back to; older images only fill the disk.
docker image ls nutriscan-api --format '{{.Tag}}' | while read -r tag; do
  if [ "$tag" != "$version" ] && [ "$tag" != "$(cat .onceki 2>/dev/null)" ]; then
    docker image rm "nutriscan-api:$tag" >/dev/null || true
  fi
done
echo "Çalışan sürüm: $version"
