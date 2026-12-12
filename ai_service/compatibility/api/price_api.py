"""Compatibility entrypoint for the canonical price API."""
from app.price_api.app import *  # noqa: F401,F403
from app.price_api.app import app

__all__ = ["app"]
