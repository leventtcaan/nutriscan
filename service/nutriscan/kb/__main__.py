"""Command-line entry point for knowledge-base checks."""
import argparse
from pathlib import Path

from .. import config
from . import validate


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m nutriscan.kb")
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("validate", help="Bilgi tabanını doğrula")
    check.add_argument("--data", type=Path, default=config.data_dir(), help="Bilgi tabanı dizini")
    args = parser.parse_args()
    report = validate(args.data)
    for label, issues in (("HATA", report.errors), ("UYARI", report.warnings)):
        for issue in issues:
            row = "-" if issue.row is None else issue.row
            print(f"{label} {issue.code} {issue.path}:{row} {issue.message}")
    print(f"Özet: {len(report.errors)} hata, {len(report.warnings)} uyarı")
    return 1 if report.errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
