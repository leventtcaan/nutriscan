"""data/onay.py: nobody can approve alone, for someone else, for their own row, or for content they did not see."""
import csv
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

DATA = pathlib.Path(__file__).resolve().parents[1] / "data"
sys.path.insert(0, str(DATA))

import onay  # noqa: E402
import onay_olcum  # noqa: E402

LEVENT, HILAL, OZAN = "leventtcaan", "HilalHocaoglu", "ozankrds"


class OnayCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.data = pathlib.Path(folder.name) / "data"
        shutil.copytree(DATA, self.data, ignore=shutil.ignore_patterns("__pycache__", onay.LOG))
        for kind, table in onay.TABLES.items():          # every row a plain draft, whatever the team has approved by now
            rows = self.rows(kind)
            empty = {**dict.fromkeys(table.reviewers + table.ignored, ""), table.status: "taslak" if kind == "kural" else onay.WAITING}
            self.write(kind, [row if row[table.status] == "emekli" else {**row, **empty} for row in rows])
        self.authors = {(kind, onay.row_key(t, r), onay.content(t, r)): r.get("yazan") or LEVENT
                        for kind, t in onay.TABLES.items() for r in onay.read(self.data / t.path)}

    def rows(self, kind):
        return onay.read(self.data / onay.TABLES[kind].path)

    def write(self, kind, rows):
        with (self.data / onay.TABLES[kind].path).open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, rows[0].keys(), lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)

    def answer(self, kind, row, word=onay.YES, **over):
        table = onay.TABLES[kind]
        return {"tur": kind, "anahtar": onay.row_key(table, row), "icerik": onay.digest_of(kind, row, onay.read_sources(self.data)), "karar": word, **over}

    def apply(self, person, *answers, identity=None):
        return onay.apply({"kisi": person, "kararlar": list(answers)}, identity or person, self.data, self.authors, "2027-01-02")


class ApplyTest(OnayCase):
    def test_two_other_people_make_a_row_active(self):
        first = self.answer("yazim", self.rows("yazim")[5])
        self.apply(HILAL, first)
        row = self.rows("yazim")[5]
        self.assertEqual((row["durum"], row["onaylayan_1"], row["onaylayan_2"]), (onay.WAITING, HILAL, ""))
        self.assertEqual(self.apply(OZAN, first)["etkin satır"], [first["anahtar"]])
        row = self.rows("yazim")[5]
        self.assertEqual((row["durum"], row["onaylayan_1"], row["onaylayan_2"]), ("etkin", HILAL, OZAN))
        self.assertEqual(onay.unbacked(self.data, self.authors), [])

    def test_the_same_person_twice_is_one_approval(self):
        answer = self.answer("bag", self.rows("bag")[0])
        self.apply(HILAL, answer)
        self.assertEqual(self.apply(HILAL, answer)["kaydedilen karar"], [])
        self.assertEqual((self.rows("bag")[0]["durum"], self.rows("bag")[0]["onaylayan_2"]), (onay.WAITING, ""))

    def test_the_author_cannot_approve_but_can_object(self):
        row = self.rows("yazim")[0]
        self.assertEqual(self.apply(LEVENT, self.answer("yazim", row))["kendi satırı, onaylayamaz"], [self.answer("yazim", row)["anahtar"]])
        self.assertEqual(self.rows("yazim")[0], row)
        self.apply(LEVENT, self.answer("yazim", row, onay.NO))
        self.assertEqual(self.rows("yazim")[0]["durum"], onay.DISPUTED)

    def test_nobody_applies_answers_for_someone_else(self):
        before = (self.data / onay.TABLES["yazim"].path).read_bytes()
        for person, identity in ((HILAL, LEVENT), (HILAL, "başkası"), ("Ayşe", "Ayşe")):
            with self.subTest(person=person), self.assertRaises(onay.Refused):
                self.apply(person, self.answer("yazim", self.rows("yazim")[0]), identity=identity)
        self.assertEqual((self.data / onay.TABLES["yazim"].path).read_bytes(), before)

    def test_a_team_member_may_report_a_decision_and_the_record_says_who_reported_it(self):
        row = self.rows("yazim")[5]
        given = {"kisi": OZAN, "kararlar": [self.answer("yazim", row, **{"not": "kaynağa baktım"})]}
        onay.apply(given, HILAL, self.data, self.authors, "2027-01-02", reported=True)
        self.assertEqual([(e["kisi"], e["not"]) for e in onay.read_log(self.data)], [(OZAN, "HilalHocaoglu bildirdi; kaynağa baktım")])
        with self.assertRaises(onay.Refused):
            onay.apply(given, None, self.data, self.authors, "2027-01-02", reported=True)

    def test_a_reported_decision_is_still_not_an_approval_of_ones_own_row(self):
        row = self.rows("yazim")[5]
        given = {"kisi": LEVENT, "kararlar": [self.answer("yazim", row)]}
        summary = onay.apply(given, HILAL, self.data, self.authors, "2027-01-02", reported=True)
        self.assertEqual(summary["kaydedilen karar"], [])

    def test_an_objection_stops_and_reverses_activation_until_it_is_withdrawn(self):
        answer = self.answer("yazim", self.rows("yazim")[0])
        for person in (HILAL, OZAN):
            self.apply(person, answer)
        self.apply(HILAL, {**answer, "karar": onay.NO, "not": "yanlış kavram", "onceki": 1})
        row = self.rows("yazim")[0]
        self.assertEqual((row["durum"], row["onaylayan_1"], row["onaylayan_2"]), (onay.DISPUTED, OZAN, ""))
        stale = self.apply(HILAL, answer)              # an old browser sends its old "doğru" again
        self.assertIn("bu satırda daha yeni bir kararın var; sayfayı yeniden hazırla", stale)
        self.assertEqual(self.rows("yazim")[0]["durum"], onay.DISPUTED)
        self.apply(HILAL, {**answer, "onceki": 2})
        self.assertEqual(self.rows("yazim")[0]["durum"], "etkin")

    def test_decisions_from_two_branches_meet_after_the_merge(self):
        answer, path = self.answer("yazim", self.rows("yazim")[0]), self.data / onay.LOG
        untouched = (self.data / onay.TABLES["yazim"].path).read_bytes()
        self.apply(HILAL, answer)
        first = path.read_text(encoding="utf-8")
        path.unlink()
        (self.data / onay.TABLES["yazim"].path).write_bytes(untouched)
        self.apply(OZAN, answer)
        path.write_text(first + path.read_text(encoding="utf-8").splitlines()[1] + "\n", encoding="utf-8")
        self.assertEqual(onay.reconcile(self.data, self.authors)["etkin satır"], [answer["anahtar"]])
        self.assertEqual(onay.unbacked(self.data, self.authors), [])

    def test_a_name_without_a_recorded_decision_does_not_count(self):
        rows = self.rows("bag")
        rows[0]["onaylayan_1"] = HILAL
        self.write("bag", rows)
        self.apply(OZAN, self.answer("bag", rows[0]))
        self.assertEqual(self.rows("bag")[0]["durum"], onay.WAITING)

    def test_a_recorded_name_outside_the_team_does_not_count(self):
        answer = self.answer("bag", self.rows("bag")[0])
        self.apply(OZAN, answer)
        path = self.data / onay.LOG
        path.write_text(path.read_text(encoding="utf-8") + path.read_text(encoding="utf-8").splitlines()[1].replace(OZAN, "biri") + "\n", encoding="utf-8")
        self.assertEqual(onay.reconcile(self.data, self.authors)["etkin satır"], [])

    def test_a_new_edition_of_the_source_asks_again(self):
        rule = self.rows("kural")[0]
        answer = self.answer("kural", rule)
        path = self.data / "kaynaklar.csv"
        rows = onay.read(path)
        for row in rows:
            row["surum_tarihi"] += " (yeni baskı)" if row["kaynak_id"] == rule["kaynak_id"] else ""
        with path.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)
        self.assertIn("satır ya da kaynağı değişmiş, yeniden bakılmalı", self.apply(OZAN, answer))

    def test_not_sure_is_not_an_approval(self):
        answer = self.answer("yazim", self.rows("yazim")[0])
        self.apply(HILAL, answer)
        self.apply(OZAN, {**answer, "karar": onay.UNSURE})
        self.assertEqual((self.rows("yazim")[0]["durum"], self.rows("yazim")[0]["onaylayan_2"]), (onay.WAITING, ""))

    def test_a_changed_row_needs_a_new_look(self):
        answer = self.answer("yazim", self.rows("yazim")[0], icerik="0" * 16)
        self.assertIn("satır ya da kaynağı değişmiş, yeniden bakılmalı", self.apply(HILAL, answer))
        self.assertEqual(self.rows("yazim")[0]["onaylayan_1"], "")

    def test_a_row_without_a_known_author_is_not_approved(self):
        self.authors.clear()
        self.assertIn("yazarı bilinmiyor (satır henüz commit edilmemiş)", self.apply(HILAL, self.answer("yazim", self.rows("yazim")[0])))

    def test_only_the_reviewed_lines_change(self):
        path = self.data / onay.TABLES["yazim"].path
        before = path.read_bytes().splitlines(keepends=True)
        self.apply(HILAL, self.answer("yazim", self.rows("yazim")[7]))
        after = path.read_bytes().splitlines(keepends=True)
        self.assertEqual([i for i, (a, b) in enumerate(zip(before, after, strict=True)) if a != b], [8])

    def test_a_cell_with_a_line_break_does_not_disturb_the_others(self):
        rows = self.rows("yazim")
        rows[3]["kaynak"] = 'ilk satır\n"ikinci" satır'
        self.write("yazim", rows)
        self.authors["yazim", onay.row_key(onay.TABLES["yazim"], rows[3]), onay.content(onay.TABLES["yazim"], rows[3])] = LEVENT
        self.apply(HILAL, self.answer("yazim", rows[3]), self.answer("yazim", rows[9]))
        after = self.rows("yazim")
        self.assertEqual([i for i, (a, b) in enumerate(zip(rows, after, strict=True)) if a != b], [3, 9])
        self.assertEqual(after[3]["kaynak"], rows[3]["kaynak"])

    def test_a_rule_needs_what_the_validator_asks(self):
        rows = self.rows("kural")
        good = next(r for r in rows if r["kural_id"] == "YUM-01")
        for person in (HILAL, OZAN):
            self.apply(person, self.answer("kural", good))
        row = next(r for r in self.rows("kural") if r["kural_id"] == "YUM-01")
        self.assertEqual((row["durum_satir"], row["kontrol_tarihi"]), ("etkin", "2027-01-02"))

    def test_a_rule_the_validator_rejects_stays_a_draft(self):
        table = onay.TABLES["kural"]
        rows = self.rows("kural")
        bad = next(r for r in rows if r["kural_id"] == "YUM-01")
        bad["kaynak_bolum"] = "[..]"
        self.write("kural", rows)
        self.authors["kural", "YUM-01", onay.content(table, bad)] = LEVENT
        self.apply(HILAL, self.answer("kural", bad))
        summary = self.apply(OZAN, self.answer("kural", bad))
        self.assertEqual(summary["etkin satır"], [])
        self.assertEqual(len(summary["iki onayı var ama denetimden geçmedi, taslak kaldı"]), 1)
        self.assertEqual(next(r for r in self.rows("kural") if r["kural_id"] == "YUM-01")["durum_satir"], "taslak")

    def test_a_status_typed_by_hand_is_found(self):
        path = self.data / onay.TABLES["bag"].path
        text = path.read_text(encoding="utf-8")
        path.write_text(text.replace(f"{onay.WAITING},,", f"etkin,{HILAL},{OZAN}", 1), encoding="utf-8")
        self.assertEqual(len(onay.unbacked(self.data, self.authors)), 1)


class AuthorTest(unittest.TestCase):
    def test_the_author_is_who_wrote_the_content_not_who_wrote_the_approval(self):
        with tempfile.TemporaryDirectory() as folder:
            data = pathlib.Path(folder) / "data"
            for table in onay.TABLES.values():
                (data / table.path).parent.mkdir(parents=True, exist_ok=True)
                with (data / table.path).open("w", encoding="utf-8", newline="") as file:
                    csv.writer(file, lineterminator="\n").writerow([*table.key, table.status, *table.reviewers])
            path = data / onay.TABLES["yazim"].path
            header = path.read_text(encoding="utf-8")

            def commit(name, line):
                path.write_text(header + line, encoding="utf-8")
                git = ["git", "-C", folder, "-c", f"user.name={name}", "-c", "user.email=t@example.invalid"]
                subprocess.run([*git, "add", "."], check=True)
                subprocess.run([*git, "-c", "commit.gpgsign=false", "commit", "-qm", "x"], check=True)
            subprocess.run(["git", "init", "-q", folder], check=True)
            commit("Levent Can Ceylan", "en:milk,süt,tr,taslak,,\n")
            commit("Ozan Karadaş", "en:milk,süt,tr,etkin,HilalHocaoglu,ozankrds\n")
            table = onay.TABLES["yazim"]
            row, = onay.read(path)
            self.assertEqual(onay.authors(data)["yazim", "en:milk|süt|tr", onay.content(table, row)], LEVENT)


class RepositoryTest(unittest.TestCase):
    def test_every_active_row_has_two_recorded_approvals(self):
        self.assertEqual(onay.unbacked(), [])


class ReadingTest(unittest.TestCase):
    def test_a_label_is_read_as_the_service_reads_it(self):
        found, _ = onay_olcum._read("Su, şeker, lait.")          # one French word on a Turkish label is chance
        self.assertEqual([concept for _, concept, _ in found], ["en:water", "en:sugar"])
        self.assertEqual(onay_olcum._rates((None, "Su, şeker, lait.")), (2, 3))


class PageTest(OnayCase):
    def build(self):
        products = self.data.parent / "p.jsonl"
        texts = [f"İçindekiler: şeker, aroma vericiler, peyniraltı suyu tozu, tuz {i}, </script><b>." for i in range(12)]
        products.write_text("\n".join(json.dumps({"ingredients_text": t}, ensure_ascii=False) for t in texts), encoding="utf-8")
        page = self.data.parent / "onay.html"
        real, onay_olcum.onay.authors = onay.authors, lambda _=None: self.authors
        self.addCleanup(setattr, onay_olcum.onay, "authors", real)
        steps, onay_olcum.STEPS = onay_olcum.STEPS, (0,)
        self.addCleanup(setattr, onay_olcum, "STEPS", steps)
        return onay_olcum.build(products, page), page.read_text(encoding="utf-8")

    def test_the_page_holds_every_draft_and_reviews_nothing_itself(self):
        summary, page = self.build()
        self.assertEqual(page.count("</script>"), 1, "label text cannot end the script")
        facts = json.loads(page.split("const V=", 1)[1].split(",$=i=>", 1)[0])
        self.assertEqual(len(facts["kartlar"]), sum(
            r[t.status] != "emekli" and not onay.is_active(r, t) for t in onay.TABLES.values() for r in onay.read(DATA / t.path)))
        self.assertTrue(any(" çalışmazsa geçerli" in line for c in facts["kartlar"] for line in c["ayrinti"]))
        self.assertGreater(facts["egri"][-1][1], facts["egri"][0][1])
        counts = [c["etiket"] or 0 for c in facts["kartlar"] if c["tur"] != "kural"]
        self.assertGreater(counts[0], 0)
        self.assertEqual(counts[-1], 0)
        self.assertIn("ozankrds: bakabileceği", summary)


class ServeTest(unittest.TestCase):
    def test_answers_are_saved_only_behind_the_token_and_for_the_team(self):
        with tempfile.TemporaryDirectory() as folder:
            folder, seen = pathlib.Path(folder), []
            (folder / "onay.html").write_text("sayfa", encoding="utf-8")
            server = onay.serve(folder, "127.0.0.1", 0, seen.append)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
            base = f"http://127.0.0.1:{server.server_address[1]}"

            def status(path, body=None):
                try:
                    data = None if body is None else json.dumps(body).encode()
                    return urllib.request.urlopen(urllib.request.Request(base + path, data)).status
                except urllib.error.HTTPError as error:
                    return error.code
            good = {"kisi": HILAL, "kararlar": []}
            self.assertEqual([status("/"), status(seen[0]), status("/cevap", good), status(seen[0] + "cevap", {"kisi": "../x", "kararlar": []})],
                             [404, 200, 404, 422])
            self.assertEqual(status(seen[0] + "cevap", good), 200)
            self.assertEqual([p.name for p in folder.glob("cevap-*")], [f"cevap-{HILAL}.json"])


if __name__ == "__main__":
    unittest.main()
