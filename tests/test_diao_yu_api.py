"""海底钓鱼 (diao-yu):题库和判分都借用现成的接口,这里查 mode 记对了,还有图鉴。

运行: uv run pytest tests/test_diao_yu_api.py -v
"""
from __future__ import annotations

import re
from pathlib import Path

from backend import db
from backend.diao_yu import FISH_KINDS


def _modes() -> list[str]:
    with db.get_conn() as conn:
        return [r["mode"] for r in conn.execute("SELECT mode FROM grammar_answers ORDER BY id")]


def test_fill_in_answers_are_recorded_as_diaoyu(client):
    r = client.post("/api/grammar/answer", json={
        "item_id": "1C-4", "user_answer": "quick", "mode": "diaoyu",
        "pred_misses": 0, "cat_misses": 0, "elapsed_ms": 3000,
    })
    assert r.status_code == 200, r.text
    assert not r.json()["correct"] and r.json()["book_count"] == 1  # 答错进三步闯关的错题本
    assert _modes() == ["diaoyu"]


def test_meaning_answers_keep_the_game_they_came_from(client):
    base = {"item_id": "U7W-0", "user_answer": "庆祝活动", "elapsed_ms": 3000}
    assert client.post("/api/ta-fang/answer", json={**base, "mode": "diaoyu"}).json()["correct"]
    assert client.post("/api/ta-fang/answer", json=base).json()["correct"]  # 塔防不传 mode
    assert _modes() == ["diaoyu", "tafang"]
    assert client.post("/api/ta-fang/answer", json={**base, "mode": "x"}).status_code == 422
    assert client.get("/api/state").json()["total_coins"] == 0


# ---------- 图鉴 ----------

def test_album_starts_empty_and_counts_catches(client):
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}
    r = client.post("/api/diao-yu/catch", json={"kind": "clown"})
    assert r.json() == {"kind": "clown", "count": 1, "is_new": True}
    assert client.post("/api/diao-yu/catch", json={"kind": "clown"}).json() == {"kind": "clown", "count": 2, "is_new": False}
    assert client.post("/api/diao-yu/catch", json={"kind": "silver", "count": 9}).json()["count"] == 9
    assert client.get("/api/diao-yu/album").json() == {"caught": {"clown": 2, "silver": 9}}


def test_catching_fish_does_not_count_as_answering(client):
    client.post("/api/diao-yu/catch", json={"kind": "whale"})
    state = client.get("/api/state").json()
    assert (state["total_coins"], state["total_answered"], state["today_done"]) == (0, 0, 0)


def test_bad_catches_are_rejected(client):
    assert client.post("/api/diao-yu/catch", json={"kind": "dragon"}).status_code == 404
    for count in (0, -1, 1000):
        assert client.post("/api/diao-yu/catch", json={"kind": "clown", "count": count}).status_code == 422
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}


def test_old_database_gets_the_album_table_and_keeps_its_data(client):
    client.post("/api/answer", json={"a": 8, "b": 5, "user_answer": 13, "elapsed_ms": 1000, "used_hint": False, "current_combo": 0})
    with db.get_conn() as conn:
        conn.execute("DROP TABLE fish_album")  # 装作是加图鉴以前的数据库
    db.init_db()
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}
    assert client.get("/api/state").json()["total_answered"] == 1


def test_reset_empties_the_album(client):
    client.post("/api/diao-yu/catch", json={"kind": "ray"})
    db.reset_all()
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}


def test_backend_and_drawings_list_the_same_fish():
    art = (Path(__file__).parent.parent / "frontend/games/diao-yu/art.js").read_text(encoding="utf-8")
    drawn = re.findall(r"^  (\w+): \{ name: '", art, re.M)
    assert sorted(drawn) == sorted(FISH_KINDS)
