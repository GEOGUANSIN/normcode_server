"""
NormCode Server UI

Unified web dashboard for the NormCode Deployment Server.
Combines monitoring, plan management, and run control.
"""

from pathlib import Path
from fastapi import APIRouter
from fastapi.responses import FileResponse

router = APIRouter()

# Get the path to the static HTML file
STATIC_DIR = Path(__file__).parent.parent / "static"
INDEX_HTML = STATIC_DIR / "index.html"


@router.get("/ui")
async def server_ui():
    """Serve the unified NormCode Server dashboard."""
    return FileResponse(INDEX_HTML)
