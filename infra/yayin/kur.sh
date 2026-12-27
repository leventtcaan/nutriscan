#!/usr/bin/env bash
# Puts one version on this server without interrupting anybody.
#   staging:     ./kur.sh <commit>
#   production:  ./kur.sh <commit>@sha256:<digest>     the line that staging printed: the very same image
#   both:        ./kur.sh --geri                       back to the version before this one
# Order: fetch the image, migrate the database, start it beside the old one, wait until it is ready, try it, switch.
# If any step fails, the old version was never stopped and keeps answering.
# shellcheck source=ortak.sh
. "$(dirname "$0")/ortak.sh"

if [ "${1:-}" = "--geri" ]; then
  istenen=$(oku .onceki)
  [ -n "$istenen" ] || dur "Geri dönülecek sürüm yok."
else
  istenen=${1:-}
fi
[[ $istenen =~ ^([0-9a-f]{7,40})(@(sha256:[0-9a-f]{64}))?$ ]] || dur "Kullanım: ./kur.sh <commit>[@sha256:<digest>] ya da --geri"
commit=${BASH_REMATCH[1]} digest=${BASH_REMATCH[3]:-}

if [ -z "$digest" ]; then
  [ "$ORTAM" != production ] || dur "production'a yalnız staging'de denenen imaj girer: <commit>@sha256:<digest>"
  docker pull -q "$IMAJ:$commit" >/dev/null
  digest=$(docker image inspect "$IMAJ:$commit" --format '{{range .RepoDigests}}{{println .}}{{end}}' | grep -F "$IMAJ@" | head -1 | cut -d@ -f2)
  [ -n "$digest" ] || dur "İmajın digest'i bulunamadı."
fi
imaj="$IMAJ@$digest" surum="$commit@$digest"
docker image inspect "$imaj" >/dev/null 2>&1 || docker pull -q "$imaj" >/dev/null

eski_renk=$(oku .renk)
if [ "$eski_renk" = mavi ]; then renk=yesil; else renk=mavi; fi
# Compose needs both names even when it starts one slot.
declare -x MAVI_IMAJ="$imaj" YESIL_IMAJ="$imaj"
compose() { docker compose "$@"; }

if [ -n "$VERITABANI" ]; then
  compose --profile veritabani up -d --wait --wait-timeout 90 veritabani
  compose --profile veritabani exec -T veritabani /docker-entrypoint-initdb.d/01-roller.sh >/dev/null   # passwords from .env
  if [ -n "$(oku .surum)" ]; then ./yedek.sh; fi        # a migration cannot be undone by going back to the old image
  if [ "${1:-}" != "--geri" ]; then
    echo "Göçler:"
    # The owner's password goes only to this short-lived container, not to the service.
    compose --profile "$renk" run --rm --no-deps -T \
      -e NUTRISCAN_PRODUCTS_DSN="host=veritabani dbname=nutriscan_$ORTAM user=nutriscan_sahip password=$VT_SAHIP_PAROLASI" \
      "$renk" python -m nutriscan.products migrate
  fi
fi

vazgec() {
  echo "Sürüm $commit alınmadı: $1" >&2
  compose --profile "$renk" logs --no-log-prefix --tail 20 "$renk" >&2 || true
  compose --profile "$renk" rm -sf "$renk" >/dev/null 2>&1 || true
  [ -z "$eski_renk" ] || echo "Eski sürüm ($(oku .surum | cut -d@ -f1)) kesintisiz çalışıyor." >&2
  exit 1
}

compose --profile "$renk" up -d --no-deps --force-recreate --wait --wait-timeout 60 "$renk" || vazgec "hazır olmadı"
compose --profile "$renk" exec -T "$renk" python - "$commit" "$ORTAM" <<'P' || vazgec "deneme isteği yanlış yanıt aldı"
import json, sys, urllib.request
def call(path, body=None):
    request = urllib.request.Request("http://127.0.0.1:8000" + path, body and json.dumps(body).encode(), {"content-type": "application/json"})
    return json.load(urllib.request.urlopen(request, timeout=10))
commit, environment = sys.argv[1:]
assert call("/v1/version")["kb"].startswith(commit), "the image was built from another commit"
assert call("/healthz")["environment"] == environment
condition = call("/v1/conditions")["conditions"][0]["condition_id"]
assert len(call("/v1/analyses", {"ingredients_text": "şeker", "conditions": [condition]})["results"]) == 1
P

eski_hedef=$(oku caddy/hedef.caddy)
echo "reverse_proxy $renk:8000" > caddy/hedef.caddy
if ! { compose up -d --wait --wait-timeout 60 caddy && compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile; }; then
  [ -z "$eski_hedef" ] || echo "$eski_hedef" > caddy/hedef.caddy
  vazgec "vekil sunucu yeni sürüme geçemedi"
fi

echo "$renk" > .renk
if [ "$(oku .surum)" != "$surum" ]; then
  [ -z "$(oku .surum)" ] || cp .surum .onceki
  echo "$surum" > .surum
fi
if [ -n "$eski_renk" ]; then       # requests that were already running are allowed to finish
  compose --profile "$eski_renk" stop "$eski_renk" >/dev/null
  compose --profile "$eski_renk" rm -f "$eski_renk" >/dev/null
fi

echo "Çalışan sürüm: $commit ($ORTAM, $renk)"
if [ "$ORTAM" = staging ]; then
  echo "Denedikten sonra production'da çalıştırılacak satır:"
  echo "./kur.sh $surum"
fi
