"""python -m nutriscan.products migrate | fetch | load | read | photos | report   (service/README.md › Ürün verisi)"""
import argparse
import json
import pathlib

from . import db, off_source, photo_source, store
from .off_record import from_off

DEFAULT_FOLDER = pathlib.Path("var/products")


def _finished_download(folder, revision):
    """The named export, or the one finished last."""
    done = sorted(folder.glob(f"{revision or '*'}/{off_source.COVERAGE}"), key=lambda path: path.stat().st_mtime)
    if not done:
        raise SystemExit(f"no finished download{f' of {revision}' if revision else ''} in {folder}; run fetch first")
    return done[-1].parent


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m nutriscan.products")
    parser.add_argument("command", choices=("migrate", "fetch", "load", "read", "photos", "report"))
    parser.add_argument("--folder", type=pathlib.Path, default=DEFAULT_FOLDER)
    parser.add_argument("--revision", help="commit of the export, to repeat a run exactly (default: the newest)")
    parser.add_argument("--budget-mb", type=int, default=off_source.DEFAULT_BUDGET // 1_000_000)
    args = parser.parse_args(argv)
    if args.command == "fetch":
        off_source.fetch(args.folder, revision=args.revision or "main", budget=args.budget_mb * 1_000_000)
        return
    with db.connect(autocommit=True) as connection:
        if args.command == "migrate":
            print("applied:", ", ".join(db.migrate(connection)) or "nothing, already up to date")
        elif args.command == "load":
            raw = [from_off(row) for row in off_source.records(_finished_download(args.folder, args.revision))]
            records = [record for record in raw if record is not None]
            products, labels = store.load(connection, records)
            print(f"{products:,} products added or changed, {labels:,} new label rows, {len(raw) - len(records):,} rows without a usable barcode or date")
        elif args.command == "photos":
            download = _finished_download(args.folder, args.revision)
            photo_source.fetch(download / "photos", off_source.fetch_fronts(download, budget=args.budget_mb * 1_000_000))
            print(f"{store.load_photos(connection, photo_source.records(download / 'photos')):,} products with photos")
        elif args.command == "report":
            from .report import measure
            print(json.dumps(measure(connection), ensure_ascii=False, indent=1, default=int))
        else:
            print(f"{store.read_labels(connection):,} labels read with dictionary version {store.reader_version()}")


if __name__ == "__main__":
    main()
