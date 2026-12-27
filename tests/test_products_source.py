"""Fetching the export: only the needed blocks and columns, resumable, never past the byte budget. No network."""
import io
import json
import pathlib
import tempfile
import unittest
from unittest import mock

try:
    import pyarrow
    import pyarrow.parquet as pq
except ImportError:
    raise unittest.SkipTest("the products-fetch extra is not installed") from None

from nutriscan.products import off_source

COLUMNS = {
    "product_name": [], "brands": "Örnek", "creator": "a contributor's user name", "categories_tags": ["en:snacks"], "lang": "tr", "product_quantity_unit": "g",
    "ingredients_text": [{"lang": "tr", "text": "Şeker."}], "nutriments": [{"name": "sugars", "100g": 1.0}],
    "allergens_tags": ["en:milk"], "traces_tags": [], "created_t": 1, "last_image_t": 1, "last_modified_t": 1,
}


def export(countries, block=2):
    rows = [{"code": str(i), "countries_tags": tags, **COLUMNS} for i, tags in enumerate(countries)]
    sink = io.BytesIO()
    pq.write_table(pyarrow.Table.from_pylist(rows), sink, row_group_size=block)
    return sink.getvalue()


class FakeClient:
    revision = "abc123"

    def __init__(self, data, fail_after=None):
        self.data, self.size, self.used, self.reads, self.fail_after = data, len(data), 0, 0, fail_after
        self.ranges = []

    def open(self):
        return self

    def read(self, start, length):
        self.reads += 1
        if self.fail_after is not None and self.reads > self.fail_after:
            raise OSError("connection lost")
        self.used += length
        self.ranges.append((start, start + length))
        return self.data[start:start + length]


class FetchTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = pathlib.Path(folder.name)
        self.data = export([["en:france"], ["en:germany"], ["en:turkey"], None, ["en:france", "en:turkey"], ["en:italy"]])

    def fetch(self, client):
        return off_source.fetch(self.folder, client=client, report=lambda _: None)

    def test_keeps_only_turkiye_rows_and_the_named_columns(self):
        rows = list(off_source.records(self.fetch(FakeClient(self.data))))
        self.assertEqual([row["code"] for row in rows], ["2", "4"])
        self.assertNotIn("creator", rows[0], "contributors' names are personal data and are never read")
        self.assertFalse([c for c in off_source.COLUMNS if "image" in c and c != "last_image_t"], "no photo column")

    def test_bytes_of_other_columns_are_not_downloaded(self):
        client = FakeClient(self.data)
        self.fetch(client)
        metadata, asked = pq.read_metadata(io.BytesIO(self.data)), client.ranges
        for block in range(metadata.num_row_groups):
            for index in range(metadata.num_columns):
                column = metadata.row_group(block).column(index)
                if column.path_in_schema == "creator":
                    first = column.dictionary_page_offset or column.data_page_offset
                    last = first + column.total_compressed_size
                    self.assertFalse([r for r in asked if r[0] < last and first < r[1]])

    def test_a_download_without_a_newer_column_is_refused(self):
        folder = self.fetch(FakeClient(self.data))
        path = next((folder / "blocks").glob("*.jsonl"))
        path.write_text("".join(json.dumps({k: v for k, v in json.loads(line).items() if k != "traces_tags"}) + "\n" for line in path.read_text().splitlines()))
        with self.assertRaisesRegex(ValueError, "traces_tags"):
            list(off_source.records(folder))

    def test_a_second_run_downloads_nothing(self):
        self.fetch(FakeClient(self.data))
        again = FakeClient(self.data)
        self.fetch(again)
        self.assertEqual(again.reads, 0)

    def test_an_interrupted_run_is_not_finished_and_continues(self):
        whole = FakeClient(self.data)
        with tempfile.TemporaryDirectory() as other:
            off_source.fetch(other, client=whole, report=lambda _: None)
        with self.assertRaises(OSError):
            self.fetch(FakeClient(self.data, fail_after=whole.reads - 1))
        with self.assertRaises(FileNotFoundError):
            list(off_source.records(self.folder / "abc123"))
        rest = FakeClient(self.data)
        self.assertEqual(len(list(off_source.records(self.fetch(rest)))), 2)
        self.assertLess(rest.reads, whole.reads)


    def test_a_spent_budget_keeps_the_blocks_with_most_products_and_says_so(self):
        class Small(FakeClient):
            def read(self, start, length):
                if len(list(blocks.glob("*.jsonl"))) >= 1:
                    raise off_source.BudgetExceeded("spent")
                return super().read(start, length)
        self.data = export([["en:turkey"], ["en:france"], ["en:turkey"], ["en:turkey"], ["en:turkey"], ["en:italy"]])
        blocks = self.folder / "abc123" / "blocks"
        with mock.patch.object(off_source, "WORKERS", 1):
            folder = self.fetch(Small(self.data))
        self.assertEqual([r["code"] for r in off_source.records(folder)], ["2", "3"])
        self.assertEqual(json.loads((folder / off_source.COVERAGE).read_text()), {"products_found": 4, "products_read": 2})


class RangeClientTest(unittest.TestCase):
    def client(self, responses, budget=100):
        """Answers are (status, headers, body); body None = must not be read."""
        client = off_source.RangeClient(off_source.DATASET.format(revision="main"), budget, sleep=lambda _: None)
        answers, self.asked = iter(responses), []

        def request(url, start, end):
            status, headers, body = next(answers)
            self.asked.append(url)
            return type("R", (), {"status": status, "headers": headers, "read": lambda _: self.fail("body read") if body is None else body})()
        client._request = request
        return client

    def answer(self, body, status=206):
        return status, {"Content-Length": str(len(body))}, body

    def test_the_budget_stops_before_the_download(self):
        client = self.client([], budget=10)
        with self.assertRaises(off_source.BudgetExceeded):
            client.read(0, 11)
        self.assertEqual(client.used, 0)

    def test_a_short_or_failed_answer_is_retried_and_every_try_is_counted(self):
        client = self.client([(503, {}, None), self.answer(b"ab"), self.answer(b"abcd")])
        client._target = "https://example.invalid/f"
        self.assertEqual((client.read(0, 4), client.used), (b"abcd", 12))

    def test_a_server_that_ignores_the_range_is_an_error_and_its_body_is_not_read(self):
        client = self.client([(200, {"Content-Length": "7899054560"}, None)] * off_source.ATTEMPTS)
        client._target = "https://example.invalid/f"
        with self.assertRaises(OSError):
            client.read(0, 4)

    def test_a_renewed_address_stays_on_the_first_commit(self):
        redirect = (302, {"X-Repo-Commit": "abc", "Location": "https://example.invalid/f"}, None)
        final = (206, {"Content-Range": "bytes 0-0/100"}, None)
        client = self.client([redirect, final, (403, {}, None), redirect, final, self.answer(b"abcd")]).open()
        self.assertEqual(client.read(0, 4), b"abcd")
        self.assertIn("/resolve/main/", self.asked[0])
        self.assertIn("/resolve/abc/", self.asked[3])
        with self.assertRaisesRegex(OSError, "changed"):
            client._request = self.client([redirect, (206, {"Content-Range": "bytes 0-0/200"}, None)])._request
            client._resolve()

    def test_no_personal_contact_in_the_user_agent(self):
        self.assertNotRegex(off_source.USER_AGENT, r"(?i)@|nutriscan")


if __name__ == "__main__":
    unittest.main()
