"""讲解卡片 (backend/glossary.py) 的完整性测试。

运行: uv run pytest tests/test_glossary.py -v
"""
from __future__ import annotations

import re

import pytest

from backend import glossary, grammar, reading

_ALL = [("grammar", k, e) for k, e in glossary.GRAMMAR.items()] + \
       [("reading", k, e) for k, e in glossary.READING.items()]


@pytest.mark.parametrize("entry", [e for _, _, e in _ALL], ids=[f"{g}:{k}" for g, k, _ in _ALL])
def test_entry_is_complete(entry):
    """每张卡片:有标题、有一句话定义、至少一节;每节有要点或例句;[[ ]] 成对。"""
    assert entry["title"] and entry["lead"]
    assert entry["sections"]
    for s in entry["sections"]:
        assert s["h"]
        assert s["points"] or s["examples"], s["h"]
        for e in s["examples"]:
            assert e["en"]
            assert e["en"].count("[[") == e["en"].count("]]"), e["en"]
            assert not re.search(r"\[\[\s*\]\]", e["en"])


def test_every_grammar_term_has_a_card():
    """页面上能点的词都要有卡片:谓语、词性总览 + 每个词性、形式总览 + 每个考点。"""
    keys = set(glossary.GRAMMAR)
    assert {"pred", "cat", "form"} <= keys
    assert {f"cat:{k}" for k in grammar.CATEGORY_KEYS} <= keys
    assert {f"tag:{t}" for t in grammar.TAGS} <= keys
    # 卡片标题和按钮/标签上的名字对得上
    for key, name, _short, _desc in grammar.CATEGORIES:
        assert glossary.GRAMMAR[f"cat:{key}"]["title"] == name
    for tag, name in grammar.TAGS.items():
        assert glossary.GRAMMAR[f"tag:{tag}"]["title"] == name


def test_every_reading_term_has_a_card():
    keys = set(glossary.READING)
    assert {"clue:read", "clue:gap"} <= keys
    assert {f"skill:{k}" for k in reading.SKILLS} <= keys
    for key, name in reading.SKILLS.items():
        assert glossary.READING[f"skill:{key}"]["title"] == name


def test_predicate_card_has_examples_for_each_kind():
    """"谓语"这张卡片要讲全:长什么样、怎么找、哪些不是、两个谓语、有什么用。"""
    pred = glossary.GRAMMAR["pred"]
    assert len(pred["sections"]) >= 5
    assert all(s["examples"] for s in pred["sections"])


def _norm(text: str) -> str:
    """只留字母,去掉 (提示词) 和 [[ ]] 标记,好拿例句和题目比。"""
    text = re.sub(r"\(.*?\)", " ", text.replace("[[", "").replace("]]", "").replace("___", " "))
    return re.sub(r"[^a-z']+", " ", text.lower()).strip()


def _examples(cards):
    return [e["en"] for c in cards.values() for s in c["sections"] for e in s["examples"]]


def test_grammar_examples_do_not_give_away_bank_answers():
    """例句不能和题库里的题一样:做题时随时能打开讲解,撞了题就等于把答案亮出来。"""
    bank = {_norm(it["sentence"].replace("{}", it["answer"])): it["id"]
            for st in grammar.STAGES for it in st["items"]}
    for en in _examples(glossary.GRAMMAR):
        mine = _norm(en)
        for sentence, item_id in bank.items():
            assert mine != sentence, f"{en!r} 和题目 {item_id} 一样"
            if len(mine) > 15:
                assert mine not in sentence and sentence not in mine, f"{en!r} 和题目 {item_id} 撞了"


def test_reading_examples_are_not_from_the_passages():
    texts: list[str] = []

    def walk(node):
        if isinstance(node, str):
            texts.append(node)
        elif isinstance(node, dict):
            for key, value in node.items():
                if key != "glossary":
                    walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(reading.bank())
    blob = _norm(" ".join(texts))
    for en in _examples(glossary.READING):
        for sentence in re.split(r"(?<=[.?!])\s+", en):
            mine = _norm(sentence)
            if len(mine) > 12:
                assert mine not in blob, f"{sentence!r} 是短文里的原句"


def test_glossary_is_served_with_the_banks(client):
    g = client.get("/api/grammar/bank").json()["glossary"]
    assert g["pred"]["title"] == "谓语"
    assert g["cat:conj"]["sections"][0]["examples"][0]["en"].count("[[") == 1
    r = client.get("/api/reading/bank").json()["glossary"]
    assert r["clue:gap"]["title"].startswith("线索")
    assert [s["h"] for s in r["clue:gap"]["sections"]][1:] == ["名词关联", "代词关联", "逻辑关联"]
