"""海底钓鱼 (diao-yu):题库和判分都借用现成的接口,这里查 mode 记对了,还有图鉴。

运行: uv run pytest tests/test_diao_yu_api.py -v
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

from backend import db
from backend.diao_yu import FISH_KINDS, RARE_KINDS, RODS, ROD_FISH, UPGRADE_GEMS


def _modes() -> list[str]:
    with db.get_conn() as conn:
        return [r["mode"] for r in conn.execute("SELECT mode FROM grammar_answers ORDER BY id")]


def test_fill_in_answers_are_recorded_as_diaoyu(client):
    r = client.post("/api/grammar/answer", json={
        "item_id": "1C-4", "user_answer": "quick", "mode": "diaoyu",
        "pred_misses": 0, "cat_misses": 0, "elapsed_ms": 3000,
    })
    assert r.status_code == 200, r.text
    assert not r.json()["correct"] and r.json()["book_count"] == 1  # 答错进三步闯关的错题本
    assert _modes() == ["diaoyu"]


def test_meaning_answers_keep_the_game_they_came_from(client):
    base = {"item_id": "U7W-0", "user_answer": "庆祝活动", "elapsed_ms": 3000}
    assert client.post("/api/ta-fang/answer", json={**base, "mode": "diaoyu"}).json()["correct"]
    assert client.post("/api/ta-fang/answer", json=base).json()["correct"]  # 塔防不传 mode
    assert _modes() == ["diaoyu", "tafang"]
    assert client.post("/api/ta-fang/answer", json={**base, "mode": "x"}).status_code == 422
    assert client.get("/api/state").json()["total_coins"] == 0


# ---------- 图鉴 ----------

def test_album_starts_empty_and_counts_catches(client):
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}
    r = client.post("/api/diao-yu/catch", json={"kind": "clown"})
    assert r.json() == {"kind": "clown", "count": 1, "is_new": True, "gems_earned": 1}
    assert client.post("/api/diao-yu/catch", json={"kind": "clown"}).json() == {"kind": "clown", "count": 2, "is_new": False, "gems_earned": 1}
    assert client.post("/api/diao-yu/catch", json={"kind": "silver", "count": 9}).json()["count"] == 9
    assert client.get("/api/diao-yu/album").json() == {"caught": {"clown": 2, "silver": 9}}


def test_catching_fish_does_not_count_as_answering(client):
    client.post("/api/diao-yu/catch", json={"kind": "whale"})
    state = client.get("/api/state").json()
    assert (state["total_coins"], state["total_answered"], state["today_done"]) == (0, 0, 0)


def test_bad_catches_are_rejected(client):
    assert client.post("/api/diao-yu/catch", json={"kind": "dragon"}).status_code == 404
    for count in (0, -1, 1000):
        assert client.post("/api/diao-yu/catch", json={"kind": "clown", "count": count}).status_code == 422
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}


def test_old_database_gets_the_album_table_and_keeps_its_data(client):
    client.post("/api/answer", json={"a": 8, "b": 5, "user_answer": 13, "elapsed_ms": 1000, "used_hint": False, "current_combo": 0})
    with db.get_conn() as conn:
        conn.execute("DROP TABLE fish_album")  # 装作是加图鉴以前的数据库
    db.init_db()
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}
    assert client.get("/api/state").json()["total_answered"] == 1


def test_reset_empties_the_album(client):
    client.post("/api/diao-yu/catch", json={"kind": "ray"})
    db.reset_all()
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}


def test_backend_and_drawings_list_the_same_fish():
    art = (Path(__file__).parent.parent / "frontend/games/diao-yu/art.js").read_text(encoding="utf-8")
    drawn = re.findall(r"^  (\w+): \{ name: '", art, re.M)
    assert sorted(drawn) == sorted(FISH_KINDS)


def test_every_fish_has_facts():
    """图鉴里点开的资料:每种鱼都有,该写的都写了,句子不能太长 (给 7 岁孩子看)。"""
    text = (Path(__file__).parent.parent / "frontend/games/diao-yu/facts.js").read_text(encoding="utf-8")
    facts = {k: dict(re.findall(r"(\w+): (?:'([^']*)'|[\d.]+|true)", body)) for k, body in re.findall(r"^  (\w+): \{ (.+) \},$", text, re.M)}
    assert sorted(facts) == sorted(FISH_KINDS)
    for kind, f in facts.items():
        assert all(f.get(k) for k in ("real", "size", "weight", "eat", "habit", "fun")), kind
        assert "len" in f and bool(f.get("home")) != bool(f.get("when")), kind
        assert max(len(f["habit"]), len(f["fun"])) <= 40, kind


# ---------- 宝石和鱼竿商城 ----------

def _money(coins: int = 0, gems: int = 0) -> None:
    with db.get_conn() as conn:
        conn.execute("UPDATE player_state SET total_coins = ?, gems = ? WHERE id = 1", (coins, gems))


def _shop(client) -> dict:
    return client.get("/api/diao-yu/rods").json()


def test_fish_give_gems(client):
    for kind, count, gems in (("clown", 1, 1), ("whale", 1, 5), ("silver", 16, 0)):
        assert client.post("/api/diao-yu/catch", json={"kind": kind, "count": count}).json()["gems_earned"] == gems
    assert _shop(client)["gems"] == 6


def test_shop_starts_with_the_wooden_rod(client):
    shop = _shop(client)
    assert (shop["equipped"], shop["levels"], shop["coins"], shop["gems"]) == ("wood", {"wood": 1}, 0, 0)
    assert set(shop["rods"]) == set(RODS)


@pytest.mark.parametrize("kind", [k for k in RODS if k != "wood"])
def test_every_rod_can_be_bought_and_fully_upgraded(client, kind):
    rod, gems = RODS[kind], sum(UPGRADE_GEMS.values())
    _money(**{"coins": 7, "gems": gems, rod["pay"]: rod["price"] + (gems if rod["pay"] == "gems" else 7)})
    shop = client.post("/api/diao-yu/rods/buy", json={"kind": kind}).json()
    assert shop["equipped"] == kind and shop["levels"][kind] == 1
    for level in UPGRADE_GEMS:
        shop = client.post("/api/diao-yu/rods/upgrade", json={"kind": kind, "level": level}).json()
    assert (shop["levels"][kind], shop["coins"], shop["gems"]) == (3, 7, 0)  # 刚好花完,金币一颗不多扣


def test_not_enough_money_changes_nothing(client):
    _money(coins=RODS["bubble"]["price"] - 1, gems=RODS["ice"]["price"] - 1)
    before = _shop(client)
    for kind in ("bubble", "ice"):
        r = client.post("/api/diao-yu/rods/buy", json={"kind": kind})
        assert (r.status_code, r.json()["detail"]) == (400, "insufficient")
    assert _shop(client) == before


def test_double_taps_pay_once(client):
    _money(coins=9999, gems=9999)
    buy, up = {"kind": "fire"}, {"kind": "fire", "level": 2}
    assert client.post("/api/diao-yu/rods/buy", json=buy).status_code == 200
    assert client.post("/api/diao-yu/rods/buy", json=buy).json()["detail"] == "already_owned"
    assert client.post("/api/diao-yu/rods/upgrade", json=up).status_code == 200
    assert client.post("/api/diao-yu/rods/upgrade", json=up).json()["detail"] == "wrong_level"
    shop = _shop(client)
    assert (shop["coins"], shop["gems"]) == (9999 - RODS["fire"]["price"], 9999 - UPGRADE_GEMS[2])


def test_only_owned_rods_can_be_used_or_upgraded(client):
    _money(coins=9999, gems=9999)
    for path, body in (("equip", {"kind": "dragon"}), ("upgrade", {"kind": "dragon", "level": 2})):
        assert client.post(f"/api/diao-yu/rods/{path}", json=body).json()["detail"] == "not_owned"
    assert client.post("/api/diao-yu/rods/upgrade", json={"kind": "wood", "level": 2}).json()["detail"] == "wrong_level"
    assert client.post("/api/diao-yu/rods/buy", json={"kind": "laser"}).status_code == 404
    client.post("/api/diao-yu/rods/buy", json={"kind": "bubble"})
    assert client.post("/api/diao-yu/rods/equip", json={"kind": "wood"}).json()["equipped"] == "wood"
    db.reset_all()
    assert _shop(client)["levels"] == {"wood": 1}


def test_old_database_gets_gems_for_fish_already_caught(client):
    client.post("/api/diao-yu/catch", json={"kind": "clown", "count": 7})
    client.post("/api/diao-yu/catch", json={"kind": "orca"})
    with db.get_conn() as conn:  # 装作是加商城以前的数据库
        conn.execute("DROP TABLE fish_rods")
        conn.execute("ALTER TABLE player_state DROP COLUMN gems")
        conn.execute("ALTER TABLE player_state DROP COLUMN equipped_rod")
    db.init_db()
    db.init_db()  # 再启动一次不会重复发
    assert (_shop(client)["gems"], _shop(client)["equipped"]) == (12, "wood")


def test_backend_and_drawings_list_the_same_rods_and_rare_fish():
    games = Path(__file__).parent.parent / "frontend/games/diao-yu"
    rods = re.findall(r"^  (\w+): \{ name: '", (games / "rods.js").read_text(encoding="utf-8"), re.M)
    assert sorted(rods) == sorted(RODS)
    art = (games / "art.js").read_text(encoding="utf-8")
    assert sorted(re.findall(r"^  (\w+): \{ name: '.*rare: true", art, re.M)) == sorted(RARE_KINDS)


# ---------- 鱼竿引来的鱼 ----------

@pytest.mark.parametrize("fish", ROD_FISH)
def test_rod_fish_need_that_rod_at_that_level(client, fish):
    rod, level = ROD_FISH[fish]
    _money(coins=9999, gems=9999)
    catch = lambda: client.post("/api/diao-yu/catch", json={"kind": fish})
    other = "ice" if rod != "ice" else "fire"
    client.post("/api/diao-yu/rods/buy", json={"kind": other})  # 别的鱼竿不算
    assert (catch().status_code, catch().json()["detail"]) == (400, "need_better_rod")
    client.post("/api/diao-yu/rods/buy", json={"kind": rod})
    for step in range(2, level + 1):
        assert catch().status_code == 400
        client.post("/api/diao-yu/rods/upgrade", json={"kind": rod, "level": step})
    assert client.get("/api/diao-yu/album").json() == {"caught": {}}
    assert catch().json() == {"kind": fish, "count": 1, "is_new": True, "gems_earned": 3 if level == 1 else 5}


def test_backend_and_drawings_agree_on_rod_fish():
    art = (Path(__file__).parent.parent / "frontend/games/diao-yu/art.js").read_text(encoding="utf-8")
    drawn = {k: (rod, int(lv)) for k, rod, lv in re.findall(r"^  (\w+): \{ name: '.*?rod: '(\w+)', lv: (\d)", art, re.M)}
    assert drawn == ROD_FISH
    ancient = re.findall(r"^  (\w+): \{ name: '.*ancient: true", art, re.M)
    assert ancient and all(ROD_FISH[k][1] >= 2 for k in ancient)  # 远古的鱼只有升过级的鱼竿才钓得到
    assert {rod for rod, level in ROD_FISH.values() if level == 1} == set(RODS) - {"wood"}  # 每根买来的鱼竿一级就有自己的鱼
