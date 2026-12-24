"""Agency cross-links shared by the Commonwealth annual report and QAO exports."""
import json
from pathlib import Path
import subprocess


def report_agencies(root: Path) -> dict:
    """Use the same agency directory that will survive the nightly review gate."""
    path = "portal/public/agencies.json"
    holds = root / "scripts/vm/gate_hold.txt"
    if holds.exists() and any(line.split()[:1] == ["suppliers"] for line in holds.read_text().splitlines()):
        # The supplier group owns the agency directory. Even expired holds
        # restore HEAD. Never fall back to an unreviewed index on a Git error.
        try:
            raw = subprocess.check_output(["git", "show", f"HEAD:{path}"], cwd=root)
        except subprocess.CalledProcessError as exc:
            raise ValueError("Could not read the published agency directory") from exc
    else:
        raw = (root / path).read_bytes()
    return json.loads(raw)
