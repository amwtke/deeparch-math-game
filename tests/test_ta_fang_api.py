"""蛋糕保卫战 (ta-fang) 的题库完整性 + API 测试。

运行: uv run pytest tests/test_ta_fang_api.py -v
"""
from __future__ import annotations

import json
from itertools import permutations
from pathlib import Path

import pytest

from backend import grammar, ta_fang


@pytest.mark.parametrize("item", ta_fang.ITEMS, ids=lambda i: i["id"])
def test_item_has_one_right_choice(item):
    extra = item["id"] in ta_fang.EXTRA  # 只在塔防里有的题:有 ask;除了补词组都用 [[ ]] 标重点
    if item.get("chunks"):
        return  # 仿写整句另外查
    marked = extra and not item["id"].startswith("U7P")
    assert item["sentence"].count("{}") == (0 if marked else 1)
    assert item["sentence"].count("[[") == item["sentence"].count("]]")
    assert bool(item.get("ask")) == extra and marked == ("[[" in item["sentence"])
    assert len({grammar.normalize(c) for c in item["choices"]}) == 3
    judge = ta_fang.is_correct if extra else grammar.is_correct
    assert [judge(item["id"], c) for c in item["choices"]].count(True) == 1
    assert item["clue"] and item["why"]


def test_every_drill_sentence_is_used():
    drills = {i["id"] for s in grammar.STAGES if s["kind"] == "drill" for i in s["items"]}
    assert {i["id"] for i in ta_fang.ITEMS} == drills | set(ta_fang.EXTRA)


def test_every_sentence_has_an_up_to_date_recording():
    voice = Path(__file__).parent.parent / "frontend/games/ta-fang/voice"
    recorded = json.loads((voice / "sentences.json").read_text("utf-8"))
    assert recorded == ta_fang.spoken_sentences(), "句子变了,重跑 tools/make_ta_fang_voice.py"
    assert {p.stem for p in voice.glob("*.mp3")} == set(recorded)


def test_unit7_repeats_the_points_missed_on_paper():
    unit7 = [i for i in ta_fang.ITEMS if i["id"].startswith("U7")]
    focus = {i["id"] for i in unit7 if i["focus"]}
    assert len(unit7) == 91 and len(focus) == 34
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


def test_meaning_and_reading_questions_are_judged_without_the_book(client):
    def answer(text):
        return client.post("/api/ta-fang/answer", json={
            "item_id": "U7W-0", "user_answer": text, "elapsed_ms": 3000}).json()
    assert answer("生日礼物") == {"correct": False, "right_words": 0, "today_done": 1,
                               "coins_lost": 0, "gems_lost": 0, "loss_doubled": False}  # 本来就是 0,没得扣
    assert answer("庆祝活动")["correct"] is True
    assert client.get("/api/grammar/progress").json()["book"] == []
    assert client.get("/api/state").json()["total_coins"] == 0
    r = client.post("/api/ta-fang/answer", json={"item_id": "1A-0", "user_answer": "my", "elapsed_ms": 0})
    assert r.status_code == 404


@pytest.mark.parametrize("item", [i for i in ta_fang.ITEMS if i.get("chunks")], ids=lambda i: i["id"])
def test_copy_sentence_can_be_built_and_has_one_spare_chunk(item):
    answer = ta_fang.EXTRA[item["id"]]["answer"]
    assert len(set(item["chunks"])) == len(item["chunks"]) and item["ask"] and "[[" in item["sentence"]
    assert ta_fang.is_correct(item["id"], answer)
    spare = [c for c in item["chunks"] if ta_fang.is_correct(item["id"], answer + " " + c)]
    assert not spare
    # 词块的所有排法里,只有登记过的写法算对,而且都少用一块
    right = [p for p in permutations(item["chunks"], len(item["chunks"]) - 1)
             if ta_fang.is_correct(item["id"], " ".join(p))]
    assert right and all(set(p) == set(right[0]) for p in right)


def test_typed_sentence_ignores_case_and_punctuation(client):
    def send(text):
        return client.post("/api/ta-fang/answer", json={
            "item_id": "U7S-1", "user_answer": text, "elapsed_ms": 3000}).json()
    assert send("my mum prepares delicious food for us every day")["correct"]
    assert send("Every day, my mother prepares delicious food for us.")["correct"]
    wrong = send("My mother prepare delicious food")
    assert not wrong["correct"] and wrong["right_words"] == 2
