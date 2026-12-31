"""Build stratified splits and verify their frozen JSONL files."""
import hashlib
import json
import math
import random
from collections import defaultdict
from itertools import chain
from operator import itemgetter
from pathlib import Path

from nutriscan.text import normalize


def build(records, seed, dev_fraction=0.3):
    """The unit is the expression, not the record: every copy of "şeker" goes to the same side (data leakage)."""
    strata, stratum_of = defaultdict(lambda: defaultdict(list)), {}
    dev, test = [], []
    seen = set()
    for record in records:
        if record["id"] in seen:
            raise ValueError(f"duplicate id {record['id']}")
        seen.add(record["id"])
        if record["label_source"].startswith("saha:"):
            if "stratum" not in record:
                raise ValueError(f"{record['id']}: saha record without stratum")
            expression = normalize(record["raw"])
            if stratum_of.setdefault(expression, record["stratum"]) != record["stratum"]:
                raise ValueError(f"{record['id']}: {expression!r} is in two strata")
            strata[record["stratum"]][expression].append(record)
        else:
            dev.append(record)

    by_id = itemgetter("id")
    rng = random.Random(seed)
    for stratum in sorted(strata):
        group = sorted((sorted(copies, key=by_id) for copies in strata[stratum].values()), key=lambda copies: copies[0]["id"])
        rng.shuffle(group)
        dev_count = math.floor(len(group) * dev_fraction + 0.5)
        dev.extend(chain.from_iterable(group[:dev_count]))
        test.extend(chain.from_iterable(group[dev_count:]))
    return sorted(dev, key=by_id), sorted(test, key=by_id)


def write(directory, dev, test, seed):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    hashes = {"seed": seed}
    for name, records in (("dev", dev), ("test", test)):
        content = "".join(json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n"
                          for record in records).encode("utf-8")
        (directory / f"{name}.jsonl").write_bytes(content)
        hashes[name] = hashlib.sha256(content).hexdigest()
    (directory / "hashes.json").write_text(json.dumps(hashes, indent=2) + "\n", encoding="utf-8")
    return hashes


def load(path, expected_sha256, split=None):
    content = Path(path).read_bytes()
    if hashlib.sha256(content).hexdigest() != expected_sha256:
        raise ValueError(f"SHA-256 uyuşmuyor ({path})")
    records = [json.loads(line) for line in content.splitlines()]
    if split == "test":
        for record in records:
            if not record["label_source"].startswith("saha:"):
                raise ValueError(f"{record['id']}: test split holds a non-saha label")
    return records
