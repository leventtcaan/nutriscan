# shellcheck shell=bash
# Read by the other scripts: settings of this server, checked before anything is touched.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

dur() { echo "DUR: $*" >&2; exit 2; }

[ -f .env ] || dur "Önce: cp .env.example .env, sonra içini doldur."
[ -z "$(find .env -perm /077)" ] || dur ".env'i başkaları okuyabiliyor. Düzelt: chmod 600 .env"
set -a
# shellcheck source=/dev/null
. ./.env
set +a

case "${ORTAM:-}" in staging | production) ;; *) dur "ORTAM staging ya da production olmalı." ;; esac
[ -n "${ALAN_ADI:-}" ] || dur "ALAN_ADI boş."
[ -n "${IMAJ:-}" ] || dur "IMAJ boş."
dolu=0
for ad in VT_YONETICI_PAROLASI VT_SAHIP_PAROLASI VT_OKUMA_PAROLASI; do
  deger=${!ad:-}
  [ -z "$deger" ] && continue
  dolu=$((dolu + 1))
  # Only these characters, so that a password can never change the meaning of the connection string.
  [[ $deger =~ ^[A-Za-z0-9]{24,}$ ]] || dur "$ad en az 24 harf ve rakam olmalı (openssl rand -hex 24)."
done
case $dolu in 0) VERITABANI= ;; 3) VERITABANI=1 ;; *) dur "Veritabanı parolalarının üçü de dolu ya da üçü de boş olmalı." ;; esac
export VERITABANI

oku() { cat "$1" 2>/dev/null || true; }
