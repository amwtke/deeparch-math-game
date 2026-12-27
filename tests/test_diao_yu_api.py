"""海底钓鱼 (diao-yu):题库和判分都借用现成的接口,这里只查 mode 记对了。

运行: uv run pytest tests/test_diao_yu_api.py -v
"""
from __future__ import annotations

from backend import db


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
