"""Evaluation command line: matching exam (run, agreement), rule exam (scenarios), and the end-to-end measurement from
labelled photos (photos, label-server, compare, finalize, read-mac, import-ios, measure; eval/etiketleme/README.md)."""
import argparse
import json
from pathlib import Path

from . import agreement, end_to_end, label_server, labels, matching_run, readers, scenarios, splits

REFERENCE = Path("eval/data/referans.json")


def _read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _write(path, data):
    if path.exists():
        raise ValueError(f"{path} zaten var; üzerine yazılmaz")          # it may hold decisions people have typed in
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(path)


def _photos(args):
    photos = labels.load_photos()
    if args.add:
        photos = labels.add_photos(photos, args.add)
        labels.write_photos(photos)
    print(f"{len(photos)} fotoğraf, {len({p['paket'] for p in photos})} paket")


def _compare(args):
    record = labels.compare(_read(args.first), _read(args.second), labels.load_photos())
    _write(args.out, record)
    print(json.dumps(record["uzlasma_oncesi"], ensure_ascii=False, indent=1))
    print("\n".join(["Birlikte karar verilecekler:", *labels.open_items(record)]) if labels.open_items(record) else "Fark yok.")


def _read_mac(args):
    readers.write(readers.FOLDER / "mac.json", "Mac, Apple Vision (Türkçe var)", *readers.read_on_mac(labels.load_photos()))


def _import_ios(args):
    readings = readers.from_simulator(args.dump, labels.load_photos())
    readers.write(readers.FOLDER / "ios18.json", "iOS 18, Apple Vision (Türkçe yok)", args.environment, readings)


def _measure(args):
    reference = _read(args.reference) if args.reference.exists() else {"fotolar": {}}
    if not any(entry["uygunluk"] == "girer" for entry in reference["fotolar"].values()):
        print(f"henüz etiketlenmedi: {args.reference} yok ya da ölçüme giren fotoğraf içermiyor")
        return
    photos = labels.load_photos()
    if reference["liste"] != labels.list_hash(photos):
        raise ValueError("referans başka bir fotoğraf listesi için yazılmış (liste karması farklı)")
    result = end_to_end.measure(reference, readers.load(args.readings), photos, include_drafts=args.include_drafts)
    print(end_to_end.write_report(args.out, result))


LABELLING = {
    "photos": _photos, "label-server": lambda args: label_server.serve(args.port, args.lan), "compare": _compare,
    "finalize": lambda args: _write(args.out, labels.finalize(_read(args.record))),
    "read-mac": _read_mac, "import-ios": _import_ios, "measure": _measure,
}


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m eval.kod")
    commands = parser.add_subparsers(dest="command", required=True)

    run_parser = commands.add_parser("run")
    run_parser.add_argument("--method", choices=("A", "B"), required=True)
    run_parser.add_argument("--split", choices=("dev", "test"), required=True)
    run_parser.add_argument("--splits-dir", type=Path, default=Path("eval/splits"))
    run_parser.add_argument("--expect-sha256", help="pre-registered hash of the split (required for test)")
    run_parser.add_argument("--out", type=Path, default=Path("eval/raporlar"))

    agreement_parser = commands.add_parser("agreement")
    agreement_parser.add_argument("records", type=Path)

    exam = commands.add_parser("scenarios", help="Kural sınavını çalıştır")
    exam.add_argument("directory", type=Path, metavar="dizin")
    exam.add_argument("--include-drafts", action="store_true")
    exam.add_argument("--out", type=Path, default=Path("eval/raporlar"))

    photos_parser = commands.add_parser("photos", help="Fotoğraf listesi; --add ile paket başına bir klasör eklenir")
    photos_parser.add_argument("--add", type=Path, metavar="klasör")
    server = commands.add_parser("label-server", help="Etiketleme sayfasını aç; --lan aynı Wi-Fi'daki telefonlara da açar")
    server.add_argument("--port", type=int, default=8100)
    server.add_argument("--lan", action="store_true")
    compare = commands.add_parser("compare", help="İki kişinin cevaplarını karşılaştır")
    compare.add_argument("first", type=Path)
    compare.add_argument("second", type=Path)
    compare.add_argument("--out", type=Path, default=Path("eval/data/uzlasma.json"))
    final = commands.add_parser("finalize", help="Uzlaşma dosyasından referansı yaz")
    final.add_argument("record", type=Path)
    final.add_argument("--out", type=Path, default=REFERENCE)
    commands.add_parser("read-mac", help="Listedeki fotoğrafları Mac'te telefonun koduyla oku")
    ios = commands.add_parser("import-ios", help="Simülatör okumalarını içe al")
    ios.add_argument("dump", type=Path)
    ios.add_argument("--environment", required=True, help="ör. 'iOS 18.1 simülatörü'")
    measure = commands.add_parser("measure", help="Uçtan uca ölçüm")
    measure.add_argument("--reference", type=Path, default=REFERENCE)
    measure.add_argument("--readings", type=Path, default=readers.FOLDER)
    measure.add_argument("--include-drafts", action="store_true")
    measure.add_argument("--out", type=Path, default=Path("eval/raporlar"))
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
    matching_run.write_report(args.out, args.method, args.split, records, matching_run.dictionary_method(), split_hash)


if __name__ == "__main__":
    main()
