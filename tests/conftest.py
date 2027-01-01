"""共享 pytest fixtures。"""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client(monkeypatch, tmp_path: Path):
    """每个测试用临时数据库,并且当作已经登录了 (登录本身在 test_auth.py 里测)。"""
    tmp_db = tmp_path / "test.db"
    from backend import auth, db
    monkeypatch.setattr(db, "DATA_DIR", tmp_path)
    monkeypatch.setattr(db, "DB_PATH", tmp_db)
    db.init_db()
    from backend.main import app

    async def logged_in():
        return {"id": 1, "username": "测试", "password_hash": ""}

    app.dependency_overrides[auth.optional_user] = logged_in
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def site(monkeypatch, tmp_path: Path):
    """真的要登录的网站:临时数据目录,没有人登录。返回一个"开一台新设备"的函数。"""
    from backend import auth, db
    monkeypatch.setattr(db, "DATA_DIR", tmp_path)
    monkeypatch.setattr(db, "DB_PATH", None)
    monkeypatch.delenv("MATH_GAME_INVITE", raising=False)
    monkeypatch.delenv("MATH_GAME_MAX_USERS", raising=False)
    monkeypatch.delenv("MATH_GAME_ICP", raising=False)
    for limiter in auth.LIMITERS:
        limiter.reset()
    db.init_accounts()
    from backend.main import app
    return lambda: TestClient(app, follow_redirects=False)
