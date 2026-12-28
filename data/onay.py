"""Review of draft rows: names, links and rules (K6, K8). Usage: data/README.md › Onay.

    python data/onay.py hazirla <products.jsonl>     builds the review page in var/onay/ (git-ignored)
    python data/onay.py sun [--lan]                  serves it, so a phone can open it; answers are saved on this computer
    python data/onay.py isle <answers.json>          writes ONE person's answers into the tables
    python data/onay.py esitle                       recomputes the review cells from the recorded decisions (after a merge)
    python data/onay.py denetle                      every active row must be backed by two recorded decisions

What makes a row active is fixed here and never typed by hand:
  - two different people said "doğru", neither of them the row's author, and nobody's last word is "yanlış";
  - only decisions in data/onay_kararlari.csv count; a name typed into a table does not;
  - a decision belongs to the exact content that was shown (for a rule, its source record too): it does not carry over;
  - answers are applied by the person who gave them (git identity), or reported by a team member with --bildir; the
    record then says who reported them;
  - `kb validate` must stay clean, otherwise the row stays a draft.
The decision file is append-only; the review cells in the tables are derived from it.
"""
import argparse
import csv
import datetime
import hashlib
import http.server
import io
import json
import pathlib
import secrets
import shutil
import subprocess
import sys
import tempfile
from collections import defaultdict
from dataclasses import dataclass

from nutriscan import kb

DATA = pathlib.Path(__file__).resolve().parent
OUT = DATA.parent / "var" / "onay"
LOG = "onay_kararlari.csv"
LOG_COLUMNS = ("tarih", "kisi", "tur", "anahtar", "icerik", "karar", "not")
YES, NO, UNSURE = "dogru", "yanlis", "emin_degilim"
PEOPLE = {           # name in the tables (GitHub login) → names in Git history
    "leventtcaan": {"leventtcaan", "Levent Can Ceylan"},
    "HilalHocaoglu": {"HilalHocaoglu", "Şükran Hilal Hocaoğlu"},
    "ozankrds": {"ozankrds", "Ozan Karadaş"},
}
WAITING, DISPUTED = "taslak — 2 kişi onayı bekliyor", "taslak — itiraz var"


@dataclass(frozen=True)
class Table:
    path: str
    key: tuple
    reviewers: tuple
    status: str
    ignored: tuple = ()          # columns that are not content, besides the reviewers and the status


TABLES = {
    "yazim": Table("sozluk/ekip_esanlamli.csv", ("kavram_id", "metin", "dil"), ("onaylayan_1", "onaylayan_2"), "durum"),
    "bag": Table("sozluk/ekip_ust_kavram.csv", ("kavram_id", "ust_id"), ("onaylayan_1", "onaylayan_2"), "durum"),
    "ad": Table("sozluk/ekip_ad.csv", ("kavram_id",), ("onaylayan_1", "onaylayan_2"), "durum"),
    "kural": Table("kurallar/kurallar.csv", ("kural_id",), ("kontrol_eden_1", "kontrol_eden_2"), "durum_satir", ("kontrol_tarihi",)),
}


class Refused(Exception):
    """The answers cannot be applied as they are; the message says why."""


def row_key(table, row):
    return "|".join(row[column] for column in table.key)


def content(table, row):
    skipped = {*table.reviewers, table.status, *table.ignored}
    text = json.dumps({k: v for k, v in row.items() if k not in skipped}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def digest_of(kind, row, sources):
    """What an approval is bound to. A rule is read against its source, so a new edition or address asks for a new look."""
    source = sources.get(row["kaynak_id"], {}) if kind == "kural" else {}
    text = json.dumps([content(TABLES[kind], row), *(source.get(c, "") for c in ("baslik", "url", "surum_tarihi"))], ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def read_sources(data):
    return {row["kaynak_id"]: row for row in read(data / "kaynaklar.csv")}


def read_log(data):
    return read(data / LOG) if (data / LOG).is_file() else []


def read(path):
    with open(path, encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def is_active(row, table):
    return row[table.status].startswith("etkin")


def person_of(git_name):
    return next((person for person, names in PEOPLE.items() if git_name in names), None)


def authors(data=DATA):
    """{(kind, key, content): person or None}: who first committed exactly this content. Not `git blame`: after an approval
    is written, blame names the person who wrote the approval."""
    def git(*arguments):
        return subprocess.run(["git", "-C", str(data), *arguments], check=True, capture_output=True, text=True).stdout

    if git("rev-parse", "--is-shallow-repository").strip() == "true":
        raise Refused("Git geçmişi eksik (shallow clone); satırın yazarı bulunamaz. `git fetch --unshallow` çalıştırın.")
    found = {}
    for kind, table in TABLES.items():
        for line in git("log", "--reverse", "--format=%H%x09%an", "--", table.path).splitlines():
            commit, name = line.split("\t")
            old = subprocess.run(["git", "-C", str(data), "show", f"{commit}:./{table.path}"], capture_output=True, text=True)
            if old.returncode:
                continue                                  # the commit deleted the file
            for row in csv.DictReader(io.StringIO(old.stdout)):
                if all(row.get(column) is not None for column in table.key):
                    # An author cell in the row (rules) says more than who committed it.
                    found.setdefault((kind, row_key(table, row), content(table, row)), row.get("yazan") or person_of(name))
    return found


def last_words(log, kind, key, digest):
    """{person: decision}: each person's latest decision on this exact content."""
    return {entry["kisi"]: entry["karar"] for entry in log
            if entry["kisi"] in PEOPLE and (entry["tur"], entry["anahtar"], entry["icerik"]) == (kind, key, digest)}


def times_decided(log, person, kind, key, digest):
    return sum((e["kisi"], e["tur"], e["anahtar"], e["icerik"]) == (person, kind, key, digest) for e in log)


def _reviewed(row, table, words, author, day):
    """The row's review cells as the recorded decisions make them. An older name without a recorded decision stays
    visible while there is room, but it does not count."""
    counted = [person for person, word in words.items() if word == YES and person != author]
    older = [row[column] for column in table.reviewers if row[column] and row[column] not in words and row[column] != author]
    disputed, active = NO in words.values(), len(counted) >= 2 and NO not in words.values()
    if table.status == "durum_satir":
        date = row["kontrol_tarihi"] if row[table.status] == "etkin" and row["kontrol_tarihi"] else day
        status, extra = "etkin" if active else "taslak", {"kontrol_tarihi": date if active else ""}
    else:
        status, extra = "etkin" if active else DISPUTED if disputed else WAITING, {}
    return {**dict(zip(table.reviewers, (counted + older + ["", ""])[:2])), table.status: status, **extra}


def _records(text):
    """The file's CSV records with their own line ends; a quoted cell may hold a line break."""
    record = ""
    for line in text.splitlines(keepends=True):
        record += line
        if record.count('"') % 2 == 0:
            yield record
            record = ""
    if record:
        yield record


def _rewrite(path, table, changes):
    """Change only the review cells of the rows in `changes`; every other byte of the file stays."""
    records = list(_records(path.read_bytes().decode("utf-8")))
    header = next(csv.reader([records[0]]))
    for number, record in enumerate(records[1:], 1):
        if not record.strip():
            continue
        row = dict(zip(header, next(csv.reader(io.StringIO(record, newline="")))))
        if (new := changes.get(row_key(table, row))) and any(row[column] != value for column, value in new.items()):
            out = io.StringIO()
            csv.writer(out, lineterminator=record[len(record.rstrip("\r\n")):]).writerow([{**row, **new}[c] for c in header])
            records[number] = out.getvalue()
    path.write_bytes("".join(records).encode("utf-8"))


def _derive(data, log, known_authors, day):
    """Write the review cells of every row that has a decision on its present content; returns {(kind, key): cells} and
    the rows that have their two approvals but fail the validator."""
    sources, decided = read_sources(data), {(e["tur"], e["anahtar"], e["icerik"]) for e in log}
    cells = {}
    for kind, table in TABLES.items():
        for row in read(data / table.path):
            key, digest = row_key(table, row), digest_of(kind, row, sources)
            author = known_authors.get((kind, key, content(table, row)))
            if (kind, key, digest) in decided and author and row[table.status] != "emekli":
                cells[kind, key] = _reviewed(row, table, last_words(log, kind, key, digest), author, day)
    before = {(i.code, i.path, i.row) for i in kb.validate(data).errors}
    blocked = {}
    while True:
        with tempfile.TemporaryDirectory() as folder:
            trial = pathlib.Path(folder) / "data"
            shutil.copytree(data, trial)
            for kind, table in TABLES.items():
                _rewrite(trial / table.path, table, {key: new for (k, key), new in cells.items() if k == kind})
            errors = [i for i in kb.validate(trial).errors if (i.code, i.path, i.row) not in before]
        if not errors:
            break
        culprits = {(kind, key): issue.message for issue in errors for (kind, key), new in cells.items()
                    if issue.path == TABLES[kind].path and issue.row in key.split("|") and new[TABLES[kind].status] == "etkin"}
        if not culprits:
            raise Refused(f"Bilgi tabanı denetimi geçmedi: {errors[0].message}")
        for kind, key in culprits:
            cells[kind, key].update({"durum_satir": "taslak", "kontrol_tarihi": ""} if kind == "kural" else {"durum": WAITING})
        blocked.update(culprits)
    for kind, table in TABLES.items():
        _rewrite(data / table.path, table, {key: new for (k, key), new in cells.items() if k == kind})
    return cells, blocked


def _outcome(cells, blocked, only=None):
    out = {"etkin satır": [key for (kind, key), new in cells.items()
                           if new[TABLES[kind].status] == "etkin" and (only is None or (kind, key) in only)]}
    if blocked:
        out["iki onayı var ama denetimden geçmedi, taslak kaldı"] = [f"{key}: {message}" for (_, key), message in blocked.items()]
    return out


def reconcile(data=DATA, known_authors=None, day=None):
    """Recompute the cells from the decisions alone. It adds no decision, so anyone may run it, e.g. after two branches merge."""
    known_authors = authors(data) if known_authors is None else known_authors
    return _outcome(*_derive(data, read_log(data), known_authors, day or datetime.date.today().isoformat()))


def apply(answers, identity, data=DATA, known_authors=None, day=None, reported=False):
    """Record one person's answers and derive the review cells; returns a summary.

    `reported`: a team member passes on what the person decided. The record then names who reported it."""
    day = day or datetime.date.today().isoformat()
    person = answers.get("kisi")
    if person not in PEOPLE:
        raise Refused(f"Ekipte böyle biri yok: {person!r}. Beklenen: {', '.join(PEOPLE)}.")
    if reported and identity not in PEOPLE:
        raise Refused("Onayı bildiren kişi ekip listesinde yok.")
    if identity != person and not reported:
        raise Refused(f"Bu cevaplar {person} adına, ama bu bilgisayardaki Git kimliği {identity or 'tanınmıyor'}. "
                      "Cevapları veren kişi kendi bilgisayarında işler; onun adına bildiriyorsanız `--bildir` ekleyin.")
    known_authors = authors(data) if known_authors is None else known_authors
    sources = read_sources(data)
    current = {(kind, row_key(table, row)): row for kind, table in TABLES.items() for row in read(data / table.path)}
    log, summary, touched, added = read_log(data), defaultdict(list), set(), []
    for answer in answers["kararlar"]:
        kind, key, digest, word = (answer[k] for k in ("tur", "anahtar", "icerik", "karar"))
        if word not in (YES, NO, UNSURE):
            raise Refused(f"Geçersiz karar: {word!r}.")
        row = current.get((kind, key))
        if row is None or digest_of(kind, row, sources) != digest:
            summary["satır ya da kaynağı değişmiş, yeniden bakılmalı"].append(key)
        elif (author := known_authors.get((kind, key, content(TABLES[kind], row)))) is None:
            summary["yazarı bilinmiyor (satır henüz commit edilmemiş)"].append(key)
        elif author == person and word != NO:
            summary["kendi satırı, onaylayamaz"].append(key)
        elif row.get("durum_satir") == "emekli":
            summary["emekli satır"].append(key)
        elif last_words(log, kind, key, digest).get(person) == word:
            touched.add((kind, key))                      # already recorded; the cells are still derived again
        elif answer.get("onceki", 0) != times_decided(log, person, kind, key, digest):
            summary["bu satırda daha yeni bir kararın var; sayfayı yeniden hazırla"].append(key)
        else:
            touched.add((kind, key))
            added.append({"tarih": day, "kisi": person, "tur": kind, "anahtar": key, "icerik": digest, "karar": word,
                          "not": "; ".join(filter(None, [f"{identity} bildirdi" if identity != person else "",
                                                 " ".join(str(answer.get("not") or "").split())[:300]]))})
            log.append(added[-1])
    cells, blocked = _derive(data, log, known_authors, day)
    if added:
        with open(data / LOG, "w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, LOG_COLUMNS, lineterminator="\n")
            writer.writeheader()
            writer.writerows(log)
    return {**summary, "kaydedilen karar": [entry["anahtar"] for entry in added], **_outcome(cells, blocked, touched)}


def unbacked(data=DATA, known_authors=None):
    """Active rows without two recorded "doğru" decisions on their present content by people other than the author."""
    active = [(kind, table, row) for kind, table in TABLES.items() for row in read(data / table.path) if is_active(row, table)]
    if not active:
        return []
    known_authors = authors(data) if known_authors is None else known_authors
    log, sources = read_log(data), read_sources(data)
    out = []
    for kind, table, row in active:
        key, digest = row_key(table, row), digest_of(kind, row, sources)
        words, author = last_words(log, kind, key, digest), known_authors.get((kind, key, content(table, row)))
        if author is None or NO in words.values() or sum(w == YES and p != author for p, w in words.items()) < 2:
            out.append(f"{table.path}: {key}")
    return out


def serve(folder, address, port, report=print):
    """The page and one place to send answers to. The random path keeps other devices on the network out."""
    token = secrets.token_urlsafe(9)

    class Handler(http.server.BaseHTTPRequestHandler):
        def _send(self, status, body=b"", kind="text/plain; charset=utf-8"):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path != f"/{token}/":
                return self._send(404)
            self._send(200, (folder / "onay.html").read_bytes(), "text/html; charset=utf-8")

        def do_POST(self):
            length = self.headers.get("Content-Length", "")
            if self.path != f"/{token}/cevap" or not length.isdecimal() or int(length) > 2_000_000:
                return self._send(404)
            try:
                answers = json.loads(self.rfile.read(int(length)))
                person = answers["kisi"]
                if person not in PEOPLE or not isinstance(answers["kararlar"], list):
                    raise ValueError
            except (ValueError, KeyError, TypeError):
                return self._send(422)
            (folder / f"cevap-{person}.json").write_text(json.dumps(answers, ensure_ascii=False, indent=1), encoding="utf-8")
            self._send(200, b"ok")

        def log_message(self, *_):
            pass

    server = http.server.ThreadingHTTPServer((address, port), Handler)
    report(f"/{token}/")
    return server


def _print(summary):
    for title, keys in summary.items():
        print(f"{title}: {len(keys)}" + "".join(f"\n  {key}" for key in keys[:10] if title != "kaydedilen karar"))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Taslak satırların onayı (data/README.md › Onay)")
    commands = parser.add_subparsers(dest="command", required=True)
    prepare = commands.add_parser("hazirla")
    prepare.add_argument("products", type=pathlib.Path)
    show = commands.add_parser("sun")
    show.add_argument("--lan", action="store_true", help="aynı ağdaki telefon da açabilsin")
    show.add_argument("--port", type=int, default=8765)
    write = commands.add_parser("isle")
    write.add_argument("answers", type=pathlib.Path)
    write.add_argument("--bildir", action="store_true", help="cevabı başka bir ekip üyesi verdi, onun adına bildiriyorum")
    commands.add_parser("esitle")
    commands.add_parser("denetle")
    args = parser.parse_args(argv)
    try:
        if args.command == "hazirla":
            import onay_olcum
            OUT.mkdir(parents=True, exist_ok=True)
            print(onay_olcum.build(args.products, OUT / "onay.html"))
        elif args.command == "sun":
            if not (OUT / "onay.html").is_file():
                raise Refused("Önce `hazirla` çalıştırın.")
            host = "localhost"
            if args.lan:
                sys.path.insert(0, str(DATA.parent / "app" / "scripts"))
                from demo_service import lan_address
                host = lan_address() or "<bilgisayarın adresi>"
            server = serve(OUT, "0.0.0.0" if args.lan else "127.0.0.1", args.port,
                           lambda path: print(f"Aç: http://{host}:{args.port}{path}   (kapatmak için Ctrl+C)", flush=True))
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
        elif args.command == "isle":
            name = subprocess.run(["git", "config", "user.name"], cwd=DATA, capture_output=True, text=True).stdout.strip()
            _print(apply(json.loads(args.answers.read_text(encoding="utf-8")), person_of(name), reported=args.bildir))
        elif args.command == "esitle":
            _print(reconcile())
        elif rows := unbacked():
            raise Refused("Onay kaydı olmayan etkin satırlar:\n  " + "\n  ".join(rows))
        else:
            print("Her etkin satırın iki onay kaydı var.")
    except Refused as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
