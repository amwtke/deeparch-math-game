"""蛋糕保卫战 (ta-fang) 的英语题:三步闯关的单句题 + 每题两个干扰词。

句子、答案、提示、解析都用 grammar.py 里的,这里只写干扰词 (怪物背的错词)。
判分走 POST /api/grammar/answer (mode='tafang'),答错会进三步闯关的错题本。
grammar.py 加了新的单句题,在 _WRONG 里补上两个干扰词就会出现在塔防里
(tests/test_ta_fang_api.py 会检查有没有漏)。

选干扰词时注意:放进句子里必须是错的。例如 "He is a ___ runner" 不能放 quicker。
"""
from __future__ import annotations

import re
from typing import Any

from . import grammar

_WRONG: dict[str, list[tuple[str, str]]] = {
    "1A": [("I", "mine"), ("your", "you"), ("She", "Hers"), ("He", "Him"), ("we", "ours"),
           ("their", "they")],
    "1B": [("drive", "driving"), ("teach", "teaches"), ("visit", "visitor"), ("sing", "singer"),
           ("play", "player")],
    "1C": [("slow", "slowing"), ("careful", "care"), ("happy", "happiness"),
           ("quickly", "quickest"), ("quick", "quickness"), ("good", "nice"),
           ("happily", "happiness")],
    "1D": [("interested", "interest"), ("interesting", "interest"), ("excited", "excite"),
           ("exciting", "excite"), ("relaxed", "relax"), ("bored", "bore"), ("boring", "bore")],
    "1E": [("are", "am"), ("are", "am"), ("likes", "liking"), ("are", "am"), ("are", "am")],
    "1F": [("join", "joining"), ("play", "playing"), ("play", "to play"), ("draw", "to draw"),
           ("learn", "learns"), ("to swim", "swimming")],
    "1G": [("He", "Its"), ("he", "its"), ("a", "at"), ("in", "at"), ("at", "of")],
    "2A": [("They", "Theirs"), ("run", "runner"), ("beautiful", "beauty"),
           ("interested", "interest"), ("interesting", "interest"), ("is", "am"),
           ("visit", "visiting"), ("write", "writing"), ("health", "healthily"),
           ("help", "to help")],
    "2B": [("My", "Me"), ("work", "working"), ("work", "working"), ("he", "its"), ("sun", "suns"),
           ("to go", "going"), ("care", "carefully"), ("careful", "care"), ("lover", "loving"),
           ("grow", "growing")],
    "U5A": [("in", "on"), ("at", "in"), ("at", "in"), ("for", "at"), ("at", "of"),
            ("but", "because"), ("so", "but")],
    "U5B": [("climb", "climbs"), ("interesting", "interest"), ("interested", "interest"),
            ("sound", "sounding"), ("change", "changing"), ("join", "joining"),
            ("live", "lives")],
    "U7A": [("surprised", "surprising"), ("surprising", "surprise"), ("surprised", "surprise"),
            ("surprised", "surprises"), ("surprised", "surprising"), ("surprise", "surprises"),
            ("celebration", "celebrates"), ("celebrate", "celebrates"),
            ("celebrate", "celebrates"), ("celebrate", "celebrating")],
    "U7B": [("one", "ones"), ("twelve", "twelveth"), ("twelfth", "tweleve"), ("five", "fiveth"),
            ("nine", "nineth"), ("two", "twoth"), ("three", "threeth"), ("eighty", "eightyth"),
            ("in", "at"), ("on", "at")],
    "U7C": [("buy", "buying"), ("have", "to have"), ("bring", "brings"), ("to have", "having"),
            ("at", "in"), ("at", "of"), ("on", "at"), ("on", "at"), ("leaves", "leaving"),
            ("is", "am")],
    "U7D": [("sale", "prize"), ("sell", "sells"), ("sale", "sell"), ("only", "one"),
            ("gift", "wish"), ("celebrate", "hop"), ("celebrete", "celebrat"),
            ("country", "lesson"), ("price", "part"), ("woman", "womans")],
    "U7E": [("Where", "Who"), ("How many", "How old"), ("How much", "How many"),
            ("When", "Who"), ("How much", "How old"), ("When", "Who"), ("Where", "When")],
}

# 孩子在练习卷上错过的考点 (surprise、celebrate、序数词、日期前的 on、易混词)。
# 塔防的 Unit 7 玩法里,这些题一轮出两次,其余的出一次。
_FOCUS: dict[str, set[int]] = {
    "U7A": set(range(10)),
    "U7B": set(range(9)),
    "U7C": {4},
    "U7D": {3, 4, 5, 6, 7},
}


def _build() -> list[dict[str, Any]]:
    out = []
    for stage_id, pairs in _WRONG.items():
        for item, wrong in zip(grammar.STAGE_MAP[stage_id]["items"], pairs, strict=True):
            out.append({
                "id": item["id"],
                "sentence": item["sentence"],
                "choices": sorted([item["answer"], *wrong]),  # 排序,免得答案总在第一个
                "clue": item["clue"],
                "why": item["why"],
                "focus": int(item["id"].rsplit("-", 1)[1]) in _FOCUS.get(stage_id, ()),
            })
    return out


ITEMS = _build()


def spoken_sentences() -> dict[str, str]:
    """每道题填好答案的整句 (去掉括号里的提示词)。录音按这个读,见 tools/make_ta_fang_voice.py。"""
    return {
        i["id"]: re.sub(r" *\([^)]*\)", "", i["sentence"]).replace("{}", grammar.ITEMS[i["id"]]["answer"])
        for i in ITEMS
    }
