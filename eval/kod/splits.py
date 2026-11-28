"""Build stratified splits and verify their frozen JSONL files."""
import hashlib
import json
import random
from collections import defaultdict
from operator import itemgetter
from pathlib import Path


def build(records, seed, dev_fraction=0.3):
    strata = defaultdict(list)
    dev, test = [], []
    for record in records:
        if record["label_source"].startswith("saha:"):
            strata[record["stratum"]].append(record)
        else:
            dev.append(record)

    by_id = itemgetter("id")
    rng = random.Random(seed)
    for stratum in sorted(strata):
        group = sorted(strata[stratum], key=by_id)
        rng.shuffle(group)
        dev_count = round(len(group) * dev_fraction)
        dev.extend(group[:dev_count])
        test.extend(group[dev_count:])
    return sorted(dev, key=by_id), sorted(test, key=by_id)


def write(directory, dev, test):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for name, records in (("dev", dev), ("test", test)):
        content = "".join(json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n"
                          for record in records).encode("utf-8")
        (directory / f"{name}.jsonl").write_bytes(content)
        hashes[name] = hashlib.sha256(content).hexdigest()
    (directory / "hashes.json").write_text(json.dumps(hashes, indent=2) + "\n", encoding="utf-8")
    return hashes


def load(path, expected_sha256):
    content = Path(path).read_bytes()
    if hashlib.sha256(content).hexdigest() != expected_sha256:
        raise ValueError(f"SHA-256 uyuşmuyor ({path})")
    return [json.loads(line) for line in content.splitlines()]
