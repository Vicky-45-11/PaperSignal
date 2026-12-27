"""Private object storage.

Two backends behind one interface (put / put_at / get / delete):

* local (default): files live outside any web root, named by random keys, mode 0600.
* db: bytes live in the stored_files table. Used on serverless hosts such as Vercel,
  whose disk does not persist, so no storage service credential is needed.

Either way files are only served through an authorised, signed API route.
"""
from __future__ import annotations

import hashlib
import os
import secrets
from pathlib import Path

from .config import get_settings


def checksum(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _db() -> bool:
    return get_settings().storage_backend == "db"


def _check_key(key: str) -> str:
    if not key or ".." in key or key.startswith("/") or "\\" in key:
        raise ValueError("invalid storage key")
    return key


def _root() -> Path:
    root = Path(get_settings().storage_dir)
    root.mkdir(parents=True, exist_ok=True)
    return root


def _path(key: str) -> Path:
    _check_key(key)
    p = (_root() / key).resolve()
    if _root().resolve() not in p.parents:
        raise ValueError("invalid storage key")
    return p


def put_at(key: str, data: bytes) -> str:
    """Write bytes under an exact key (used for files derived from another, e.g. '<key>.ocr.json')."""
    _check_key(key)
    if _db():
        from .db import SessionLocal
        from .models import StoredFile

        with SessionLocal() as db:
            db.merge(StoredFile(key=key, owner_id=key.split("/", 1)[0], data=data))
            db.commit()
        return key
    p = _path(key)
    p.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    return key


def put(owner_id: str, data: bytes, suffix: str = "") -> str:
    return put_at(f"{owner_id}/{secrets.token_hex(16)}{suffix}", data)


def get(key: str) -> bytes:
    if _db():
        from .db import SessionLocal
        from .models import StoredFile

        with SessionLocal() as db:
            row = db.get(StoredFile, _check_key(key))
            if row is None:
                raise FileNotFoundError(key)
            return bytes(row.data)
    return _path(key).read_bytes()


def get_optional(key: str) -> bytes | None:
    try:
        return get(key)
    except FileNotFoundError:
        return None


def delete(key: str) -> None:
    if _db():
        from sqlalchemy import delete as sql_delete

        from .db import SessionLocal
        from .models import StoredFile

        with SessionLocal() as db:
            db.execute(sql_delete(StoredFile).where(StoredFile.key == _check_key(key)))
            db.commit()
        return
    try:
        _path(key).unlink()
    except FileNotFoundError:
        pass


def delete_owner(owner_id: str) -> None:
    if _db():
        from sqlalchemy import delete as sql_delete

        from .db import SessionLocal
        from .models import StoredFile

        with SessionLocal() as db:
            db.execute(sql_delete(StoredFile).where(StoredFile.owner_id == owner_id))
            db.commit()
        return
    d = _root() / owner_id
    if d.exists():
        for f in d.iterdir():
            f.unlink()
        d.rmdir()
