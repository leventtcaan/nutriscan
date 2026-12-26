"""Run the real analysis service on the DRAFT rows of the product rule table, for a demo only.

A rule row counts only after two team members have reviewed it (red line 1, K6), so the product service answers
"Doğrulanamadı" today. For the demo this script starts the same service (create_app) with the draft rows of
data/kurallar/kurallar.csv switched on in memory. Nothing is written to the table and no reviewer is named: the reviewer
cells say "ekip onayı bekliyor", and every response says so in its disclaimer and coverage notes, whatever the client's
settings are. This script is the only way to do that; the product service has no such switch.

Start the app with EXPO_PUBLIC_TEST_RULES=1 next to EXPO_PUBLIC_API_URL so every result screen says so too.

Run from the repository root:
    .venv/bin/python app/scripts/demo_service.py [port]          this computer only (simulator); default port 8000
    .venv/bin/python app/scripts/demo_service.py [port] --lan    also phones on the same Wi-Fi
"""
import argparse
import csv
import pathlib
import re
import socket
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "service"))

import uvicorn  # noqa: E402

from nutriscan import config  # noqa: E402
from nutriscan.api import create_app  # noqa: E402
from nutriscan.rules import load_rules  # noqa: E402

PENDING = "ekip onayı bekliyor"
NOTICE = f"DEMO: kurallar {PENDING}."
DISCLAIMER = "Demo: kurallar ekip onayında. Teşhis değildir."


def demo_rules():
    """The product table with its drafts switched on, in memory only; retired rows stay off."""
    pending = {"durum_satir": "etkin", "kontrol_eden_1": f"{PENDING} (1)", "kontrol_eden_2": f"{PENDING} (2)"}
    return [{**row, **pending} if row["durum_satir"] == "taslak" else row for row in load_rules(include_drafts=True)]


def demo_app():
    with config.conditions_path().open(encoding="utf-8", newline="") as file:
        rows = [{**row, "kapsam_notu_tr": f"{NOTICE} {row['kapsam_notu_tr']}"} for row in csv.DictReader(file)]
    with tempfile.TemporaryDirectory() as folder:                 # create_app reads the table once, at startup
        path = pathlib.Path(folder) / "durumlar.csv"
        with path.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        return create_app(rules=demo_rules(), conditions_path=path, disclaimer=DISCLAIMER)


def lan_address():
    """This computer's address on the local network, or None. Connecting a UDP socket only picks the route: nothing is
    sent (192.0.2.1 is a documentation address, RFC 5737)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("192.0.2.1", 9))
            address = probe.getsockname()[0]
        except OSError:
            return None
    return None if address.startswith("127.") or address == "0.0.0.0" else address


def local_name(hostname=None):
    """"my-mac.local", or None. The phone finds it on any shared network, so a build keeps working when the address
    changes (school Wi-Fi, phone hotspot)."""
    name = (socket.gethostname() if hostname is None else hostname).lower()
    return name if re.fullmatch(r"[a-z0-9-]+\.local", name) else None


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="NutriScan demo service: draft rules, not a product result.")
    parser.add_argument("port", nargs="?", type=int, default=8000)
    parser.add_argument("--lan", action="store_true", help="listen on every network interface, so a phone can connect")
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    address = lan_address() if args.lan else "localhost"
    print(f"{NOTICE} Taslak satırlar yalnız bu demoda açık; ürün sonucu değildir.", flush=True)
    if args.lan:
        print("Aynı ağdaki her cihaz bağlanabilir; demo bitince kapatın (Ctrl+C).", flush=True)
    if address is None:
        print("Yerel ağ adresi bulunamadı: bilgisayarı telefonla aynı Wi-Fi ağına bağlayıp yeniden başlatın.", flush=True)
    else:
        url = f"http://{local_name() or address if args.lan else address}:{args.port}"
        if args.lan:
            print(f"Telefona yazılacak adres: {url} (sayısal hâli: http://{address}:{args.port})", flush=True)
        print(f"Uygulama: cd app && EXPO_PUBLIC_API_URL={url} EXPO_PUBLIC_TEST_RULES=1 npx expo start -c", flush=True)
    # No access log, and the service itself never logs a request body (K1).
    uvicorn.run(demo_app(), host="0.0.0.0" if args.lan else "127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
