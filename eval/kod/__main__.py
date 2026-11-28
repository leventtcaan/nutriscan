"""Command-line entry point for the matching exam."""
import argparse
import json
from pathlib import Path

from . import agreement, matching_run, splits


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m eval.kod")
    commands = parser.add_subparsers(dest="command", required=True)

    run_parser = commands.add_parser("run")
    run_parser.add_argument("--method", choices=("A", "B"), required=True)
    run_parser.add_argument("--split", choices=("dev", "test"), required=True)
    run_parser.add_argument("--splits-dir", type=Path, default=Path("eval/splits"))
    run_parser.add_argument("--out", type=Path, default=Path("eval/raporlar"))

    agreement_parser = commands.add_parser("agreement")
    agreement_parser.add_argument("records", type=Path)
    args = parser.parse_args(argv)

    if args.command == "agreement":
        with args.records.open(encoding="utf-8") as source:
            report = agreement.annotation_report(json.loads(line) for line in source)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return

    if args.method == "B":
        raise NotImplementedError("B: Qdrant (#26/#27) gerekli")

    hashes = json.loads((args.splits_dir / "hashes.json").read_text(encoding="utf-8"))
    split_hash = hashes[args.split]
    records = splits.load(args.splits_dir / f"{args.split}.jsonl", split_hash)
    matching_run.write_report(args.out, args.method, args.split, records, matching_run.dictionary_method(), split_hash)


if __name__ == "__main__":
    main()
