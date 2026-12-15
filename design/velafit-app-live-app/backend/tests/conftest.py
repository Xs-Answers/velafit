"""Pytest session-wide isolation.

Environment must be configured before any test module imports backend app
modules: `backend.app.core.database` builds the async engine at import time.
"""

import os
import tempfile
import uuid
from pathlib import Path

_TMP_DB = Path(tempfile.gettempdir()) / f"velafit_test_suite_{os.getpid()}_{uuid.uuid4().hex[:8]}.db"

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_TMP_DB.as_posix()}"
os.environ["OPENAI_API_KEY"] = ""
os.environ["AI_API_KEY"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["WECHAT_MOCK_ENABLED"] = "true"
os.environ["REQUIRE_AUTH"] = "false"
os.environ["REDIS_URL"] = ""


def pytest_sessionfinish(session, exitstatus):
    for suffix in ("", "-wal", "-shm", "-journal"):
        Path(str(_TMP_DB) + suffix).unlink(missing_ok=True)
