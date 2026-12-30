""""去绝对值"题 (七年级上),海底钓鱼 (diao-yu) 和蛋糕保卫战 (ta-fang) 共用。

关键不是算答案,是先判断绝对值里面是正还是负: 正的照抄,负的整体加负号。
四关 (SETS),一关只加一个难点:
  abs1 正还是负:   b < a < 0,a - b 是正数、负数,还是不能确定
  abs2 去掉绝对值: 同一道题连着做三步 (chain / step): 判正负 → |a - b| 是 (a - b) 还是 -(a - b) → 代回 c - |a - b| 展开
  abs3 解方程:     |x - 1| = 3,两个解都要找到 (need)
  abs4 有几个解:   右边是正数、0、负数时各有几个解,再到两层绝对值

判分走 POST /api/diao-yu/abs。tests/test_jue_dui_zhi_api.py 会把数代进去,另外验算每一道题。
减号用键盘上的 "-",像素字体里没有 "−"。加新题尽量加在每张表的末尾,题号是按顺序排的。
"""
from __future__ import annotations

from collections.abc import Iterator
from typing import Any

SETS = ("abs1", "abs2", "abs3", "abs4")

POS, NEG, ANY = "正数", "负数", "不能确定"
_SIGNS = [POS, NEG, ANY]


def _item(stage: str, kind: str, key: Any, level: int, line: str, answers: list[str], choices: list[str],
          ask: str, clue: str, why: str, **more: Any) -> dict[str, Any]:
    """more: chain / step (连着钓的题)、marks (数轴上从左到右的字母)、center / dist / axis (解方程)。"""
    return {
        "id": f"{kind}-{key}", "kind": kind, "sets": [stage], "level": level, "sentence": line,
        "answers": answers, "need": len(answers), "choices": choices, "ask": ask, "clue": clue, "why": why,
        "focus": False, "chain": "", "step": 0, "marks": [], "center": None, "dist": 0, "axis": False, **more,
    }


def _marks(cond: str) -> list[str]:
    """"b < a < 0" → 数轴上从左到右是 b、a、0。"""
    return cond.split(" < ") if "<" in cond else cond.split(" > ")[::-1]


# ============== 第 1 关:正还是负 ==============

# 难度, 条件, 被减数, 减数
_DIFFS = [
    (1, "a > b", "a", "b"), (1, "a > b", "b", "a"), (1, "m < n", "m", "n"), (1, "m < n", "n", "m"),
    (1, "x > 3", "x", "3"), (1, "x > 3", "3", "x"), (1, "x < 5", "x", "5"), (1, "x < 5", "5", "x"),
    (2, "b < a < 0", "a", "b"), (2, "b < a < 0", "b", "a"), (2, "b < 0 < a", "a", "b"), (2, "b < 0 < a", "b", "a"),
    (2, "0 < m < n", "m", "n"), (2, "0 < m < n", "n", "m"), (2, "x < y < 0", "x", "y"), (2, "x < y < 0", "y", "x"),
    (3, "d < c < b < a < 0", "c", "b"), (3, "d < c < b < a < 0", "b", "c"), (3, "d < c < b < a < 0", "d", "a"),
    (3, "d < c < b < a < 0", "a", "c"), (3, "c < b < 0 < a", "c", "a"), (3, "c < b < 0 < a", "b", "c"),
]
# 不是简单的大减小:难度, 条件, 式子, 正负, 提示, 解析
_OTHERS = [
    (1, "a < 0", "-a", POS, "找个数试试：a = -2 时，-a 是几？", "负数的相反数是正数"),
    (1, "a > 0", "-a", NEG, "找个数试试：a = 2 时，-a 是几？", "正数的相反数是负数"),
    (1, "a > 0，b > 0", "a - b", ANY, "试两组数：a = 5、b = 1，再试 a = 1、b = 5", "不知道 a 和 b 谁大，正负就定不下来"),
    (2, "b < a < 0", "a + b", NEG, "两个都是负数，加起来呢？", "负数加负数，还是负数"),
    (2, "b < 0 < a", "a + b", ANY, "试两组数：a = 5、b = -1，再试 a = 1、b = -5", "一正一负相加，要看谁离 0 更远"),
    (2, "a < 0，b < 0", "a - b", ANY, "试两组数：a = -1、b = -5，再试 a = -5、b = -1", "只知道都是负数，不知道谁大，定不下来"),
    (2, "a > 0，b < 0", "a - b", POS, "减去负数，等于加上正数", "正数减负数，越减越大，是正数"),
    (3, "d < c < b < a < 0", "d - (b - c)", NEG, "先看括号里：b - c 是正数。d 是负数", "负数减正数，更小了，是负数"),
    (3, "d < c < b < a < 0", "a - 3(b - c)", NEG, "先看括号里：b - c 是正数。a 是负数", "负数减正数，更小了，是负数"),
    (3, "d < c < b < a < 0", "(b - c) - d", POS, "先看括号里：b - c 是正数。d 是负数", "正数减负数，更大了，是正数"),
    (3, "c < b < 0 < a", "a - b - c", POS, "b、c 都是负数，减负数等于加正数", "正数减去两个负数，更大了，是正数"),
    (3, "c < b < 0 < a", "a - (b - c)", ANY, "a 是正数，b - c 也是正数，谁大呢？", "两个正数相减，不知道谁大，定不下来"),
]


def _signs() -> Iterator[dict[str, Any]]:
    ask = "正还是负？选对的那个！"
    for n, (level, cond, p, q) in enumerate(_DIFFS, 1):
        marks = _marks(cond)
        up = marks.index(p) > marks.index(q)
        yield _item("abs1", "SIGN", n, level, f"{cond}，{p} - {q} 是{{}}", [POS if up else NEG], _SIGNS, ask,
                    f"先看 {p} 和 {q} 谁大。数轴上，右边的大", _size(p, q, up), marks=marks)
    for n, (level, cond, expr, sign, clue, why) in enumerate(_OTHERS, 1):
        yield _item("abs1", "SIGNX", n, level, f"{cond}，{expr} 是{{}}", [sign], _SIGNS, ask, clue, why,
                    marks=[] if "，" in cond else _marks(cond))


def _size(p: str, q: str, up: bool) -> str:
    return f"{p} 比 {q} 大，大的减小的，是正数" if up else f"{p} 比 {q} 小，小的减大的，是负数"


# ============== 第 2 关:去掉绝对值 ==============

# 难度, 条件, 绝对值里面 (两项和中间的符号), 里面是正还是负, 外面的数, 外面的符号
_OPENS = [
    (1, "a > b", "a", "-", "b", POS, "c", "+"), (1, "a > b", "a", "-", "b", POS, "c", "-"),
    (1, "m > n", "m", "-", "n", POS, "p", "-"), (1, "x > 3", "x", "-", "3", POS, "y", "-"),
    (2, "a < b", "a", "-", "b", NEG, "c", "-"), (2, "a < b", "a", "-", "b", NEG, "c", "+"),
    (2, "a > b", "b", "-", "a", NEG, "c", "-"), (2, "x < 3", "x", "-", "3", NEG, "5", "-"),
    (2, "b < a < 0", "b", "-", "a", NEG, "c", "-"), (2, "b < 0 < a", "a", "-", "b", POS, "c", "-"),
    (2, "m < n < 0", "m", "-", "n", NEG, "p", "+"),
    (3, "d < c < b < a < 0", "c", "-", "b", NEG, "a", "-"), (3, "d < c < b < a < 0", "d", "-", "a", NEG, "b", "-"),
    (3, "d < c < b < a < 0", "b", "-", "c", POS, "d", "-"), (3, "b < a < 0", "a", "+", "b", NEG, "c", "-"),
    (3, "c < b < 0 < a", "c", "-", "a", NEG, "b", "+"),
]


def _opens() -> Iterator[dict[str, Any]]:
    flip = {"+": "-", "-": "+"}
    for n, (level, cond, p, op, q, sign, c, out) in enumerate(_OPENS, 1):
        inner, up, marks = f"{p} {op} {q}", sign == POS, _marks(cond)
        plain, minus = f"({inner})", f"-({inner})"
        chain = {"chain": f"OPEN-{n}", "marks": marks}
        minus_pair = op == "-"
        yield _item("abs2", "OPEN", f"{n}-1", level, f"{cond}，{inner} 是{{}}", [sign], _SIGNS,
                    f"要算 {c} {out} |{inner}|。第 1 步：里面是正还是负？",
                    f"先看 {p} 和 {q} 谁大。数轴上，右边的大" if minus_pair else "两个都是负数，加起来呢？",
                    _size(p, q, up) if minus_pair else "负数加负数，还是负数", step=1, **chain)

        yield _item("abs2", "OPEN", f"{n}-2", level, f"{inner} 是{sign}，|{inner}| = {{}}", [plain if up else minus],
                    [plain, minus, f"({p} {flip[op]} {q})"], "第 2 步：去掉绝对值，要不要加负号？",
                    "里面是正数，照抄；里面是负数，整体前面加负号",
                    "里面是正数，去掉绝对值照抄" if up else "里面是负数，整体加上负号才变成正数", step=2, **chain)

        s1 = out if up else flip[out]                   # 展开以后 p 前面的符号
        s2 = s1 if op == "+" else flip[s1]              # q 前面的符号
        same = "+" if out == ("+" if up else "-") else "-"  # 两层符号合起来是加还是减
        mid = plain if up else f"[{minus}]"
        clue = "" if up else ("减去一个负的，等于加上：" if out == "-" else "加上一个负的，等于减去：") + f"{c} {same} {plain}。"
        rule = "括号前是减号，去括号时里面每一项都变号" if same == "-" else "括号前是加号，去括号时里面不变号"
        yield _item("abs2", "OPEN", f"{n}-3", level, f"{c} {out} |{inner}| = {c} {out} {mid} = {{}}",
                    [f"{c} {s1} {p} {s2} {q}"],
                    [f"{c} {s1} {p} {s2} {q}", f"{c} {flip[s1]} {p} {flip[s2]} {q}", f"{c} {s1} {p} {flip[s2]} {q}"],
                    "第 3 步：去掉括号", clue + rule, f"{c} {same} {plain} = {c} {s1} {p} {s2} {q}，{rule}", step=3, **chain)


# ============== 第 3 关:解方程 ==============

_SPAN = 6  # 船在正中间,数轴往左、往右各画这么多格


def _equation(kind: str, key: str, level: int, left: str, center: int, dist: int, why: str = "") -> dict[str, Any]:
    low, high = center - dist, center + dist
    inside = f"x - {center}" if center > 0 else f"x + {-center}" if center else "x"
    # 常见的错:中心的正负看反了、把右边的数直接当答案、少走或多走一格
    wrong: list[int] = []
    for w in (-center - dist, -center + dist, dist, -dist, high + 1, low - 1, high - 1, low + 1):
        if w not in (low, high, *wrong) and abs(w - center) <= _SPAN:
            wrong.append(w)
    where = f"|{inside}| 就是 x 离 {center} 有多远。从 {center} 出发，往左、往右各走 {dist} 格"
    split = f"{inside} = {dist} 或 {inside} = -{dist}" if center else f"离 0 有 {dist} 格的数，左边一个，右边一个"
    return _item("abs3", kind, key, level, f"{left} = {dist}，x = {{}}", [str(low), str(high)],
                 [str(v) for v in sorted([low, high, *wrong[:2]])], "把方程的解都找出来，一个也别漏！",
                 why + where, why + split, center=center, dist=dist, axis=level < 3)


def _equations() -> Iterator[dict[str, Any]]:
    for d in (2, 3, 4, 5):
        yield _equation("EQZ", str(d), 1, "|x|", 0, d)
    for c, d in ((1, 3), (2, 3), (3, 2), (1, 4), (2, 5), (4, 3)):
        yield _equation("EQM", f"{c}-{d}", 2, f"|x - {c}|", c, d)
    for c, d in ((1, 2), (2, 3), (3, 4), (1, 5)):
        yield _equation("EQP", f"{c}-{d}", 2, f"|x + {c}|", -c, d)
    for c, d in ((2, 4), (3, 2), (1, 4), (4, 3)):
        yield _equation("EQP", f"{c}-{d}", 3, f"|x + {c}|", -c, d)
    for p, q, d in ((2, 0, 3), (1, 4, 2), (2, 3, 4), (5, 1, 3), (0, 2, 5)):  # 里面还有一层绝对值,先算里层
        c = abs(p - q)
        yield _equation("EQN", f"{p}-{q}-{d}", 3, f"|x - |{p} - {q}||", c, d, f"先算里层 |{p} - {q}| = {c}。")


# ============== 第 4 关:有几个解 ==============

_COUNTS = ["没有解", "1 个解", "2 个解"]
_RULE = "绝对值是距离：等于正数有 2 个解，等于 0 有 1 个，不会等于负数"


def _solutions(m: int) -> int:
    return 2 if m > 0 else 1 if m == 0 else 0


def _why(left: str, m: str, n: int) -> str:
    return (f"{left} = {m}，距离不会是负数，没有解" if n == 0 else
            f"{left} = 0，只有里面等于 0 这一个解" if n == 1 else
            f"{left} = {m}，左边一个，右边一个，2 个解")


def _numbers() -> Iterator[dict[str, Any]]:
    ask = "这个方程有几个解？"
    for left, m in (("|x - 3|", 5), ("|x - 3|", 0), ("|x - 3|", -2), ("|x + 1|", 4), ("|x + 4|", 0), ("|x|", -1)):
        n = _solutions(m)
        yield _item("abs4", "NUM", f"{left}={m}", 1, f"{left} = {m} 有几个解？{{}}", [_COUNTS[n]], _COUNTS, ask, _RULE,
                    _why(left, str(m), n))
    for left, add, right in (("|x|", 3, 1), ("|x - 2|", -4, 0), ("|x + 5|", 2, 2), ("|x - 1|", -3, -3), ("|x + 2|", 6, 4)):
        m, n = right - add, _solutions(right - add)  # 先移项,再看右边
        text = f"{left} {'+' if add > 0 else '-'} {abs(add)}"
        yield _item("abs4", "MOVE", f"{left}{add}={right}", 2, f"{text} = {right} 有几个解？{{}}", [_COUNTS[n]], _COUNTS, ask,
                    f"先移项，变成 {left} = 几。{_RULE}", _why(left, str(m), n))
    for left, cond, n in (("|x - 3|", "m > 0", 2), ("|x - 3|", "m = 0", 1), ("|x - 3|", "m < 0", 0), ("|3 - x|", "m < 0", 0), ("|3 - x|", "m > 0", 2)):
        yield _item("abs4", "LET", f"{left}{cond}", 2, f"{cond}，{left} = m 有几个解？{{}}", [_COUNTS[n]], _COUNTS, ask, _RULE,
                    ("m 是负数，距离不会是负数，没有解", "m = 0，只有 x = 3 这一个解", "m 是正数，左边一个，右边一个，2 个解")[n])
    # 两层:先去掉外层,变成两个小方程,再各数各的
    for a, c, b in ((5, 3, 5), (2, 1, 2), (5, 2, 3), (4, 1, 1), (2, 3, 6), (1, 4, 3)):
        low, high = a - b, a + b
        x, y = _solutions(low), _solutions(high)
        inner = f"|x - {c}|"
        yield _item("abs4", "TWO", f"{a}-{c}-{b}", 3, f"|{a} - {inner}| = {b} 有几个解？{{}}", [f"{x + y} 个解"],
                    ["2 个解", "3 个解", "4 个解"], ask,
                    f"先去掉外层：{inner} = {low} 或 {inner} = {high}，再分别数", f"{inner} = {low} 有 {x} 个，{inner} = {high} 有 {y} 个，一共 {x + y} 个")
    for c, b in ((3, 5), (1, 4), (2, 7)):  # 倒过来:正好 3 个解,a 是几
        inner = f"|x - {c}|"
        yield _item("abs4", "THREE", f"{c}-{b}", 3, f"|a - {inner}| = {b} 正好有 3 个解，a = {{}}", [str(b)],
                    [str(b), "0", str(-b)], "3 个解 = 1 个 + 2 个",
                    f"{inner} = a - {b} 或 a + {b}。要有 3 个解，小的那个得等于 0",
                    f"a - {b} = 0 有 1 个解，a + {b} = {2 * b} 有 2 个解，所以 a = {b}")


ITEMS: list[dict[str, Any]] = [*_signs(), *_opens(), *_equations(), *_numbers()]
BY_ID = {i["id"]: i for i in ITEMS}


def is_correct(item_id: str, user_answer: str) -> bool:
    """解方程一次交一个解,是其中一个就算对;漏没漏由 need 管 (找够了才算做完)。"""
    return user_answer.strip() in BY_ID[item_id]["answers"]
