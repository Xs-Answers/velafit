"""Backward-compatible entrypoint for `uvicorn backend.main:app`."""

import os
from .app.main import app

__all__ = ["app"]

if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8787"))
    uvicorn.run("backend.main:app", host="0.0.0.0", port=port, reload=True)
