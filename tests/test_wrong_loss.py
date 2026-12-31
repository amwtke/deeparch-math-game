"""选错扣金币和宝石:所有游戏一样,连着错加倍,最少扣到 0。"""
import pytest

from backend import cheng_chu, db, grammar, jue_dui_zhi, reading, ta_fang


def _money(coins, gems):
    with db.get_conn() as conn:
        conn.execute("UPDATE player_state SET total_coins = ?, gems = ? WHERE id = 1", (coins, gems))


def _left():
    with db.get_conn() as conn:
        return tuple(conn.execute("SELECT total_coins, gems FROM player_state WHERE id = 1").fetchone())


def _add(client, answer):
    return client.post("/api/answer", json={"a": 8, "b": 5, "user_answer": answer, "elapsed_ms": 9000, "current_combo": 0}).json()


def _loss(r):
    return r["coins_lost"], r["gems_lost"], r["loss_doubled"]


def _wrong_requests():
    item, q = next(iter(grammar.ITEMS)), next(iter(reading.QUESTIONS))
    choice = next(c for c in "ABCD" if not reading.is_correct(q, c))
    word = next(i for i in ta_fang.EXTRA if i.startswith("U7W"))
    more = {"elapsed_ms": 9000, "current_combo": 0}
    return {
        "加法": ("/api/answer", {"a": 8, "b": 5, "user_answer": 1, **more}, 5),
        "矿石分解": ("/api/decompose/answer", {"number": 34, "question_type": "decompose", "user_tens": 4, "user_ones": 3, **more}, 1),
        "乘除法": ("/api/ta-fang/cheng-chu", {"item_id": cheng_chu.ITEMS[0]["id"], "user_answer": "不对", **more}, 5),
        "绝对值": ("/api/diao-yu/abs", {"item_id": jue_dui_zhi.ITEMS[0]["id"], "user_answer": "不对", **more}, 5),
        "英语填空": ("/api/grammar/answer", {"item_id": item, "user_answer": "zzz", "mode": "diaoyu", "pred_misses": 0, "cat_misses": 0, **more}, 5),
        "英语阅读": ("/api/reading/answer", {"question_id": q, "choice": choice, "mode": "stage", "clue_misses": 0, **more}, 5),
        "猜词义": ("/api/ta-fang/answer", {"item_id": word, "user_answer": "zzz", "mode": "diaoyu", **more}, 5),
    }


@pytest.mark.parametrize("name", list(_wrong_requests()))
def test_every_game_takes_coins_and_gems_and_doubles(client, name):
    path, body, coins = _wrong_requests()[name]
    _money(100, 10)
    losses = []
    for _ in range(3):
        r = client.post(path, json=body)
        assert r.status_code == 200, r.text
        losses.append(_loss(r.json()))
    assert losses == [(coins, 1, False), (coins * 2, 2, True), (coins * 2, 2, True)]  # 加倍以后不再往上翻
    assert _left() == (100 - coins * 5, 5)


def test_right_answer_starts_counting_again(client):
    _money(100, 10)
    assert _loss(_add(client, 1)) == (5, 1, False)
    assert _loss(_add(client, 13)) == (0, 0, False)
    assert _loss(_add(client, 1)) == (5, 1, False)
    assert _left() == (100 - 5 + 10 - 5, 8)


def test_never_below_zero(client):
    _money(3, 0)
    assert _loss(_add(client, 1)) == (3, 0, False)
    assert _loss(_add(client, 1)) == (0, 0, True)
    assert _left() == (0, 0)


def test_streak_counts_across_games(client):
    _money(100, 10)
    _add(client, 1)
    path, body, _ = _wrong_requests()["猜词义"]
    assert _loss(client.post(path, json=body).json()) == (10, 2, True)


def test_typed_sentence_and_looking_are_free(client):
    _money(100, 10)
    body = {"item_id": next(i for i in ta_fang.EXTRA if i.startswith("U7S")), "user_answer": "zzz", "elapsed_ms": 9000}
    assert _loss(client.post("/api/ta-fang/answer", json={**body, "typed": True}).json()) == (0, 0, False)
    look = {"number": 34, "question_type": "observe", "elapsed_ms": 900}
    assert _loss(client.post("/api/decompose/answer", json=look).json()) == (0, 0, False)
    assert _loss(client.post("/api/ta-fang/answer", json=body).json()) == (5, 1, False)  # 拼词块的照扣,打字那次不算连错


def test_passage_counts_blank_by_blank(client):
    stage = next(s for s in grammar.STAGES if s["kind"] == "passage")
    answers = [i["answer"] for i in stage["items"]]
    for i in (0, 1, 3):
        answers[i] = "zzz"
    _money(100, 10)
    r = client.post("/api/grammar/passage", json={"stage_id": stage["id"], "answers": answers, "elapsed_ms": 9000}).json()
    assert _loss(r) == (5 + 10 + 5, 1 + 2 + 1, True)


def test_old_database_gets_the_new_column(client):
    with db.get_conn() as conn:
        conn.execute("ALTER TABLE player_state DROP COLUMN wrong_streak")
    db.init_db()
    _money(100, 10)
    assert _loss(_add(client, 1)) == (5, 1, False)
