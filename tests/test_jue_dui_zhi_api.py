"""去绝对值题 (backend/jue_dui_zhi.py) 的题库检查 + API 测试。答案都是把数代进去另外验算的。

运行: uv run pytest tests/test_jue_dui_zhi_api.py -v
"""
from __future__ import annotations

import itertools
import re

import pytest

from backend import jue_dui_zhi as jdz

_STAGE = {s: [i for i in jdz.ITEMS if s in i["sets"]] for s in jdz.SETS}


def _code(text: str) -> str:
    """把 "c - [-(a - b)]"、"3(b - c)" 写成 Python 能算的样子。"""
    return re.sub(r"(\d)\(", r"\1*(", text.replace("[", "(").replace("]", ")").replace("，", " and "))


def _abs(text: str) -> str:
    """两层以内的绝对值。"""
    return re.sub(r"\|([^|]+)\|", r"abs(\1)", re.sub(r"\|((?:[^|]|\|[^|]+\|)+?)\|(?= =|$)", r"abs(\1)", text))


def _worlds(cond: str, used: str = ""):
    """满足条件的各种取值。"""
    names, code = sorted(set(re.findall(r"[a-z]", cond + used))), compile(_code(cond), "", "eval")
    for values in itertools.product(range(-5, 7), repeat=len(names)):
        env = dict(zip(names, values))
        if eval(code, {}, env):
            yield env


def _sign(cond: str, expr: str) -> str:
    code = compile(_code(expr), "", "eval")
    seen = {(v > 0) - (v < 0) for v in (eval(code, {}, w) for w in _worlds(cond, expr))}
    return {(1,): jdz.POS, (-1,): jdz.NEG}.get(tuple(seen), jdz.ANY)


def test_every_item_is_well_formed():
    assert len(jdz.BY_ID) == len(jdz.ITEMS)
    for i in jdz.ITEMS:
        assert i["sentence"].count("{}") == 1 and i["clue"] and i["why"] and i["ask"], i
        assert len(set(i["choices"])) == len(i["choices"]) == (4 if i["center"] is not None else 3), i
        assert [jdz.is_correct(i["id"], c) for c in i["choices"]].count(True) == i["need"], i
        assert len(i["id"]) <= 32 and "−" not in str(i), i


def test_every_stage_has_enough_of_each_level():
    for s, items in _STAGE.items():
        for level in (1, 2, 3):
            assert sum(i["level"] == level for i in items) >= 4, (s, level)


def test_signs():
    items = _STAGE["abs1"] + [i for i in _STAGE["abs2"] if i["step"] == 1]
    for i in items:
        cond, expr = re.fullmatch(r"(.+)，(.+) 是\{\}", i["sentence"]).groups()
        assert i["answers"] == [_sign(cond, expr)], i
        if i["marks"]:  # 数轴上的顺序要和条件一致
            assert all(eval(" < ".join(i["marks"]), {}, w) for w in _worlds(cond)), i


def test_opening_the_absolute_value():
    chains: dict[str, list] = {}
    for i in _STAGE["abs2"]:
        chains.setdefault(i["chain"], []).append(i)
    for steps in chains.values():
        assert [i["step"] for i in steps] == [1, 2, 3]
        cond = steps[0]["sentence"].split("，")[0]
        for i in steps[1:]:
            left, *middle = i["sentence"].split("，")[-1].split(" = ")[:-1]
            for text in [*middle, *i["choices"]]:  # 只有对的那个,在每一组数里都和原式相等
                same = all(eval(_abs(left), {}, w) == eval(_code(text), {}, w) for w in _worlds(cond, left))
                assert same == (text in middle or text in i["answers"]), (i, text)


def test_c_minus_abs():
    """c - |a - b|: a > b 时是 c - a + b,a < b 时是 c + a - b。"""
    ends = {i["sentence"]: i["answers"] for i in _STAGE["abs2"]}
    assert ends["c - |a - b| = c - (a - b) = {}"] == ["c - a + b"]
    assert ends["c - |a - b| = c - [-(a - b)] = {}"] == ["c + a - b"]


def _roots(equation: str, **env) -> list[int]:
    left, right = equation.split(" = ")
    return [x for x in range(-60, 61) if eval(_abs(left), {}, {"x": x, **env}) == eval(right, {}, env)]


def test_equations():
    for i in _STAGE["abs3"]:
        assert [str(x) for x in _roots(i["sentence"].split("，")[0])] == i["answers"], i
        assert all(abs(int(c) - i["center"]) <= 6 for c in i["choices"]), i  # 数轴上画得下


def test_number_of_solutions():
    def text(n):
        return f"{n} 个解" if n else "没有解"
    for i in _STAGE["abs4"]:
        if i["kind"] == "LET":
            cond, eq = re.fullmatch(r"(.+)，(.+) 有几个解？\{\}", i["sentence"]).groups()
            assert {text(len(_roots(eq, **w))) for w in _worlds(cond.replace("m = 0", "m == 0"))} == set(i["answers"]), i
        elif i["kind"] == "THREE":
            eq = i["sentence"].split(" 正好")[0]
            assert [c for c in i["choices"] if len(_roots(eq, a=int(c))) == 3] == i["answers"], i
        else:
            assert i["answers"] == [text(len(_roots(i["sentence"].split(" 有几个解")[0])))], i


def _send(client, item_id, text, combo=0):
    return client.post("/api/diao-yu/abs", json={
        "item_id": item_id, "user_answer": text, "elapsed_ms": 6000, "current_combo": combo})


def test_bank_does_not_leak_answers(client):
    items = client.get("/api/diao-yu/abs").json()["items"]
    assert len(items) == len(jdz.ITEMS) and "answers" not in items[0]


def test_answers_earn_coins_and_count_for_today(client):
    assert _send(client, "EQM-1-3", "3").json()["correct"] is False
    assert [_send(client, "EQM-1-3", x).json()["correct"] for x in ("-2", "4")] == [True, True]  # 两个解都收
    state = client.get("/api/state").json()
    assert (state["total_coins"], state["today_done"], state["today_correct"]) == (20, 3, 2)
    assert client.get("/api/stats").json()["wrong_top"] == []  # 不混进加法的错题表


@pytest.mark.parametrize("item_id", ["NOPE-1", "MUL-3-7"])
def test_unknown_item(client, item_id):
    assert _send(client, item_id, "1").status_code == 404
