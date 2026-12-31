"""英语阅读闯关 (yue-du) 的题库完整性 + API 测试。

运行: uv run pytest tests/test_reading_api.py -v
"""
from __future__ import annotations

import pytest

from backend import reading


def _answer(client, question_id, choice, mode="stage", **kw):
    body = {"question_id": question_id, "choice": choice, "mode": mode,
            "clue_misses": 0, "elapsed_ms": 3000}
    body.update(kw)
    r = client.post("/api/reading/answer", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _sentences(stage):
    return [s for para in stage["paragraphs"] for s in para]


# ============== 题库完整性 ==============

@pytest.mark.parametrize("q", list(reading.QUESTIONS.values()), ids=lambda q: q["id"])
def test_question_is_well_formed(q):
    stage = reading.STAGE_MAP[q["stage_id"]]
    assert q["skill"] in reading.SKILLS
    assert q["hint"] and q["why"]
    if stage["kind"] == "read":
        # 四选一;证据句都在短文里,第一步才点得到
        assert q["stem"] and len(q["options"]) == 4 and q["answer"] in "ABCD"
        assert q["evidence"], "阅读题至少要有一句证据"
        assert all(0 <= i < len(_sentences(stage)) for i in q["evidence"])
        assert not q["links"]
    else:
        # 七选一;关联词都在空格所在的段落里,第一步才点得到
        assert not q["stem"] and not q["options"] and not q["evidence"]
        assert q["answer"] in reading.LETTERS[:len(stage["options"])]
        n = stage["questions"].index(q) + 1
        para = next(p for p in stage["paragraphs"] if f"{{{n}}}" in p)
        clickable = set().union(*(reading.words(s) for s in para if reading.blank_no(s) is None))
        assert q["links"]
        for w in q["links"]:
            assert w == w.lower()
            assert w in clickable, f"{w!r} 不在第 {n} 空的段落里,第一步没法点"


def test_gap_stages_are_seven_choose_five():
    gaps = [st for st in reading.STAGES if st["kind"] == "gap"]
    assert gaps
    for st in gaps:
        assert len(st["options"]) == 7 and len(st["questions"]) == 5
        answers = [q["answer"] for q in st["questions"]]
        assert len(set(answers)) == 5, "每个选项最多用一次"
        blanks = [reading.blank_no(s) for s in _sentences(st)]
        assert [b for b in blanks if b] == [1, 2, 3, 4, 5], st["id"]


def test_read_stages_have_no_blanks():
    for st in reading.STAGES:
        if st["kind"] == "read":
            assert not st["options"]
            assert all(reading.blank_no(s) is None for s in _sentences(st))


def test_stage_list_and_pass_rule():
    assert [(st["id"], st["kind"], len(st["questions"])) for st in reading.STAGES] == [
        ("R5A", "read", 5), ("R5B", "read", 5), ("G5A", "gap", 5), ("G5B", "gap", 5)]
    assert {st["group"] for st in reading.STAGES} == {g[0] for g in reading.GROUPS}
    assert reading.max_wrong(5) == 1 and reading.max_wrong(10) == 2


def test_words_strip_punctuation_and_glosses():
    assert reading.words("Oh, don't just sit at home!") == {
        "oh", "don't", "just", "sit", "at", "home"}
    assert reading.words("insects （昆虫）.") == {"insects", "昆虫"}
    assert reading.is_correct("R5A-0", " c ") and not reading.is_correct("R5A-0", "A")


def test_bank_endpoint(client):
    r = client.get("/api/reading/bank")
    assert r.status_code == 200
    data = r.json()
    assert [g["name"] for g in data["groups"]] == ["阅读理解", "七选五"]
    assert data["skills"]["main"] == "主旨大意" and data["skills"]["pron"] == "代词关联"
    assert len(data["stages"]) == 4
    assert data["stages"][0]["questions"][2]["evidence"] == [3, 5, 8, 14]
    assert data["stages"][2]["paragraphs"][0][-1] == "{1}"
    assert data["stages"][2]["questions"][1]["links"] == ["month", "this"]


# ============== 进度 ==============

def test_initial_progress_has_no_locks(client):
    p = client.get("/api/reading/progress").json()
    assert p["passed_count"] == 0
    assert set(p["stages"]) == {"R5A", "R5B", "G5A", "G5B"}
    assert p["stages"]["G5B"] == {"attempted": False, "best": 0, "total": 5, "passed": False}


def test_stage_pass_and_next(client):
    r = client.post("/api/reading/stage", json={"stage_id": "R5A", "correct_count": 4})
    assert r.json() == {"passed": True, "max_wrong": 1, "best": 4, "total": 5,
                        "next_stage_id": "R5B"}
    r = client.post("/api/reading/stage", json={"stage_id": "G5B", "correct_count": 5})
    assert r.json()["passed"] is True and r.json()["next_stage_id"] is None
    p = client.get("/api/reading/progress").json()
    assert p["passed_count"] == 2 and p["stages"]["R5A"]["passed"] is True


def test_stage_fail_keeps_best_and_pass(client):
    r = client.post("/api/reading/stage", json={"stage_id": "G5A", "correct_count": 3})
    assert r.json()["passed"] is False and r.json()["next_stage_id"] is None
    client.post("/api/reading/stage", json={"stage_id": "G5A", "correct_count": 5})
    r = client.post("/api/reading/stage", json={"stage_id": "G5A", "correct_count": 1})
    assert r.json()["best"] == 5
    assert client.get("/api/reading/progress").json()["stages"]["G5A"]["passed"] is True


def test_stage_rejects_bad_input(client):
    assert client.post("/api/reading/stage",
                       json={"stage_id": "R5A", "correct_count": 6}).status_code == 400
    assert client.post("/api/reading/stage",
                       json={"stage_id": "nope", "correct_count": 1}).status_code == 404


def test_reading_progress_is_separate_from_grammar(client):
    client.post("/api/reading/stage", json={"stage_id": "R5A", "correct_count": 5})
    assert client.get("/api/grammar/progress").json()["passed_count"] == 0


# ============== 答题 ==============

def test_correct_answer_counts_today_without_coins(client):
    data = _answer(client, "R5A-0", "C")
    assert data == {"correct": True, "expected": "C", "perfect": True,
                    "today_done": 1, "daily_target_reached": False,
                    "coins_lost": 0, "gems_lost": 0, "loss_doubled": False}
    state = client.get("/api/state").json()
    assert state["total_coins"] == 0  # 阅读闯关不发金币
    assert state["today_done"] == 1 and state["total_correct"] == 1


def test_clue_misses_make_it_not_perfect(client):
    data = _answer(client, "G5A-0", "f", clue_misses=2)
    assert data["correct"] is True and data["perfect"] is False


def test_wrong_answer_returns_expected(client):
    data = _answer(client, "G5A-1", "A")
    assert data["correct"] is False and data["expected"] == "G" and data["perfect"] is False
    state = client.get("/api/state").json()
    assert state["total_answered"] == 1 and state["total_correct"] == 0


def test_answer_logged_with_details(client):
    from backend import db
    _answer(client, "R5B-2", "a", mode="redo", clue_misses=1, elapsed_ms=4321)
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM reading_answers").fetchone()
    assert row["question_id"] == "R5B-2" and row["stage_id"] == "R5B"
    assert row["mode"] == "redo" and row["choice"] == "A" and row["correct"] == 1
    assert row["perfect"] == 0 and row["clue_misses"] == 1 and row["elapsed_ms"] == 4321


def test_unknown_question_and_bad_input(client):
    base = {"question_id": "R5A-0", "choice": "A", "mode": "stage", "elapsed_ms": 0}
    assert client.post("/api/reading/answer",
                       json={**base, "question_id": "Z9-0"}).status_code == 404
    assert client.post("/api/reading/answer", json={**base, "choice": "H"}).status_code == 422
    assert client.post("/api/reading/answer", json={**base, "mode": "book"}).status_code == 422


# ============== 迁移 / 重置 ==============

def test_migration_adds_reading_tables_to_old_db(monkeypatch, tmp_path):
    """老库没有 reading_* 两张表,init_db 后要补上且不丢数据。"""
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
    assert db.get_reading_progress() == {}
    db.record_reading_stage("R5A", correct=5, total=5, passed=True)
    assert db.get_reading_progress()["R5A"]["passed"] is True


def test_reset_clears_reading(client):
    from backend import db
    _answer(client, "R5A-0", "C")
    client.post("/api/reading/stage", json={"stage_id": "R5A", "correct_count": 5})
    client.post("/api/reset")
    p = client.get("/api/reading/progress").json()
    assert p["passed_count"] == 0 and p["stages"]["R5A"]["attempted"] is False
    with db.get_conn() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM reading_answers").fetchone()["n"] == 0
