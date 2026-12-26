#!/bin/zsh
# Demo servisini açar, telefonun bulacağı adresi yazar ve demodan önce kendini sınar. Kapatmak için Ctrl+C.
cd "${0:A:h}/.." || exit 1
PORT="${1:-8000}"
PY=.venv/bin/python
[ -x "$PY" ] || { echo "Önce kurulum: python3 -m venv .venv && .venv/bin/pip install -e 'service[test]'"; exit 1; }
# Bağlanmayı dener: lsof, sistemin tuttuğu portları göstermeyebilir.
$PY -c "import socket,sys; s=socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(('0.0.0.0', int(sys.argv[1])))" "$PORT" 2>/dev/null \
  || { echo "$PORT portu dolu. Eski demo penceresi açık olabilir; kapatın ya da başka port verin (uygulama 8000'i arar)."; exit 1; }

$PY app/scripts/demo_service.py "$PORT" --lan &
SERVIS=$!
trap 'kill $SERVIS 2>/dev/null' EXIT INT TERM
for i in {1..40}; do curl -sf "http://localhost:$PORT/healthz" >/dev/null && break; sleep 0.25; done
kill -0 $SERVIS 2>/dev/null || { echo "Servis açılamadı; nedeni yukarıda."; exit 1; }

echo "\nDeneme:"
$PY - "$PORT" <<'P' || { echo "\nDEMOYA ÇIKMA: yukarıdaki satırlardan biri beklenenden farklı."; exit 1; }
import json, sys, urllib.request
base = f"http://localhost:{sys.argv[1]}"
cases = [("Buğday unu, şeker, tuz. Eser miktarda süt içerebilir.", {"colyak": "NOT_SUITABLE", "laktoz_intoleransi": "CAUTION"}),
         ("Yulaf, tuz. Glutensiz.", {"colyak": "NOT_SUITABLE"}),
         ("Mısır, tuz", {"colyak": "UNVERIFIED"}),
         ("Pirinç unu, su. Glutensiz.", {"colyak": "NO_ISSUE_FOUND"})]
failed = False
for text, wanted in cases:
    request = urllib.request.Request(base + "/v1/analyses", headers={"content-type": "application/json"},
                                     data=json.dumps({"ingredients_text": text, "conditions": list(wanted)}).encode())
    answer = json.load(urllib.request.urlopen(request, timeout=10))
    for result in answer["results"]:
        ok = result["outcome"] == wanted[result["condition_id"]]
        failed |= not ok
        print(f"  {'tamam ' if ok else 'YANLIŞ'}  {text:56} {result['condition_id']:20} {result['outcome_label_tr']}")
if "Demo" not in answer["disclaimer"]:
    failed = True
    print("  YANLIŞ  yanıtta demo uyarısı yok")
sys.exit(failed)
P
AD="$(scutil --get LocalHostName 2>/dev/null | tr '[:upper:]' '[:lower:]').local"
curl -sf --max-time 5 "http://$AD:$PORT/healthz" >/dev/null && echo "  tamam   telefonun kullanacağı ad: http://$AD:$PORT" \
  || echo "  DİKKAT  $AD adına ulaşılamadı. Güvenlik duvarı Python'a izin veriyor mu?"
echo "\nTelefonun Safari'sinde http://$AD:$PORT/healthz açılıyorsa hazırsınız. Bu pencere açık kalsın.\n"
caffeinate -i -w $SERVIS &
wait $SERVIS
