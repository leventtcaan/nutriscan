#!/bin/bash
# Installs or updates the demo: bash infra/demo/kur.sh <ssh name> <products dsn on this computer>
# Sends the committed code, the product data and nothing else. The proxy is changed by hand (README.md).
set -euo pipefail
sunucu=$1; kaynak=$2; kok=$(cd "$(dirname "$0")/../.." && pwd); surum=$(git -C "$kok" rev-parse --short HEAD); yer=nutriscan-demo
pg_dump=/opt/homebrew/opt/postgresql@18/bin/pg_dump; [ -x "$pg_dump" ] || pg_dump=pg_dump      # not older than the database (18)

ssh "$sunucu" "mkdir -p -m 700 $yer"
git -C "$kok" archive HEAD service data .dockerignore | ssh "$sunucu" "rm -rf $yer/kod && mkdir $yer/kod && tar x -C $yer/kod"
git -C "$kok" archive HEAD:infra/demo | ssh "$sunucu" "tar x -C $yer"
git -C "$kok" show HEAD:app/scripts/demo_service.py | ssh "$sunucu" "cat > $yer/demo_service.py"
"$pg_dump" -Fc --no-owner --no-acl -n products "$kaynak" | ssh "$sunucu" "umask 077; cat > $yer/urun.dump"

ssh "$sunucu" "SURUM=$surum bash -s" <<'UZAK'
set -euo pipefail
cd ~/nutriscan-demo; umask 077
if [ ! -f .env ]; then
  ag=keel_edge
  { for ad in YONETICI OKUR YAZAR; do echo "${ad}_PAROLASI=$(openssl rand -hex 24)"; done
    echo "ANAHTAR=$(openssl rand -hex 12)"; echo "VEKIL_AG_ADI=$ag"
    echo "VEKIL_AGI=$(docker network inspect "$ag" -f '{{(index .IPAM.Config 0).Subnet}}')"; } > .env
fi
sed -i '/^SURUM=/d' .env; echo "SURUM=$SURUM" >> .env; set -a; . ./.env; set +a
docker build -q -t "nutriscan-demo:$SURUM" --build-arg "GIT_REVISION=$SURUM" -f kod/service/Dockerfile kod
docker compose up -d --wait --quiet-pull veritabani
sql() { docker compose exec -T veritabani psql -qv ON_ERROR_STOP=1 -U postgres -d nutriscan_demo "$@"; }
# What the demo read itself is kept: the rest comes from the new dump. Nothing may be read meanwhile, and a copy that an
# interrupted run left behind is the only one there is.
docker compose stop servis < /dev/null
sql -c "CREATE SCHEMA IF NOT EXISTS sakla" -c "DO \$\$ BEGIN IF to_regclass('products.read_pack') IS NOT NULL AND to_regclass('sakla.read_pack') IS NULL THEN
  CREATE TABLE sakla.read_pack AS TABLE products.read_pack; END IF; END \$\$" < /dev/null      # or it would swallow the rest of this script
docker compose exec -T veritabani pg_restore -U postgres -d nutriscan_demo --clean --if-exists --no-owner --single-transaction < urun.dump
sql <<SQL
DO \$\$ BEGIN
  IF to_regclass('sakla.read_pack') IS NOT NULL THEN INSERT INTO products.read_pack SELECT * FROM sakla.read_pack ON CONFLICT DO NOTHING; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'okur') THEN CREATE ROLE okur LOGIN; CREATE ROLE yazar LOGIN; END IF;
END \$\$;
DROP SCHEMA sakla CASCADE;
ALTER ROLE okur PASSWORD '$OKUR_PAROLASI'; ALTER ROLE yazar PASSWORD '$YAZAR_PAROLASI';
GRANT USAGE ON SCHEMA products TO okur, yazar; GRANT SELECT ON ALL TABLES IN SCHEMA products TO okur, yazar;
GRANT INSERT, UPDATE ON products.read_pack TO yazar;
SQL
rm urun.dump
docker compose up -d --wait servis
docker compose ps --format '{{.Service}} {{.Status}}'
UZAK
