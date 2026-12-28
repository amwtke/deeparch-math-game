"""塔防乘除法题 (backend/cheng_chu.py) 的题库检查 + API 测试。

运行: uv run pytest tests/test_cheng_chu_api.py -v
"""
from __future__ import annotations

import operator
import re

import pytest

from backend import cheng_chu

_OPS = {"×": operator.mul, "÷": operator.truediv, "+": operator.add, "-": operator.sub}


def _value(side: str) -> float:
    """不用题库里的代码,另外算一遍:先乘除,后加减。"""
    t = side.split()
    for signs in ("×÷", "+-"):
        i = 1
        while i < len(t):
            if t[i] in signs:
                t[i - 1:i + 2] = [_OPS[t[i]](float(t[i - 1]), float(t[i + 1]))]
            else:
                i += 2
    assert len(t) == 1
    return float(t[0])


def test_every_item_has_three_choices_and_one_is_right():
    assert len(cheng_chu.BY_ID) == len(cheng_chu.ITEMS)
    for i in cheng_chu.ITEMS:
        assert i["sentence"].count("{}") == 1, i
        assert len(set(i["choices"])) == 3, i
        assert [cheng_chu.is_correct(i["id"], c) for c in i["choices"]].count(True) == 1, i
        assert i["clue"] and i["why"] and i["level"] in (1, 2, 3), i
        assert set(i["sets"]) <= set(cheng_chu.SETS), i
        assert len(i["id"]) <= 20, i


def test_pure_formulas_are_true_only_with_the_right_choice():
    checked = 0
    for i in cheng_chu.ITEMS:
        if i["kind"] == "CMP":  # 比大小
            x, y = (_value(re.sub(r"([×÷+])", r" \1 ", s)) for s in i["sentence"].split(" {} "))
            assert i["answer"] == (">" if x > y else "<" if x < y else "="), i
            continue
        if not re.fullmatch(r"[\d{} ×÷+-=]+", i["sentence"]):
            continue
        for choice in i["choices"]:
            left, right = i["sentence"].replace("{}", choice).split(" = ")
            assert (_value(left) == _value(right)) == (choice == i["answer"]), (i, choice)
        checked += 1
    assert checked > 400


def test_help_picture_matches_the_answer():
    for i in cheng_chu.ITEMS:
        if i["pic"]:
            p = i["pic"]
            assert i["answer"] == str(p["per"] * p["count"] if p["ask"] == "total" else p["count"]), i


# 试卷上的原题,答案是另外手算的 (同样的数在题库里都有)
@pytest.mark.parametrize("item_id,answer", [
    ("SUM-3-7", "21"), ("HAS-56-7", "8"), ("TAKE-81-9", "9"), ("STARD-6-5", "30÷6"),
    ("SHELL-7-2-8", "8"), ("FLIP-3-7", "4"), ("TEAM-24-4", "6"), ("CANT-6-6", "36÷9"),
    ("HOWD-32-8", "32÷8"), ("MOST-12-2-4", "2"), ("PAY-9-6", "6"), ("SWAP-9-3-2", "6"),
    ("CMP-0", ">"), ("CMP-1", "<"), ("CMP-2", "<"), ("CMP-3", "="),
    ("MULX-7-5", "5"), ("DIVX-32-8", "4"), ("DIVY-28-7", "28"), ("BOTH-2-5-7", "7"), ("BOTHX-6-9", "6"),
    ("TREE-10-5", "45"), ("BUY-9-8", "72"), ("HOWM-9-8", "9×8"), ("SELF-6-5", "35"),
    ("SPEND-4-5", "5"), ("LESS-8-8-5", "3"), ("SHARE-24-8", "3"), ("GAP-3-6-7", "21"),
])
def test_questions_from_the_paper(item_id, answer):
    assert cheng_chu.BY_ID[item_id]["answer"] == answer


@pytest.mark.parametrize("a,b,text", [
    (3, 7, "三七二十一"), (8, 3, "三八二十四"), (2, 5, "二五一十"), (2, 3, "二三得六"), (3, 4, "三四十二"), (5, 8, "五八四十"),
])
def test_kou_jue(a, b, text):
    assert cheng_chu.kou_jue(a, b) == text


def test_every_set_starts_easy():
    for s in cheng_chu.SETS:
        levels = [i["level"] for i in cheng_chu.ITEMS if s in i["sets"]]
        assert levels.count(1) >= 10 and {1, 2, 3} == set(levels)


def _send(client, text, combo=0, item_id="MUL-3-7"):
    return client.post("/api/ta-fang/cheng-chu", json={
        "item_id": item_id, "user_answer": text, "elapsed_ms": 6000, "current_combo": combo})


def test_bank_does_not_leak_answers(client):
    items = client.get("/api/ta-fang/cheng-chu").json()["items"]
    assert len(items) == len(cheng_chu.ITEMS) and "answer" not in items[0]


def test_answers_earn_coins_and_count_for_today(client):
    wrong = _send(client, "24", combo=4).json()
    assert (wrong["correct"], wrong["coins_earned"], wrong["new_combo"]) == (False, 0, 0)
    right = _send(client, "21", combo=2).json()
    assert (right["correct"], right["coins_earned"], right["new_combo"]) == (True, 15, 3)
    state = client.get("/api/state").json()
    assert (state["total_coins"], state["today_done"], state["today_correct"]) == (15, 2, 1)
    assert client.get("/api/stats").json()["wrong_top"] == []  # 加法的错题表不混进乘除法


def test_unknown_item(client):
    assert _send(client, "1", item_id="NOPE-1").status_code == 404
