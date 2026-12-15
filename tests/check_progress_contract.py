"""Exercise BE-3 conflict and restart behavior with the web fixtures, without a DB."""

import json
import os
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import django
from django.conf import settings

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, os.environ.get("ASP_BE3_ROOT", str(ROOT.parent / "session-portal-backend-be3")))
os.environ["DJANGO_SETTINGS_MODULE"] = "arbisoft_sessions_portal.settings.test"
settings.LOGGING_CONFIG = None
django.setup()

from events.services import progress
from users.errors import MobileError, api_error


def check():
    fixture = json.loads((ROOT / "docs/contracts/progress-conflict.json").read_text())
    state = fixture["data"]["canonical"]
    received = datetime.fromisoformat(state["server_received_at"])
    row = SimpleNamespace(**{**state, "server_received_at": received, "completed_at": None})
    asset = SimpleNamespace(pk=row.asset_id, event_id=row.event_id, media_version=row.media_version)
    data = dict(mutation_id="fixture", play_session_id="session", sequence=1, base_revision=row.revision - 1)
    # Keep record's conflict decision, snapshot and DRF error renderer real.
    # Bypass only the transaction wrapper and database dependencies.
    with patch.multiple(progress, advisory_lock=Mock(), fingerprint=Mock(), lock_asset=Mock(return_value=asset),
                        ProgressMutationReceipt=Mock(), WatchProgress=Mock(), WatchProgressSession=Mock()):
        progress.ProgressMutationReceipt.objects.filter().first.return_value = None
        progress.WatchProgress.objects.select_for_update().filter().first.return_value = row
        progress.WatchProgressSession.objects.select_for_update().get_or_create.return_value = (
            SimpleNamespace(highest_sequence=0), False
        )
        try:
            progress.record.__wrapped__(SimpleNamespace(user=SimpleNamespace(pk=1)), data)
        except MobileError as exc:
            response = api_error(exc, {})
            assert {"status": response.status_code, "data": response.data} == fixture
        else:
            raise AssertionError("Expected revision_conflict")


def check_restart(filename):
    steps = json.loads((ROOT / "docs/contracts" / filename).read_text())
    row = SimpleNamespace(duration_s=1000, revision=0, completed_at=None, save=Mock())
    for step in steps:
        write = step["write"]
        if write is None:
            continue
        assert write["base_revision"] == row.revision
        data = dict(write, position_s=step["position_s"], duration_s=row.duration_s,
                    play_session_id="session", origin_platform="web")
        progress.advance(row, data)
        assert row.position_s == step["position_s"]
        assert bool(row.completed_at) == write["completed"]


if __name__ == "__main__":
    check()
    check_restart("progress-restart.json")
    check_restart("progress-restart-finish.json")
    print("BE-3 conflict response and restart rules match the web fixtures")
