"""The service refuses to start on data the validator rejects (04-veri-modeli §1: the service reads only validated rows)."""
import pathlib
import shutil
import tempfile
import unittest
from unittest import mock

from test_kb_validate import BrokenCopy, REVIEW


class StartupGuardTest(unittest.TestCase):
    def test_app_does_not_start_on_invalid_data(self):
        copy = BrokenCopy(self)
        copy.rule("CEL-01", **{**REVIEW, "kontrol_tarihi": ""})          # active without a review date
        with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(copy.data)}):
            from nutriscan.api import create_app
            with self.assertRaises(RuntimeError) as ctx:
                create_app()
        self.assertIn("review_date_missing", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
