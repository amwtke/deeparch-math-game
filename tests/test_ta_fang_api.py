"""蛋糕保卫战 (ta-fang) 的题库完整性 + API 测试。

运行: uv run pytest tests/test_ta_fang_api.py -v
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from backend import grammar, ta_fang


@pytest.mark.parametrize("item", ta_fang.ITEMS, ids=lambda i: i["id"])
def test_item_has_one_right_choice(item):
    assert item["sentence"].count("{}") == 1
    assert len({grammar.normalize(c) for c in item["choices"]}) == 3
    assert [grammar.is_correct(item["id"], c) for c in item["choices"]].count(True) == 1
    assert item["clue"] and item["why"]


def test_every_drill_sentence_is_used():
    drills = {i["id"] for s in grammar.STAGES if s["kind"] == "drill" for i in s["items"]}
    assert {i["id"] for i in ta_fang.ITEMS} == drills


def test_every_sentence_has_an_up_to_date_recording():
    voice = Path(__file__).parent.parent / "frontend/games/ta-fang/voice"
    recorded = json.loads((voice / "sentences.json").read_text("utf-8"))
    assert recorded == ta_fang.spoken_sentences(), "句子变了,重跑 tools/make_ta_fang_voice.py"
    assert {p.stem for p in voice.glob("*.mp3")} == set(recorded)


def test_unit7_repeats_the_points_missed_on_paper():
    unit7 = [i for i in ta_fang.ITEMS if i["id"].startswith("U7")]
    focus = {i["id"] for i in unit7 if i["focus"]}
    assert len(unit7) == 47 and len(focus) == 25
    assert {"U7A-0", "U7B-0"} <= focus and "U7E-0" not in focus
    assert not any(i["focus"] for i in ta_fang.ITEMS if not i["id"].startswith("U7"))


def test_bank(client):
    r = client.get("/api/ta-fang/bank")
    assert r.status_code == 200
    items = r.json()["items"]
    assert len(items) == len(ta_fang.ITEMS)
    assert "answer" not in items[0]
    assert next(i for i in items if i["id"] == "U7A-0")["focus"] is True


def _answer(client, text):
    r = client.post("/api/grammar/answer", json={
        "item_id": "1C-4", "user_answer": text, "mode": "tafang",
        "pred_misses": 0, "cat_misses": 0, "elapsed_ms": 3000,
    })
    assert r.status_code == 200, r.text
    return r.json()


def test_answers_count_for_today_and_wrong_ones_go_to_the_book(client):
    wrong = _answer(client, "quick")
    assert not wrong["correct"] and wrong["book_count"] == 1
    right = _answer(client, "quickly")
    assert right["correct"] and right["today_done"] == 2
    assert client.get("/api/state").json()["total_coins"] == 0  # 英语不发金币
