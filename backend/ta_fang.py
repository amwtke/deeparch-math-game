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
            })
    return out


ITEMS = _build()


def spoken_sentences() -> dict[str, str]:
    """每道题填好答案的整句 (去掉括号里的提示词)。录音按这个读,见 tools/make_ta_fang_voice.py。"""
    return {
        i["id"]: re.sub(r" *\([^)]*\)", "", i["sentence"]).replace("{}", grammar.ITEMS[i["id"]]["answer"])
        for i in ITEMS
    }
