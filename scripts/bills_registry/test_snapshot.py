"""Offline checks for the saved ParlInfo register."""
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import import_snapshot as snapshot


def listing(code="r100", count=1):
    return (f'ParliamentNumber:"48" of {count}&nbsp;matches '
            f'<li class="result"><input value="legislation/billhome/{code}">'
            '<div class="sumLink"><a href="page">Example Bill</a></div>'
            '<div class="sumMeta">Date: 22/09/2026</div></li>')


class SnapshotTests(unittest.TestCase):
    def test_rejects_partial_duplicate_refused_and_wrong_parliament(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for html in ("Access denied", listing(count=2), listing() * 2, listing().replace("48", "47")):
                (root / "listing0.html").write_text(html)
                with self.assertRaises(ValueError):
                    snapshot.inventory(root, 48)

    def test_plan_only_requests_new_pending_and_unassented_bills(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            rows = []
            for i, status in enumerate(["passed", "passed", "before_parliament", "negatived"]):
                key = f"au-federal-r{i}"
                rows.append(dict(key=key, parliament=48, status=status))
                (root / f"{key}.json").write_text(json.dumps(
                    dict(status=status, key_dates=[{"stage": "royal_assent"}] if not i else [])))
            (root / "index.json").write_text(json.dumps({"bills": rows}))
            (root / "listing0.html").write_text("".join(listing(f"r{i}", 5) for i in range(5)))
            with redirect_stdout(StringIO()) as output:
                snapshot.refresh(root, root, 48, plan=True)
            self.assertEqual([line.split()[0] for line in output.getvalue().splitlines()],
                             ["r1.html", "r2.html", "r4.html"])
            self.assertFalse((root / "au-federal-r4.json").exists())
            (root / "listing0.html").write_text(listing())
            with self.assertRaisesRegex(ValueError, "Missing published bills"):
                snapshot.refresh(root, root, 48, plan=True)
