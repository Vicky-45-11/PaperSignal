"""Vercel entrypoint: every request is routed here (see vercel.json) and served by the FastAPI app."""
from papersignal.main import app  # noqa: F401
