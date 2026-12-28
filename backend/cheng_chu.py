"""蛋糕保卫战 (ta-fang) 的乘除法题 (二年级表内乘除法)。

题型来自孩子的二年级数学试卷,数字换过、铺开成一批,这样孩子不能背答案。
三个玩法 (SETS):
  mul   乘法:   口诀、填空、几个几相加、乘加乘减
  div   除法:   口诀、填空、"里面有几个"、连续减
  think 动脑筋: 应用题、比大小、选算式、换东西……试卷上乘除法混着考的题

每道题三个选项一个对的,错的那两个是孩子常犯的错 (口诀串行、把乘看成加、忘了进位、少算自己……)。
判分走 POST /api/ta-fang/cheng-chu。试卷上错过的题型写在 _FOCUS,一轮出两次。

减号用键盘上的 "-":像素字体里没有 "−",会显示得像下划线。
加新题型: 写一个 _xxx() 往外 yield _item(...),加进 _build()。
选算式的题里,乘法一律写成"每份数×份数" (老师批卷子看这个顺序),也别把两种顺序都放进选项。
"""
from __future__ import annotations

import random
from collections.abc import Iterator
from typing import Any

SETS = ("mul", "div", "think")

# 试卷上错过的题型
_FOCUS = {"HAS", "STAR", "STARD", "SHELL", "SWAP", "SELF", "LESS", "SPEND"}

_CN = "零一二三四五六七八九"
_FACTS = [(a, b) for a in range(2, 10) for b in range(2, 10)]


def _cn(n: int) -> str:
    """口诀里的得数: 10 念"一十",12 念"十二"。"""
    tens, ones = divmod(n, 10)
    if n == 10:
        return "一十"
    return ("" if tens < 2 else _CN[tens]) + ("十" if tens else "") + (_CN[ones] if ones else "")


def kou_jue(a: int, b: int, hide: str = "") -> str:
    """乘法口诀,小的数在前。hide='p' 藏得数,hide='a' / 'b' 藏掉第一 / 第二个参数。"""
    p, pair = a * b, sorted([(a, "a"), (b, "b")])
    head = "".join("几" if hide == k else _CN[n] for n, k in pair)
    if hide == "p":
        return head + "多少"
    return head + ("得" if p < 10 else "") + _cn(p)


def _level(a: int, b: int) -> int:
    """1: 两个数都不超过 5;2: 有一个不超过 5;3: 都是 6 以上。"""
    return 1 if max(a, b) <= 5 else 2 if min(a, b) <= 5 else 3


def _item(sets: str, kind: str, key: Any, line: str, answer: Any, wrong: list[Any], clue: str,
          why: str, level: int, pic: tuple[int, int, str] | None = None) -> dict[str, Any]:
    """wrong 可以多给几个,会挑出两个和答案不一样的 (排在前面的先用)。

    pic = (每份几个, 几份, 问什么) 给"帮帮我"画方块: total 问一共几个,count 问有几份。
    """
    item_id = f"{kind}-{key}"
    bad: list[str] = []
    for w in wrong:
        if str(w) != str(answer) and str(w) not in bad and not (isinstance(w, int) and w < 1):
            bad.append(str(w))
    if len(bad) < 2:
        raise ValueError(f"{item_id} 的错选项不够")
    return {
        "id": item_id, "kind": kind, "sets": sets.split(), "sentence": line, "answer": str(answer),
        "choices": sorted([str(answer), *bad[:2]]), "clue": clue, "why": why, "level": level,
        "focus": kind in _FOCUS,
        "pic": {"per": pic[0], "count": pic[1], "ask": pic[2]} if pic else None,
    }


def _near(key: str, n: int) -> list[int]:
    """答案旁边的数,顺序打乱,免得对的总是中间那个。"""
    out = [n - 1, n + 1, n + 2, n - 2]
    random.Random(key).shuffle(out)
    return out


def _slip(a: int, b: int) -> list[int]:
    """口诀串了一行:多算或少算一份。"""
    out = [(a - 1) * b, (a + 1) * b, a * (b - 1), a * (b + 1)]
    random.Random(f"{a}x{b}").shuffle(out)
    return out


# ============== 乘法 ==============

def _mul() -> Iterator[dict[str, Any]]:
    for a, b in _FACTS:
        p, lv, key = a * b, _level(a, b), f"{a}-{b}"
        say = kou_jue(a, b)
        yield _item("mul", "MUL", key, f"{a} × {b} = {{}}", p, _slip(a, b),
                    f"想口诀：{kou_jue(a, b, 'p')}？", f"口诀：{say}", lv, (b, a, "total"))
        line = f"{a} × {{}} = {p}" if (a + b) % 2 else f"{{}} × {a} = {p}"
        yield _item("mul", "MULX", key, line, b, _near(f"MULX{key}", b),
                    f"想口诀：{kou_jue(a, b, 'b')}", f"口诀：{say}", max(2, lv), (a, b, "count"))
        if p > 4:  # "2 个 2 相加"加和乘一样,提示会说错
            yield _item("mul", "SUM", key, f"{a} 个 {b} 相加，和是 {{}}", p, [a + b, *_slip(a, b)],
                        f"{a} 个 {b} 就是 {b} × {a}，不是 {a} + {b}", f"{b} × {a} = {p}，{say}", lv,
                        (b, a, "total"))
        if p < 12:
            continue
        rng = random.Random(f"MULP{key}")
        c = rng.randint(11, min(39, 99 - p))
        yield _item("mul", "MULP", key, f"{a} × {b} + {c} = {{}}", p + c,
                    [p + c - 10, p + c + 1, p + c - 1],
                    f"先算乘法：{kou_jue(a, b, 'p')}？再加 {c}", f"先算 {a} × {b} = {p}，再算 {p} + {c}",
                    max(2, lv))
        c = rng.randint(3, p - 2)
        yield _item("mul", "MULM", key, f"{a} × {b} - {c} = {{}}", p - c,
                    [p - c + 10, p - c + 1, p - c - 1, p - c + 2],
                    f"先算乘法：{kou_jue(a, b, 'p')}？再减 {c}", f"先算 {a} × {b} = {p}，再算 {p} - {c}",
                    max(2, lv))


# ============== 除法 ==============

def _div() -> Iterator[dict[str, Any]]:
    for d, q in _FACTS:  # 除数、商
        p, lv, key = d * q, _level(d, q), f"{d * q}-{d}"
        say, ask = kou_jue(d, q), kou_jue(d, q, "b")
        yield _item("div", "DIV", key, f"{p} ÷ {d} = {{}}", q, _near(f"DIV{key}", q),
                    f"想口诀：{ask}", f"口诀：{say}", lv, (d, q, "count"))
        yield _item("div", "DIVX", key, f"{p} ÷ {{}} = {d}", q, _near(f"DIVX{key}", q),
                    f"想口诀：{ask}", f"口诀：{say}", max(2, lv), (d, q, "count"))
        yield _item("div", "DIVY", key, f"{{}} ÷ {d} = {q}", p, _slip(d, q),
                    f"倒过来想：{q} × {d} 是多少？", f"{q} × {d} = {p}，{say}", max(2, lv), (d, q, "total"))
        yield _item("div think", "HAS", key, f"{p} 里面有 {{}} 个 {d}", q, _near(f"HAS{key}", q),
                    f"算 {p} ÷ {d}。口诀：{ask}", f"{p} ÷ {d} = {q}，{say}", lv, (d, q, "count"))
        yield _item("div", "TAKE", key, f"从 {p} 里连续减 {d}，减 {{}} 次得 0", q, _near(f"TAKE{key}", q),
                    f"就是问 {p} 里面有几个 {d}", f"{p} ÷ {d} = {q}，{say}", max(2, lv), (d, q, "count"))


# ============== 动脑筋 (试卷上的应用题) ==============

_GOODS = [("跳绳", "根", 9), ("沙包", "个", 4), ("毽子", "个", 5), ("尺子", "把", 3), ("本子", "本", 6),
          ("画笔", "盒", 8), ("气球", "个", 2), ("小汽车", "辆", 7)]


def _stories() -> Iterator[dict[str, Any]]:
    for name, unit, price in _GOODS:
        for n in (3, 4, 5, 6, 7, 8, 9):
            p, lv, key = price * n, _level(price, n), f"{price}-{n}"
            say = kou_jue(price, n)
            yield _item("think", "BUY", key, f"{name}每{unit} {price} 元，买 {n} {unit}要 {{}} 元", p,
                        [price + n, *_slip(price, n)], f"要算 {n} 个 {price} 元，用乘法",
                        f"{price} × {n} = {p}，{say}", min(2, lv), (price, n, "total"))
            yield _item("think", "SPEND", key, f"{name}每{unit} {price} 元，{p} 元能买 {{}} {unit}", n,
                        _near(f"SPEND{key}", n), f"看 {p} 里面有几个 {price}，用除法",
                        f"{p} ÷ {price} = {n}，{say}", min(2, lv), (price, n, "count"))
            if price != n:
                yield _item("think", "HOWM", key, f"{name}每{unit} {price} 元，买 {n} {unit}要几元？用 {{}} 算",
                            f"{price}×{n}", [f"{price}+{n}", f"{max(price, n)}-{min(price, n)}"],
                            f"一{unit} {price} 元，有 {n} 个 {price} 元", f"{n} 个 {price}，用乘法 {price}×{n}",
                            1)
    things = [("贴纸", "张"), ("气球", "个"), ("糖果", "颗"), ("小红花", "朵")]
    for i, (d, q) in enumerate((d, q) for d in range(3, 10) for q in (3, 4, 6, 7, 8, 9)):
        name, unit = things[i % 4]
        p, lv, say, key = d * q, min(2, _level(d, q)), kou_jue(d, q), f"{d * q}-{d}"
        yield _item("think", "SHARE", key, f"把 {p} {unit}{name}平均分给 {d} 人，每人 {{}} {unit}", q,
                    [p - d, *_near(f"SHARE{key}", q)], f"平均分，用除法：{p} ÷ {d}",
                    f"{p} ÷ {d} = {q}，{say}", lv, (d, q, "count"))
        yield _item("think", "TEAM", key, f"{p} 个小朋友打球，每 {d} 人一组，分成 {{}} 组", q,
                    [p - d, *_near(f"TEAM{key}", q)], f"看 {p} 里面有几个 {d}，用除法",
                    f"{p} ÷ {d} = {q}，{say}", lv, (d, q, "count"))
        yield _item("think", "HOWD", key, f"把 {p} {unit}{name}平均分给 {d} 人，每人几{unit}？用 {{}} 算",
                    f"{p}÷{d}", [f"{p}-{d}", f"{d}×{q}" if i % 2 else f"{p}+{d}"],
                    "“平均分”要用哪种算法？", f"平均分用除法，{p}÷{d} = {q}", 1)

    # 数星星:每份一样多
    for per in range(3, 7):
        for n in range(2, 6):
            p, key = per * n, f"{per}-{n}"
            stars = " ".join(["★" * per] * n)
            yield _item("mul think", "STAR", key, f"{stars} 一共 {{}} 个★", p,
                        [per + n, *_slip(per, n)], f"每份 {per} 个，数一数有几份", f"{per} × {n} = {p}，有 {n} 个 {per}", 1)
            yield _item("div think", "STARD", key, f"{stars} 算有几份，用 {{}}", f"{p}÷{per}",
                        [f"{p + per}÷{per}", f"{p}-{per}"], "先数一共几个，再数每份几个",
                        f"{p} 个★，每份 {per} 个，{p}÷{per} = {n} 份", 1)

    # 少算了自己
    for i, (n, price) in enumerate((n, m) for n in range(3, 9) for m in (3, 4, 5, 6, 8)):
        who = ["红红", "小军", "丽丽", "乐乐"][i % 4]
        yield _item("think", "SELF", f"{n}-{price}", f"{who}和 {n} 个同学，每人花 {price} 元，一共花 {{}} 元",
                    (n + 1) * price, [n * price, (n + 2) * price], f"别忘了{who}自己！一共是 {n} + 1 个人",
                    f"{n} + 1 = {n + 1} 人，{price} × {n + 1} = {(n + 1) * price}", 2, (price, n + 1, "total"))

    # 先除,再看是贵还是便宜
    for i, (n, one, gap) in enumerate((n, m, g) for n in (4, 5, 6, 7, 8) for m, g in ((7, 2), (8, 5), (9, 3), (6, 4))):
        for word, ans, other, sign in (("便宜", one - gap, one + gap, "-"), ("贵", one + gap, one - gap, "+")):
            if (i % 3 == 0) != (word == "贵"):
                continue
            yield _item("think", "LESS", f"{n}-{one}-{gap}",
                        f"{n} 个花饼 {n * one} 元。1 个面包比 1 个花饼{word} {gap} 元，面包 {{}} 元", ans,
                        [other, one], f"先算 1 个花饼：{n * one} ÷ {n}。{word}就是{'少' if sign == '-' else '多'} {gap} 元",
                        f"{n * one} ÷ {n} = {one}，{one} {sign} {gap} = {ans}", 2)

    for a, b, c in ((3, 6, 7), (2, 5, 8), (4, 7, 6), (3, 5, 9), (2, 6, 4), (5, 8, 5), (6, 9, 7), (4, 9, 3)):
        yield _item("think", "GAP", f"{a}-{b}-{c}", f"{a} 个 {c} 比 {b} 个 {c} 少 {{}}", (b - a) * c,
                    [b - a, (b - a + 1) * c, a * c], f"少了 {b} - {a} 个 {c}",
                    f"少 {b - a} 个 {c}，{c} × {b - a} = {(b - a) * c}", 2)

    for n in range(4, 11):
        for m in (2, 5, 6):
            yield _item("think", "TREE", f"{n}-{m}", f"{n} 棵树排成一排，每两棵隔 {m} 米。从头到尾长 {{}} 米",
                        (n - 1) * m, [n * m, (n - 2) * m], f"数空，不数树：{n} 棵树中间有几个空？",
                        f"{n} 棵树有 {n - 1} 个空，{m} × {n - 1} = {(n - 1) * m}", 3)

    for price, n in ((9, 6), (9, 4), (8, 4), (7, 5), (8, 7), (6, 7), (9, 3), (7, 9), (4, 6), (6, 9)):
        p = price * n
        k = -(-p // 10)
        yield _item("think", "PAY", f"{price}-{n}", f"冰箱贴 {price} 元一个，买 {n} 个。只有 10 元的钱，至少付 {{}} 张", k,
                    [k - 1, k + 1], f"先算 {price} × {n}。钱要付够，不能少", f"{price} × {n} = {p}，{k} 张 10 元才够", 3)

    for money, prices in ((12, (4, 2, 3)), (12, (6, 3, 4)), (18, (3, 9, 6)), (24, (8, 4, 6)), (24, (3, 8, 6)),
                          (18, (9, 2, 6)), (36, (9, 6, 4)), (30, (5, 6, 10))):
        low = min(prices)
        yield _item("think", "MOST", f"{money}-{low}-{max(prices)}", f"用 {money} 元买一种尺子，买 {{}} 元一把的，买到最多",
                    low, [p for p in prices if p != low], "越便宜，买到的越多", f"{money} ÷ {low} = {money // low} 把，最多", 2)


def _puzzles() -> Iterator[dict[str, Any]]:
    # 比大小:两边先各算各的
    sides = [("42÷6", "24÷6"), ("2×4", "54÷6"), ("6×8", "7×9"), ("11+9", "5×4"), ("3×6", "2×9"), ("4×4", "2×8"),
             ("56÷8", "49÷7"), ("36÷4", "36÷6"), ("5×7", "6×6"), ("72÷9", "2×4"), ("3×8", "5×5"), ("63÷7", "2×5"),
             ("8×3", "4×6"), ("45÷5", "32÷4"), ("7×7", "6×8"), ("30÷6", "35÷5"), ("9×4", "6×6"), ("4+4", "4×4"),
             ("81÷9", "27÷3"), ("8×8", "9×7"), ("48÷6", "3×3")]
    for i, (x, y) in enumerate(sides):
        m, n = _calc(x), _calc(y)
        yield _item("think", "CMP", i, f"{x} {{}} {y}", ">" if m > n else "<" if m < n else "=", [">", "<", "="],
                    "两边先各算一算，再比", f"{x} = {m}，{y} = {n}", 2)

    for a, b, c in ((2, 5, 7), (3, 6, 9), (4, 4, 8), (1, 5, 6), (2, 6, 8), (3, 4, 7), (4, 5, 9), (2, 3, 5)):
        for q in (4, 7, 8):  # 2 + 5 = 49 ÷ ?
            p = c * q
            yield _item("think", "BOTH", f"{a}-{b}-{q}", f"{a} + {b} = {p} ÷ {{}}", q, _near(f"BOTH{a}{b}{q}", q),
                        f"先算 {a} + {b} = {c}，再想 {p} ÷ 几 = {c}", f"{p} ÷ {q} = {c}", 3)
    for a, b in ((6, 9), (7, 6), (8, 4), (5, 9), (9, 8), (4, 7), (7, 8), (3, 9)):  # ? × 9 = 26 + 28
        p = a * b
        x = p // 2 - 1
        yield _item("think", "BOTHX", f"{a}-{b}", f"{{}} × {b} = {x} + {p - x}", a, _near(f"BOTHX{a}{b}", a),
                    f"先算 {x} + {p - x} = {p}，再想口诀：{kou_jue(b, a, 'b')}", f"{a} × {b} = {p}，{kou_jue(a, b)}", 3)

    # 一句口诀能算哪些算式
    for (a, b), (c, d) in (((6, 6), (4, 9)), ((3, 4), (2, 6)), ((4, 4), (2, 8)), ((3, 6), (2, 9)), ((4, 6), (3, 8))):
        for x, y, u, v in ((a, b, c, d), (c, d, a, b)):
            p = x * y
            yield _item("think", "CANT", f"{x}-{y}", f"“{kou_jue(x, y)}”不能算 {{}}", f"{p}÷{v}", [f"{x}×{y}", f"{p}÷{y}"],
                        f"口诀里只有 {x}、{y}、{p}" if x != y else f"口诀里只有 {x} 和 {p}",
                        f"{p}÷{v} 要用“{kou_jue(u, v)}”", 2)

    # 换东西
    for big, small, n in ((9, 3, 2), (8, 2, 2), (8, 4, 3), (6, 2, 3), (6, 3, 4), (9, 3, 3), (4, 2, 4), (10, 5, 4)):
        total = big * n
        yield _item("think", "SWAP", f"{big}-{small}-{n}",
                    f"1 个文具盒换 {big} 支笔，1 个本子换 {small} 支笔。{n} 个文具盒换 {{}} 个本子", total // small,
                    [total, big // small, total // small + 1], f"先算 {n} 个文具盒换几支笔：{big} × {n}",
                    f"{big} × {n} = {total} 支笔，{total} ÷ {small} = {total // small}", 3)

    # 贝壳和海星
    for k, m, v in ((7, 2, 8), (3, 2, 6), (4, 2, 7), (5, 2, 4), (6, 2, 9), (2, 2, 8), (3, 1, 9), (5, 1, 6), (6, 1, 5), (7, 1, 3)):
        total, line = (k + m) * v, "🐚" + " + ⭐" * m
        head = f"{line} = {(k + m) * v}，🐚 = {k} 个⭐，"
        clue = f"把🐚换成 {k} 个⭐，一共有 {k} + {m} 个⭐"
        yield _item("think", "SHELL", f"{k}-{m}-{v}", f"{head}⭐ = {{}}", v, _near(f"SHELL{k}{m}{v}", v), clue,
                    f"{k + m} 个⭐是 {total}，{total} ÷ {k + m} = {v}", 3)

    # 被除数的两个数字看反了
    for d in range(2, 10):
        for q in range(2, 10):
            seen = d * q
            real = int(str(seen)[::-1])
            if seen < 10 or seen % 10 == 0 or real == seen or real % d or not 2 <= real // d <= 9:
                continue
            yield _item("think", "FLIP", f"{d}-{q}", f"除数是 {d}，把被除数的两个数字看反了，商是 {q}。对的商是 {{}}", real // d,
                        [q, *_near(f"FLIP{d}{q}", real // d)], f"看反的数是 {d} × {q} = {seen}，再反过来",
                        f"{seen} 反过来是 {real}，{real} ÷ {d} = {real // d}", 3)


def _calc(text: str) -> int:
    """算 "42÷6" 这样只有一步的算式。"""
    for sign, f in (("×", lambda x, y: x * y), ("÷", lambda x, y: x // y), ("+", lambda x, y: x + y)):
        if sign in text:
            return f(*map(int, text.split(sign)))
    raise ValueError(text)


ITEMS: list[dict[str, Any]] = [*_mul(), *_div(), *_stories(), *_puzzles()]
BY_ID = {i["id"]: i for i in ITEMS}


def is_correct(item_id: str, user_answer: str) -> bool:
    return user_answer.strip() == BY_ID[item_id]["answer"]
