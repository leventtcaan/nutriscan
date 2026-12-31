"""Evaluation command line: matching exam (run, agreement), rule exam (scenarios), and the end-to-end measurement from
labelled photos (photos, compare, read-mac, import-ios, decision-page, measure; eval/etiketleme/README.md)."""
import argparse
import hashlib
import json
from pathlib import Path

from nutriscan.matching import Dictionary

from . import agreement, decision_page, end_to_end, labels, matching_run, readers, scenarios, splits


def _read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(path)


def _photos(args):
    _write(args.out, labels.list_folder(args.folder, args.set))


def _compare(args):
    names, photos = _read(args.names), _read(args.list)
    files = [{"etiketleyen": who, "cevaplar": {names[key]: entry for key, entry in _read(path).items()}}
             for who, path in zip(args.who, (args.first, args.second))]
    record = labels.compare(*files, photos)
    record["karma"] = {who: hashlib.sha256(path.read_bytes()).hexdigest() for who, path in zip(args.who, (args.first, args.second))}
    _write(args.out, record)
    asked, left = labels.questions(record)
    print(json.dumps(record["uyum"], ensure_ascii=False, indent=1), f"\nkişiye sorulacak {len(asked)}, sorulmayan {left}")


def _read_mac(args):
    environment, readings, raw = readers.read_on_mac(_read(args.list))
    readers.write(args.readings / "mac.json", "Mac, Apple Vision (Türkçe var)", environment, readings)
    _write(args.readings / "ham" / "mac.json", raw)


def _import_ios(args):
    readings = readers.from_simulator(args.dump, _read(args.list))
    readers.write(args.readings / "ios18.json", "iOS 18, Apple Vision (Türkçe yok)", args.environment, readings)


def _decision_page(args):
    files, raw = {p["id"]: p["dosya"] for p in _read(args.list)}, _read(args.readings / "ham" / "mac.json")
    asked, _ = labels.questions(_read(args.record))
    pictures = {q["anahtar"]: decision_page.picture(labels.ROOT / files[q["foto"]], q, raw.get(q["foto"])) for q in asked}
    args.out.write_text(decision_page.html(asked, pictures), encoding="utf-8")
    print(f"{args.out}: {len(asked)} soru")


def _measure(args):
    if not args.record.exists():
        print(f"henüz etiketlenmedi: {args.record} yok")
        return
    record, decisions = _read(args.record), _read(args.decisions) if args.decisions else {}
    decisions = {key: value for key, value in decisions.items() if key.split("|")[0] in record["fotolar"]}      # one page may serve two sets
    result = end_to_end.measure(labels.reference(record, decisions), record["etiketleyenler"], readers.load(args.readings), _read(args.list),
                                include_drafts=args.include_drafts)
    print(end_to_end.write_report(args.out, {**result, "uyum": record["uyum"], "karma": record["karma"], "kisi_karari": sum(value is not None for value in decisions.values())}))


LABELLING = {"photos": _photos, "compare": _compare, "read-mac": _read_mac, "import-ios": _import_ios, "decision-page": _decision_page,
             "measure": _measure}


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m eval.kod")
    commands = parser.add_subparsers(dest="command", required=True)

    run_parser = commands.add_parser("run")
    run_parser.add_argument("--method", choices=("A", "B"), required=True)
    run_parser.add_argument("--split", choices=("dev", "test"), required=True)
    run_parser.add_argument("--splits-dir", type=Path, default=Path("eval/splits"))
    run_parser.add_argument("--expect-sha256", help="pre-registered hash of the split (required for test)")
    run_parser.add_argument("--include-drafts", action="store_true", help="onaylanmamış sözlük satırlarını da kullan (kuru koşu)")
    run_parser.add_argument("--out", type=Path, default=Path("eval/raporlar"))

    agreement_parser = commands.add_parser("agreement")
    agreement_parser.add_argument("records", type=Path)

    exam = commands.add_parser("scenarios", help="Kural sınavını çalıştır")
    exam.add_argument("directory", type=Path, metavar="dizin")
    exam.add_argument("--include-drafts", action="store_true")
    exam.add_argument("--out", type=Path, default=Path("eval/raporlar"))

    def labelling(name, text, *positional, listed=True, readings=False, out=True):
        command = commands.add_parser(name, help=text)
        for argument in positional:
            command.add_argument(argument, type=Path)
        for option, wanted in (("--list", listed), ("--readings", readings), ("--out", out)):
            if wanted:
                command.add_argument(option, type=Path, required=True)
        return command

    labelling("photos", "Klasördeki fotoğrafları listele", "folder", listed=False).add_argument("--set", choices=labels.SETS, required=True)
    compare = labelling("compare", "İki etiketleyicinin dosyasını karşılaştır", "first", "second")
    compare.add_argument("--names", type=Path, required=True, help="etiketleyicinin gördüğü ad → fotoğraf")
    compare.add_argument("--who", nargs=2, required=True)
    labelling("read-mac", "Fotoğrafları Mac'te telefonun koduyla oku", readings=True, out=False)
    ios = labelling("import-ios", "Simülatör okumalarını içe al", "dump", readings=True, out=False)
    ios.add_argument("--environment", required=True, help="ör. 'iOS 18.1 simülatörü'")
    labelling("decision-page", "Uyuşmazlıkları tek dokunuşluk sayfaya koy", "record", readings=True)
    measure = labelling("measure", "Uçtan uca ölçüm", "record", readings=True)
    measure.add_argument("--decisions", type=Path)
    measure.add_argument("--include-drafts", action="store_true")
    args = parser.parse_args(argv)

    if args.command in LABELLING:
        try:
            LABELLING[args.command](args)
        except ValueError as error:
            parser.error(str(error))
        return

    if args.command == "scenarios":
        try:
            result = scenarios.run(scenarios.load(args.directory), include_drafts=args.include_drafts)
        except ValueError as error:
            parser.error(str(error))
        print(scenarios.write_report(args.out, result))
        return

    if args.command == "agreement":
        with args.records.open(encoding="utf-8") as source:
            report = agreement.annotation_report(json.loads(line) for line in source if line.strip())
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return

    if args.method == "B":
        parser.error("B: Qdrant (#26/#27) gerekli")
    if args.split == "test":
        if not args.expect_sha256:
            parser.error("--split test requires --expect-sha256 (the pre-registered hash)")
        split_hash = args.expect_sha256
    else:
        hashes = json.loads((args.splits_dir / "hashes.json").read_text(encoding="utf-8"))
        split_hash = args.expect_sha256 or hashes[args.split]
    records = splits.load(args.splits_dir / f"{args.split}.jsonl", split_hash, split=args.split)
    method = matching_run.DictionaryMethod(Dictionary(include_drafts=args.include_drafts))
    matching_run.write_report(args.out, args.method, args.split, records, method, split_hash)


if __name__ == "__main__":
    main()
