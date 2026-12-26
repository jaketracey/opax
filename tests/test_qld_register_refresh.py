"""Queensland register outages must not turn another jurisdiction into a fallback."""
from pathlib import Path
import sqlite3
from unittest.mock import call, patch

import pytest
from requests import Response

from parli.ingest import conduct_interests_qld as qld


def response(status, body=b"", retry=None):
    result = Response()
    result.status_code = status
    result._content = body
    result._content_consumed = True
    if retry:
        result.headers["Retry-After"] = str(retry)
    return result


@pytest.fixture
def register(tmp_path):
    db = tmp_path / "previous database.sqlite"
    conn = sqlite3.connect(db)
    conn.execute("CREATE TABLE ext_interests (chamber TEXT, parliament INTEGER)")
    conn.execute("INSERT INTO ext_interests VALUES ('qld_la', ?)", (qld.QLD_PARLIAMENT,))
    conn.commit()
    conn.close()
    return db


@pytest.fixture
def gateway():
    with patch.object(qld, "_session") as session, patch.object(qld.time, "sleep") as wait:
        yield session.return_value.__enter__.return_value.get, wait


def test_retry_uses_same_register_and_respects_retry_after(gateway):
    get, wait = gateway
    get.side_effect = [response(504, retry=25), response(502), response(200, b"%PDF-register")]
    assert qld._register_pdf(None) == b"%PDF-register"
    assert wait.call_args_list == [call(25), call(30)]
    assert get.call_args_list == [call(qld.QLD_URL, timeout=120)] * 3


def test_persistent_gateway_failure_retains_register_and_stays_due(register, gateway, monkeypatch):
    get, _ = gateway
    get.side_effect = [response(504) for _ in range(3)]
    monkeypatch.setattr(qld, "CACHE_DIR", register.parent / "federal")
    before = register.read_bytes()
    with pytest.raises(SystemExit) as exc:
        qld.main(["--fetch", "--db", str(register)])
    assert exc.value.code == 3
    assert register.read_bytes() == before
    assert not list(register.parent.rglob("*.pdf"))
    runner = (Path(__file__).resolve().parents[1] / "scripts/weekly_refresh.sh").read_text()
    assert ",interests_qld," in next(line for line in runner.splitlines() if line.startswith("STALE_OK="))


def test_no_matching_register_still_fails(register, gateway):
    get, wait = gateway
    get.return_value = response(504, retry=600)
    conn = sqlite3.connect(register)
    conn.execute("UPDATE ext_interests SET chamber='senate'")
    conn.commit()
    conn.close()
    with pytest.raises(RuntimeError, match="no previous register"):
        qld._register_pdf(register)
    get.assert_called_once()
    wait.assert_not_called()


def test_invalid_document_is_not_a_gateway_hold(register, gateway):
    get, _ = gateway
    get.return_value = response(200, b"<html>No register</html>")
    with pytest.raises(ValueError, match="no PDF"):
        qld._register_pdf(register)
    get.assert_called_once()
