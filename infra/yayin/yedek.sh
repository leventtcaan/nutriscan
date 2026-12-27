#!/usr/bin/env bash
# Backs up the product database.
#   ./yedek.sh          writes yedek/<environment>-<time>.dump and keeps the newest 14
#   ./yedek.sh --dene   restores the newest file into a temporary database and compares the row counts
# A backup that has never been restored is only a hope: run --dene every month.
# shellcheck source=ortak.sh
. "$(dirname "$0")/ortak.sh"
[ -n "$VERITABANI" ] || dur "Bu ortamda veritabanı yok."
mkdir -p yedek && chmod 700 yedek
vt="nutriscan_$ORTAM"
icerde() { docker compose --profile veritabani exec -T veritabani "$@"; }
sayilar() {
  icerde psql -U postgres -d "$1" -XAt -v ON_ERROR_STOP=1 -c "SELECT format('SELECT %L, count(*) FROM %I.%I', schemaname||'.'||tablename, schemaname, tablename)
    FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1" | while read -r sorgu; do
      icerde psql -U postgres -d "$1" -XAt -v ON_ERROR_STOP=1 -c "$sorgu" </dev/null
  done
}

if [ "${1:-}" != "--dene" ]; then
  dosya="yedek/$ORTAM-$(date -u +%Y%m%dT%H%M%SZ).dump"
  icerde pg_dump -U postgres -Fc "$vt" > "$dosya.yarim"
  mv "$dosya.yarim" "$dosya"
  find yedek -name "$ORTAM-*.dump" | sort -r | tail -n +15 | while read -r eski; do rm -- "$eski"; done
  echo "Yedek: $dosya ($(wc -c < "$dosya") bayt)"
  exit
fi

son=$(find yedek -name "$ORTAM-*.dump" | sort | tail -1)
[ -n "$son" ] || dur "Denenecek yedek yok."
deneme="deneme_geri_yukleme"
trap 'icerde dropdb -U postgres --if-exists --force "$deneme"' EXIT
icerde dropdb -U postgres --if-exists --force "$deneme"
icerde createdb -U postgres "$deneme"
icerde pg_restore -U postgres --exit-on-error -d "$deneme" < "$son"
geri=$(sayilar "$deneme")
[ -n "$geri" ] || { echo "Yedekten hiç tablo çıkmadı: $son" >&2; exit 1; }
echo "$geri"
[ "$geri" = "$(sayilar "$vt")" ] || { echo "Satır sayıları canlı veritabanından farklı. Yedekten sonra veri yüklendiyse beklenir; değilse yedek bozuk." >&2; exit 1; }
echo "Geri yükleme denendi, satır sayıları aynı: $son"
