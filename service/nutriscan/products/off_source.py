"""Fetch the Türkiye rows of the official Open Food Facts Parquet export, column by column (data/kaynaklar.md: off-turkiye).

Why not the API or the CSV: OFF asks clients that need more than a few hundred products to use the exports instead of the
API, and the full CSV is 1.6 GB. Parquet stores each column of each block ("row group", about 1,000 products) separately,
so a few HTTP ranges per block are enough: `countries_tags` first (a few hundred bytes), and the other columns we keep only
if that block holds a Türkiye product. Every finished block is written to disk, so an interrupted run continues where it
stopped. A byte budget stops the run before it can download more than allowed. Output goes to a git-ignored folder. The
photos are another source: photo_source.py.
"""
import http.client
import io
import json
import pathlib
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

DATASET = "https://huggingface.co/datasets/openfoodfacts/product-database/resolve/{revision}/food.parquet"
USER_AGENT = "label-research-client/0.1"     # a generic client name: no personal contact is sent
COUNTRIES = frozenset({"en:turkey", "en:türkiye", "en:turkiye"})
COUNTRY_COLUMN = "countries_tags"
COLUMNS = ("code", "product_name", "brands", "categories_tags", "ingredients_text", "nutriments.list.element.name",
           "nutriments.list.element.100g", "product_quantity_unit", "created_t", "last_image_t", "last_modified_t",
           "lang", "allergens_tags", "traces_tags", COUNTRY_COLUMN)
IMAGE_COLUMNS = ("images.list.element.key", "images.list.element.imgid")
DEFAULT_BUDGET = 480_000_000
COVERAGE = "coverage.json"      # written last: a folder that has it can be loaded
WORKERS = 10             # each block is a few small reads that mostly wait for the network
ATTEMPTS = 5
_REDIRECTS = (301, 302, 303, 307, 308)


class BudgetExceeded(RuntimeError):
    pass


class RangeClient:
    """Reads byte ranges of one https file over a kept-alive connection per thread, and counts what it reads."""

    def __init__(self, url, budget, sleep=time.sleep):
        self.url, self.budget, self.sleep = url, budget, sleep
        self.used, self.size, self.revision = 0, None, None
        self._target, self._lock, self._local = None, threading.Lock(), threading.local()

    def _request(self, url, start, end):
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "https":
            raise ValueError("only https sources are read")
        connection = getattr(self._local, "connection", None)
        if connection is None or connection.host != parts.netloc:
            connection = self._local.connection = http.client.HTTPSConnection(parts.netloc, timeout=60)
        connection.request("GET", f"{parts.path}?{parts.query}" if parts.query else parts.path,
                           headers={"User-Agent": USER_AGENT, "Range": f"bytes={start}-{end}"})
        return connection.getresponse()

    def _drop_connection(self):
        """Used instead of reading an answer we did not ask for: that body could be the whole file."""
        if connection := getattr(self._local, "connection", None):
            connection.close()
        self._local.connection = None

    def _resolve(self):
        """Follow the redirect to the file's temporary address; it is kept until it expires. After the first time the
        address is pinned to that commit, so a new export cannot be mixed into a running download."""
        url = self.url
        for _ in range(5):
            response = self._request(url, 0, 0)
            revision = response.headers.get("X-Repo-Commit")
            status, location, content_range = (response.status, response.headers.get("Location"),
                                               response.headers.get("Content-Range"))
            self._drop_connection()
            if revision and self.revision is None:
                self.revision, self.url = revision, self.url.replace("/resolve/main/", f"/resolve/{revision}/")
            if status in _REDIRECTS and location:
                url = urllib.parse.urljoin(url, location)
                continue
            if status != 206 or not content_range:
                raise OSError(f"range request answered {status}")
            size = int(content_range.split("/")[1])
            if self.size not in (None, size):
                raise OSError("the file changed during the download")
            self.size = size
            return url
        raise OSError("too many redirects")

    def open(self):
        with self._lock:
            self._target = self._target or self._resolve()
        return self

    def _charge(self, length):
        with self._lock:
            if self.used + length > self.budget:
                raise BudgetExceeded(f"{self.used + length:,} bytes would pass the {self.budget:,} byte budget")
            self.used += length

    def read(self, start, length):
        error = None
        for attempt in range(ATTEMPTS):
            if error is not None:
                self.sleep(2 ** (attempt - 1))
            self._charge(length)                                # every attempt counts, also one that fails half-way
            target = self._target
            try:
                response = self._request(target, start, start + length - 1)
                if response.status == 206 and response.headers.get("Content-Length") == str(length):
                    body = response.read()
                    if len(body) == length:
                        return body
                error = OSError(f"range request answered {response.status}")
                self._drop_connection()
                if response.status == 403:                      # the temporary address expired
                    with self._lock:
                        if self._target == target:
                            self._target = self._resolve()
            except (OSError, http.client.HTTPException) as exc:
                error = exc
                self._drop_connection()
        raise error


class _RemoteFile(io.RawIOBase):
    """A seekable view of the remote file for pyarrow; the footer is served from the local copy."""

    def __init__(self, client, tail=b""):
        self.client, self.tail, self.position = client, tail, 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=io.SEEK_SET):
        self.position = {io.SEEK_SET: 0, io.SEEK_CUR: self.position, io.SEEK_END: self.client.size}[whence] + offset
        return self.position

    def read(self, size=-1):
        left = self.client.size - self.position
        size = left if size is None or size < 0 else min(size, left)
        if size <= 0:
            return b""
        tail_start = self.client.size - len(self.tail)
        if self.position >= tail_start:
            data = self.tail[self.position - tail_start:][:size]
        else:
            data = self.client.read(self.position, size)
        self.position += len(data)
        return data


def _footer(client, path):
    """The file's own index (where every column of every block starts). About 110 MB, so it is kept on disk."""
    if not path.is_file():
        end = client.read(client.size - 8, 8)
        if end[4:] != b"PAR1":
            raise ValueError("not a Parquet file")
        length = int.from_bytes(end[:4], "little")
        _write(path, client.read(client.size - 8 - length, length) + end)
    return path.read_bytes()


def _write(path, data):
    """Write whole or not at all: a file that exists is a finished one."""
    partial = path.with_suffix(path.suffix + ".part")
    partial.write_bytes(data)
    partial.replace(path)


def is_turkiye(countries):
    return bool(COUNTRIES & {str(tag).lower() for tag in countries or ()})


def fetch(folder, revision="main", budget=DEFAULT_BUDGET, client=None, report=print):
    """Download into folder/<revision>/ and return that folder. Finished blocks are not requested again.

    Blocks with the most Türkiye products come first, so a budget that runs out costs the fewest products;
    coverage.json says how many of the products found were read."""
    import pyarrow.parquet as pq

    client = (client or RangeClient(DATASET.format(revision=revision), budget)).open()
    folder = pathlib.Path(folder) / (client.revision or revision)
    found, blocks = folder / "found", folder / "blocks"
    found.mkdir(parents=True, exist_ok=True)
    blocks.mkdir(exist_ok=True)
    tail = _footer(client, folder / "footer.bin")
    metadata = pq.read_metadata(io.BytesIO(b"PAR1" + tail))
    report(f"{metadata.num_rows:,} products in {metadata.num_row_groups:,} blocks; {client.used / 1e6:.0f} MB read")
    local = threading.local()

    def read(block, columns):
        if not hasattr(local, "file"):            # no pre_buffer: it would also download the columns that lie in between
            local.file = pq.ParquetFile(_RemoteFile(client, tail), metadata=metadata, pre_buffer=False)
        return local.file.read_row_group(block, columns=list(columns), use_threads=False)

    def find(block):
        """Positions of the Türkiye products in one block."""
        path = found / f"{block:05d}.json"
        if not path.is_file():
            countries = read(block, [COUNTRY_COLUMN])[COUNTRY_COLUMN].to_pylist()
            _write(path, json.dumps([index for index, tags in enumerate(countries) if is_turkiye(tags)]).encode())
        return json.loads(path.read_text())

    def save(block):
        path = blocks / f"{block:05d}.jsonl"
        if not path.is_file():
            rows = read(block, COLUMNS).take(positions[block]).to_pylist()
            _write(path, "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows).encode("utf-8"))

    def run(task, items, label):
        with ThreadPoolExecutor(WORKERS) as pool:
            try:
                results = []
                for result in pool.map(task, items):
                    results.append(result)
                    if len(results) % 500 == 0:
                        report(f"{label}: {len(results):,}/{len(items):,} blocks; {client.used / 1e6:.0f} MB read")
                return results
            except BaseException:
                pool.shutdown(cancel_futures=True)              # stop at the first failure; finished blocks stay
                raise

    positions = run(find, range(metadata.num_row_groups), "looking for Türkiye products")
    wanted = sorted((block for block, rows in enumerate(positions) if rows), key=lambda block: -len(positions[block]))
    try:
        run(save, wanted, "reading labels")
    except BudgetExceeded as exc:
        report(f"stopped: {exc}")
    coverage = {"products_found": sum(map(len, positions)),
                "products_read": sum(len(positions[block]) for block in wanted if (blocks / f"{block:05d}.jsonl").is_file())}
    _write(folder / COVERAGE, json.dumps(coverage).encode())
    report(f"{coverage['products_read']:,} of {coverage['products_found']:,} Türkiye products; {client.used / 1e6:.0f} MB read in this run")
    return folder


def fetch_fronts(folder, budget=DEFAULT_BUDGET, client=None):
    """{barcode: number of the photo that shows the front, or None} for the products of a finished fetch. The Turkish front
    comes first. Kept in folder/fronts.json: these two columns are read apart, so an older download needs no repeat."""
    import pyarrow.parquet as pq

    folder = pathlib.Path(folder)
    path = folder / "fronts.json"
    if path.is_file():
        return json.loads(path.read_text())
    client = (client or RangeClient(DATASET.format(revision=folder.name), budget)).open()
    tail = _footer(client, folder / "footer.bin")
    metadata, local = pq.read_metadata(io.BytesIO(b"PAR1" + tail)), threading.local()

    def read(block):
        if not hasattr(local, "file"):
            local.file = pq.ParquetFile(_RemoteFile(client, tail), metadata=metadata, pre_buffer=False)
        positions = json.loads((folder / "found" / f"{block:05d}.json").read_text())
        return local.file.read_row_group(block, columns=["code", *IMAGE_COLUMNS], use_threads=False).take(positions).to_pylist()

    blocks = sorted(int(done.stem) for done in (folder / "blocks").glob("*.jsonl"))
    with ThreadPoolExecutor(WORKERS) as pool:
        fronts = {str(row["code"]): front_of(row["images"]) for rows in pool.map(read, blocks) for row in rows}
    _write(path, json.dumps(fronts).encode())
    return fronts


def front_of(images):
    fronts = {image["key"]: image["imgid"] for image in images or () if str(image["key"]).startswith("front_") and image["imgid"]}
    return fronts.get("front_tr") or next(iter(fronts.values()), None)


def records(folder):
    """Raw rows of a finished fetch, in the export's order."""
    folder = pathlib.Path(folder)
    if not (folder / COVERAGE).is_file():
        raise FileNotFoundError(f"{folder} is not a finished download; run fetch again")
    for path in sorted((folder / "blocks").glob("*.jsonl")):
        with path.open(encoding="utf-8") as file:
            for row in map(json.loads, file):
                if missing := {column.split(".")[0] for column in COLUMNS} - row.keys():     # an absent warning must not read as "no warning"
                    raise ValueError(f"{path} was downloaded by an older version without {sorted(missing)}; delete {folder} and fetch again")
                yield row
