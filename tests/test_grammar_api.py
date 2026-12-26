"""英语三步闯关 (san-bu) 的题库完整性 + API 测试。

运行: uv run pytest tests/test_grammar_api.py -v
"""
from __future__ import annotations

import re

import pytest

from backend import grammar


def _answer(client, item_id, user_answer, mode="drill", **kw):
    body = {"item_id": item_id, "user_answer": user_answer, "mode": mode,
            "pred_misses": 0, "cat_misses": 0, "elapsed_ms": 3000}
    body.update(kw)
    r = client.post("/api/grammar/answer", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _passage_answers(stage_id, wrong=0):
    """前 wrong 个空故意填错,其余填对。"""
    items = grammar.STAGE_MAP[stage_id]["items"]
    return [("xxx" if i < wrong else it["answer"]) for i, it in enumerate(items)]


# ============== 题库完整性 ==============

def _words(sentence):
    return {re.sub(r'[.,!?;:"“”]', "", w).lower() for w in sentence.split(" ")}


@pytest.mark.parametrize("item", list(grammar.ITEMS.values()), ids=lambda it: it["id"])
def test_item_is_well_formed(item):
    """每个空:句子里正好一个 {},词性/考点合法,已有谓语都能在句子里点到。"""
    assert item["sentence"].count("{}") == 1
    assert item["category"] in grammar.CATEGORY_KEYS
    assert item["tag"] in grammar.TAGS and item["tag"] in grammar.RULES
    assert item["answer"].strip() == item["answer"] and item["answer"]
    for p in item["predicates"]:
        assert p == p.lower()
        assert p in _words(item["sentence"]), f"{p!r} 不在句子里,第一步没法点"
    # 空格本身是谓语的题,词性必须是 v
    assert (item["category"] == "v") == (not item["predicates"])


def test_passage_blanks_match_items():
    """短文里的 {1}..{n} 正好按顺序对应这一关的 n 个空。"""
    for st in grammar.STAGES:
        if st["kind"] != "passage":
            assert not st["paragraphs"]
            continue
        nums = [int(n) for p in st["paragraphs"] for n in re.findall(r"\{(\d+)\}", p)]
        assert nums == list(range(1, len(st["items"]) + 1)), st["id"]


def test_stage_sizes_and_pass_rule():
    sizes = {st["id"]: len(st["items"]) for st in grammar.STAGES}
    assert sizes == {"1A": 6, "1B": 5, "1C": 7, "1D": 7, "1E": 5, "1F": 6, "1G": 5,
                     "2A": 10, "2B": 10, "3": 10, "4A": 10, "4B": 10,
                     "U5A": 7, "U5B": 7, "U5C": 10,
                     "U7A": 10, "U7B": 10, "U7C": 10, "U7D": 10, "U7E": 7}
    assert grammar.max_wrong(5) == 1 and grammar.max_wrong(7) == 1
    assert grammar.max_wrong(10) == 2


def test_normalize_ignores_case_spaces_and_curly_quotes():
    assert grammar.is_correct("1F-0", "  To   JOIN ")
    assert grammar.is_correct("1A-2", "her")          # 句首大写不算错
    assert not grammar.is_correct("1A-0", "mine")


def test_bank_endpoint(client):
    r = client.get("/api/grammar/bank")
    assert r.status_code == 200
    data = r.json()
    assert [c["key"] for c in data["categories"]] == ["n", "adj", "adv", "v", "nf", "pron", "w", "conj",
                                                    "num", "wh"]
    assert len(data["stages"]) == 20
    assert [g["name"] for g in data["groups"]][:2] == ["第七单元", "试卷专练"]  # 显示在关卡页最上面
    assert [s["id"] for s in data["stages"] if s["open"]] == [
        "U5A", "U5B", "U5C", "U7A", "U7B", "U7C", "U7D", "U7E"]
    assert data["stages"][14]["kind"] == "passage" and data["stages"][14]["time_limit"] == 0
    assert data["tags"]["8"] == "连词"
    assert data["stages"][0]["kind"] == "drill" and data["stages"][0]["hints"] is True
    assert data["stages"][7]["hints"] is False                 # 第二关没有规则提示
    assert data["stages"][11]["kind"] == "passage"
    assert data["stages"][11]["time_limit"] == 480
    assert data["tags"]["1"] == "物主代词"


# ============== 进度 / 解锁 ==============

def test_initial_progress(client):
    p = client.get("/api/grammar/progress").json()
    assert p["book"] == [] and p["passed_count"] == 0 and p["unlock_all"] is False
    assert p["stages"]["1A"]["unlocked"] is True
    assert p["stages"]["1B"]["unlocked"] is False
    assert p["stages"]["1A"] == {"attempted": False, "best": 0, "total": 6,
                                 "passed": False, "unlocked": True}


def test_stage_pass_unlocks_next(client):
    r = client.post("/api/grammar/stage", json={"stage_id": "1A", "correct_count": 5})
    assert r.json() == {"passed": True, "max_wrong": 1, "best": 5, "total": 6,
                        "next_stage_id": "1B"}
    p = client.get("/api/grammar/progress").json()
    assert p["stages"]["1A"]["passed"] is True
    assert p["stages"]["1B"]["unlocked"] is True
    assert p["stages"]["1C"]["unlocked"] is False
    assert p["passed_count"] == 1


def test_stage_fail_keeps_best_and_pass(client):
    r = client.post("/api/grammar/stage", json={"stage_id": "1A", "correct_count": 4})
    assert r.json()["passed"] is False and r.json()["next_stage_id"] is None
    client.post("/api/grammar/stage", json={"stage_id": "1A", "correct_count": 6})
    # 之后再考差,最好成绩和过关都不会丢
    r = client.post("/api/grammar/stage", json={"stage_id": "1A", "correct_count": 2})
    assert r.json()["best"] == 6
    assert client.get("/api/grammar/progress").json()["stages"]["1A"]["passed"] is True


def test_stage_rejects_bad_input(client):
    assert client.post("/api/grammar/stage",
                       json={"stage_id": "1A", "correct_count": 7}).status_code == 400
    assert client.post("/api/grammar/stage",
                       json={"stage_id": "nope", "correct_count": 1}).status_code == 404
    # 短文关走 /passage,不走 /stage
    assert client.post("/api/grammar/stage",
                       json={"stage_id": "3", "correct_count": 10}).status_code == 404


def test_unlock_all_toggle(client):
    p = client.post("/api/grammar/unlock-all", json={"enabled": True}).json()
    assert p["unlock_all"] is True
    assert all(s["unlocked"] for s in p["stages"].values())
    p = client.post("/api/grammar/unlock-all", json={"enabled": False}).json()
    assert p["stages"]["4B"]["unlocked"] is False


# ============== 试卷专练 (不参加解锁链) ==============

def test_paper_stages_are_always_open(client):
    p = client.get("/api/grammar/progress").json()
    assert all(p["stages"][sid]["unlocked"] for sid in ("U5A", "U5B", "U5C", "U7A", "U7E"))
    assert p["stages"]["1B"]["unlocked"] is False       # 闯关线照旧要按顺序


def test_paper_track_has_its_own_next_stage(client):
    r = client.post("/api/grammar/stage", json={"stage_id": "U5A", "correct_count": 7})
    assert r.json()["passed"] is True and r.json()["next_stage_id"] == "U5B"
    r = client.post("/api/grammar/stage", json={"stage_id": "U5B", "correct_count": 6})
    assert r.json()["next_stage_id"] == "U5C"
    data = client.post("/api/grammar/passage", json={
        "stage_id": "U5C", "answers": _passage_answers("U5C"), "elapsed_ms": 60_000}).json()
    assert data["passed"] is True and data["next_stage_id"] is None
    # 试卷专练过关不会顺带解锁闯关线
    p = client.get("/api/grammar/progress").json()
    assert p["passed_count"] == 3 and p["stages"]["1B"]["unlocked"] is False


def test_unit7_stages_lead_to_each_other(client):
    r = client.post("/api/grammar/stage", json={"stage_id": "U7A", "correct_count": 8})
    assert r.json()["passed"] is True and r.json()["next_stage_id"] == "U7B"
    r = client.post("/api/grammar/stage", json={"stage_id": "U7E", "correct_count": 7})
    assert r.json()["next_stage_id"] is None


def test_last_main_stage_does_not_lead_into_paper_track(client):
    data = client.post("/api/grammar/passage", json={
        "stage_id": "4B", "answers": _passage_answers("4B"), "elapsed_ms": 60_000}).json()
    assert data["passed"] is True and data["next_stage_id"] is None


def test_conjunction_items_are_judged(client):
    assert _answer(client, "U5A-5", "So")["correct"] is True
    data = _answer(client, "U5A-5", "and")
    assert data["correct"] is False and data["expected"] == "so"


# ============== 单句答题 ==============

def test_correct_answer_counts_today_without_coins(client):
    data = _answer(client, "1A-0", "my")
    assert data["correct"] is True and data["perfect"] is True
    assert data["expected"] == "my"
    assert "coins_earned" not in data
    assert data["today_done"] == 1
    state = client.get("/api/state").json()
    assert state["total_coins"] == 0  # 英语闯关不发金币
    assert state["today_done"] == 1 and state["total_correct"] == 1


def test_misses_make_it_not_perfect(client):
    data = _answer(client, "1A-0", "my", pred_misses=1)
    assert data["correct"] is True and data["perfect"] is False


def test_wrong_answer_goes_to_book(client):
    data = _answer(client, "1A-0", "mine")
    assert data["correct"] is False and data["expected"] == "my"
    assert data["book_count"] == 1
    assert client.get("/api/grammar/progress").json()["book"] == ["1A-0"]
    # 同一题再错一次,错题本不重复
    assert _answer(client, "1A-0", "me")["book_count"] == 1


def test_book_mode_removes_on_correct(client):
    _answer(client, "1A-0", "mine")
    _answer(client, "1B-0", "drive")
    # drill 模式做对不会划掉
    assert _answer(client, "1A-0", "my", mode="drill")["book_count"] == 2
    assert _answer(client, "1A-0", "my", mode="book")["book_count"] == 1
    assert client.get("/api/grammar/progress").json()["book"] == ["1B-0"]


def test_review_mode_leaves_book_alone(client):
    assert _answer(client, "1A-0", "mine", mode="review")["book_count"] == 0
    _answer(client, "1B-0", "drive")
    assert _answer(client, "1B-0", "driver", mode="review")["book_count"] == 1


def test_answer_logged_with_details(client):
    from backend import db
    _answer(client, "2B-0", " mine ", cat_misses=2, elapsed_ms=4321)
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM grammar_answers").fetchone()
    assert row["item_id"] == "2B-0" and row["stage_id"] == "2B"
    assert row["user_answer"] == "mine" and row["correct"] == 1
    assert row["perfect"] == 0 and row["cat_misses"] == 2 and row["elapsed_ms"] == 4321


def test_unknown_item_and_bad_mode(client):
    r = client.post("/api/grammar/answer", json={
        "item_id": "9Z-0", "user_answer": "x", "mode": "drill", "elapsed_ms": 0})
    assert r.status_code == 404
    r = client.post("/api/grammar/answer", json={
        "item_id": "1A-0", "user_answer": "x", "mode": "passage", "elapsed_ms": 0})
    assert r.status_code == 422


# ============== 短文 ==============

def test_passage_all_correct(client):
    r = client.post("/api/grammar/passage", json={
        "stage_id": "4A", "answers": _passage_answers("4A"), "elapsed_ms": 300_000})
    data = r.json()
    assert data["correct_count"] == 10 and data["passed"] is True
    assert data["over_time"] is False and data["time_limit"] == 480
    assert data["today_done"] == 10
    assert client.get("/api/state").json()["total_coins"] == 0
    assert data["next_stage_id"] == "4B"
    assert data["book_count"] == 0


def test_passage_grading_and_book(client):
    answers = _passage_answers("3", wrong=3)
    answers[3] = ""  # 第 4 空没填,也算错
    data = client.post("/api/grammar/passage", json={
        "stage_id": "3", "answers": answers, "elapsed_ms": 1000}).json()
    assert data["correct_count"] == 6 and data["passed"] is False
    assert data["next_stage_id"] is None
    assert [r["correct"] for r in data["results"]][:5] == [False, False, False, False, True]
    assert data["results"][0]["expected"] == "my"
    assert data["book_count"] == 4
    assert data["over_time"] is False  # 第三关不限时
    p = client.get("/api/grammar/progress").json()
    assert p["book"] == ["3-0", "3-1", "3-2", "3-3"]
    assert p["stages"]["3"]["best"] == 6 and p["stages"]["3"]["passed"] is False


def test_passage_over_time_still_passes(client):
    data = client.post("/api/grammar/passage", json={
        "stage_id": "4B", "answers": _passage_answers("4B", wrong=2),
        "elapsed_ms": 500_000}).json()
    assert data["over_time"] is True and data["passed"] is True


def test_passage_rejects_bad_input(client):
    assert client.post("/api/grammar/passage", json={
        "stage_id": "4A", "answers": ["x"], "elapsed_ms": 0}).status_code == 400
    assert client.post("/api/grammar/passage", json={
        "stage_id": "1A", "answers": ["x"] * 6, "elapsed_ms": 0}).status_code == 404


# ============== 迁移 / 重置 ==============

def test_migration_adds_unlock_column_to_old_db(monkeypatch, tmp_path):
    """老库的 player_state 没有 grammar_unlock_all,init_db 后要补上且不丢数据。"""
    import sqlite3
    from backend import db
    path = tmp_path / "old.db"
    conn = sqlite3.connect(path)
    conn.execute("""CREATE TABLE player_state (id INTEGER PRIMARY KEY,
        total_coins INTEGER DEFAULT 0, total_correct INTEGER DEFAULT 0,
        total_answered INTEGER DEFAULT 0, best_combo INTEGER DEFAULT 0,
        badges TEXT DEFAULT '{}')""")
    conn.execute("INSERT INTO player_state (id, total_coins) VALUES (1, 77)")
    conn.commit()
    conn.close()
    monkeypatch.setattr(db, "DB_PATH", path)
    db.init_db()
    db.init_db()  # 幂等
    assert db.get_player_state()["total_coins"] == 77
    assert db.get_grammar_unlock_all() is False


def test_reset_clears_grammar(client):
    _answer(client, "1A-0", "mine")
    client.post("/api/grammar/stage", json={"stage_id": "1A", "correct_count": 6})
    client.post("/api/grammar/unlock-all", json={"enabled": True})
    client.post("/api/reset")
    p = client.get("/api/grammar/progress").json()
    assert p["book"] == [] and p["passed_count"] == 0 and p["unlock_all"] is False
