"""Private object storage.

Local backend: files live outside any web root, named by random keys, mode 0600, and are
only served through an authorised, signed API route. The interface (put/get/delete) is
the boundary for Supabase Storage (private bucket + signed URLs) in production.
"""
from __future__ import annotations

import hashlib
import os
import secrets
from pathlib import Path

from .config import get_settings


def checksum(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _root() -> Path:
    root = Path(get_settings().storage_dir)
    root.mkdir(parents=True, exist_ok=True)
    return root


def _path(key: str) -> Path:
    if not key or ".." in key or key.startswith("/") or "\\" in key:
        raise ValueError("invalid storage key")
    p = (_root() / key).resolve()
    if _root().resolve() not in p.parents:
        raise ValueError("invalid storage key")
    return p


def put(owner_id: str, data: bytes, suffix: str = "") -> str:
    key = f"{owner_id}/{secrets.token_hex(16)}{suffix}"
    p = _path(key)
    p.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    return key


def get(key: str) -> bytes:
    return _path(key).read_bytes()


def delete(key: str) -> None:
    try:
        _path(key).unlink()
    except FileNotFoundError:
        pass


def delete_owner(owner_id: str) -> None:
    d = _root() / owner_id
    if d.exists():
        for f in d.iterdir():
            f.unlink()
        d.rmdir()
