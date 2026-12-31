"""SQLite 数据访问层。

所有数据库操作集中在这里。其他模块通过 import 函数使用,不直接接触 sqlite3。
单玩家场景,player id 固定为 1。
"""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from . import diao_yu
from .cosmetics import SLOTS

DB_PATH = Path(__file__).parent.parent / "data" / "game.db"

# 所有可能的勋章 key,跟前端 BADGE_DEFS 保持同步
BADGE_KEYS = [
    "first_correct",
    "combo_5",
    "combo_10",
    "daily_done",
    "diamond_master",
    "week_warrior",
    "no_hint",
    "speed_demon",
    "decompose_50",
    "decompose_streak_5",
    "compose_perfect_10",
]


@contextmanager
def get_conn():
    """每次操作开一个连接,用完关掉。SQLite 在小负载下完全够用。"""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _ensure_player_state_columns(conn: sqlite3.Connection) -> None:
    """给老的 player_state 表加新字段,幂等。"""
    cols = {row[1] for row in conn.execute("PRAGMA table_info(player_state)")}
    if "owned_cosmetics" not in cols:
        conn.execute(
            "ALTER TABLE player_state ADD COLUMN owned_cosmetics TEXT DEFAULT '[]'"
        )
    if "equipped_cosmetics" not in cols:
        conn.execute(
            "ALTER TABLE player_state ADD COLUMN equipped_cosmetics TEXT DEFAULT '{}'"
        )
    if "grammar_unlock_all" not in cols:
        # 英语三步闯关:家长打开"全部解锁"后,不按顺序也能进任何一关
        conn.execute(
            "ALTER TABLE player_state ADD COLUMN grammar_unlock_all INTEGER DEFAULT 0"
        )
    if "gems" not in cols:
        # 海底钓鱼的宝石。以前钓到的鱼也补发宝石,孩子不吃亏
        conn.execute("ALTER TABLE player_state ADD COLUMN gems INTEGER DEFAULT 0")
        earned = sum(diao_yu.gems_for(r["kind"], r["count"])
                     for r in conn.execute("SELECT kind, count FROM fish_album"))
        conn.execute("UPDATE player_state SET gems = ? WHERE id = 1", (earned,))
    if "equipped_rod" not in cols:
        conn.execute("ALTER TABLE player_state ADD COLUMN equipped_rod TEXT DEFAULT 'wood'")
    if "wrong_streak" not in cols:
        # 连着答错几道了,答对归零。连错两道起加倍扣
        conn.execute("ALTER TABLE player_state ADD COLUMN wrong_streak INTEGER DEFAULT 0")


def init_db() -> None:
    """初始化 schema。幂等,可以重复调用。"""
    with get_conn() as conn:
        c = conn.cursor()
        c.executescript("""
        CREATE TABLE IF NOT EXISTS player_state (
            id INTEGER PRIMARY KEY,
            total_coins INTEGER DEFAULT 0,
            total_correct INTEGER DEFAULT 0,
            total_answered INTEGER DEFAULT 0,
            best_combo INTEGER DEFAULT 0,
            badges TEXT DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            a INTEGER NOT NULL,
            b INTEGER NOT NULL,
            user_answer INTEGER,
            correct INTEGER NOT NULL,
            elapsed_ms INTEGER,
            used_hint INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        CREATE TABLE IF NOT EXISTS daily_log (
            date TEXT PRIMARY KEY,
            questions_done INTEGER DEFAULT 0,
            correct_count INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS decompose_answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            number INTEGER NOT NULL,
            question_type TEXT NOT NULL,
            user_tens INTEGER,
            user_ones INTEGER,
            user_number INTEGER,
            correct INTEGER NOT NULL,
            elapsed_ms INTEGER,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        CREATE INDEX IF NOT EXISTS idx_decompose_created ON decompose_answers(created_at);
        CREATE INDEX IF NOT EXISTS idx_decompose_type ON decompose_answers(question_type);

        CREATE INDEX IF NOT EXISTS idx_answers_created ON answers(created_at);
        CREATE INDEX IF NOT EXISTS idx_answers_correct ON answers(correct);

        -- 英语三步闯关 (san-bu):每个空一行
        CREATE TABLE IF NOT EXISTS grammar_answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id TEXT NOT NULL,          -- 题库里的空,如 '1A-0'
            stage_id TEXT NOT NULL,
            mode TEXT NOT NULL,             -- drill / book / review / passage / tafang (塔防) / diaoyu (钓鱼)
            user_answer TEXT,
            correct INTEGER NOT NULL,
            perfect INTEGER DEFAULT 0,      -- 三步都一次做对 (短文题恒为 0)
            pred_misses INTEGER DEFAULT 0,  -- 第一步"找谓语"点错几次
            cat_misses INTEGER DEFAULT 0,   -- 第二步"定词性"选错几次
            elapsed_ms INTEGER,             -- 短文题不按空计时,留 NULL
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 每关的最好成绩和是否过关 (过关后解锁下一关)
        CREATE TABLE IF NOT EXISTS grammar_progress (
            stage_id TEXT PRIMARY KEY,
            best INTEGER DEFAULT 0,
            total INTEGER NOT NULL,
            passed INTEGER DEFAULT 0,
            updated_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 错题本:做错自动加入,在错题重练里做对后划掉
        CREATE TABLE IF NOT EXISTS grammar_book (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id TEXT NOT NULL UNIQUE,
            added_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 乘除法题 (塔防、海底钓鱼):每次作答一行
        CREATE TABLE IF NOT EXISTS cheng_chu_answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id TEXT NOT NULL,          -- backend/cheng_chu.py 的题号,如 'MUL-3-7'
            kind TEXT NOT NULL,             -- 题型,如 'MUL'
            user_answer TEXT,
            correct INTEGER NOT NULL,
            elapsed_ms INTEGER,
            used_hint INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 去绝对值的题 (海底钓鱼):每次作答一行
        CREATE TABLE IF NOT EXISTS jue_dui_zhi_answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id TEXT NOT NULL,          -- backend/jue_dui_zhi.py 的题号,如 'OPEN-5-2'
            kind TEXT NOT NULL,             -- 题型,如 'OPEN'
            user_answer TEXT,
            correct INTEGER NOT NULL,
            elapsed_ms INTEGER,
            used_hint INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        CREATE INDEX IF NOT EXISTS idx_grammar_answers_created ON grammar_answers(created_at);

        -- 英语阅读闯关 (yue-du):每道题一行
        -- 海底钓鱼的图鉴:每种鱼一行
        CREATE TABLE IF NOT EXISTS fish_album (
            kind TEXT PRIMARY KEY,          -- backend/diao_yu.py 的 FISH_KINDS
            count INTEGER NOT NULL DEFAULT 0,
            first_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 买到的鱼竿:每根一行 (送的木头竿不在里面)。宝石和正在用的鱼竿在 player_state 里
        CREATE TABLE IF NOT EXISTS fish_rods (
            kind TEXT PRIMARY KEY,          -- backend/diao_yu.py 的 RODS
            level INTEGER NOT NULL DEFAULT 1,
            bought_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        CREATE TABLE IF NOT EXISTS reading_answers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            question_id TEXT NOT NULL,      -- 题库里的题,如 'R5A-0'
            stage_id TEXT NOT NULL,
            mode TEXT NOT NULL,             -- stage 正常闯关 / redo 错题重做
            choice TEXT,                    -- 选的字母
            correct INTEGER NOT NULL,
            perfect INTEGER DEFAULT 0,      -- 第一步"找线索"也一次做对
            clue_misses INTEGER DEFAULT 0,  -- 第一步点错几次 (点"告诉我"也算一次)
            elapsed_ms INTEGER,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 每关的最好成绩和是否过关 (阅读闯关的关卡都不上锁)
        CREATE TABLE IF NOT EXISTS reading_progress (
            stage_id TEXT PRIMARY KEY,
            best INTEGER DEFAULT 0,
            total INTEGER NOT NULL,
            passed INTEGER DEFAULT 0,
            updated_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        CREATE INDEX IF NOT EXISTS idx_reading_answers_created ON reading_answers(created_at);
        """)

        # 确保有玩家记录
        c.execute("INSERT OR IGNORE INTO player_state (id) VALUES (1)")

        _ensure_player_state_columns(conn)


def today_str() -> str:
    return datetime.now().strftime("%Y-%m-%d")


# ============== 玩家状态 ==============

def get_player_state() -> dict[str, Any]:
    """返回玩家当前状态,包含今日进度。"""
    with get_conn() as conn:
        c = conn.cursor()
        row = c.execute("SELECT * FROM player_state WHERE id = 1").fetchone()
        if row is None:
            # 兜底:正常 init_db 后不会发生
            c.execute("INSERT INTO player_state (id) VALUES (1)")
            row = c.execute("SELECT * FROM player_state WHERE id = 1").fetchone()

        # 今日进度
        today = today_str()
        daily = c.execute(
            "SELECT questions_done, correct_count FROM daily_log WHERE date = ?",
            (today,),
        ).fetchone()
        today_done = daily["questions_done"] if daily else 0
        today_correct = daily["correct_count"] if daily else 0

        # 玩了多少天
        days_played = c.execute("SELECT COUNT(*) FROM daily_log").fetchone()[0]

        equipped_raw = json.loads(row["equipped_cosmetics"] or "{}")
        # 归一化:确保所有槽位都存在
        equipped = {slot: equipped_raw.get(slot) for slot in SLOTS}

        return {
            "total_coins": row["total_coins"],
            "total_correct": row["total_correct"],
            "total_answered": row["total_answered"],
            "best_combo": row["best_combo"],
            "badges": json.loads(row["badges"] or "{}"),
            "today_done": today_done,
            "today_correct": today_correct,
            "days_played": days_played,
            "today_date": today,
            "owned_cosmetics": json.loads(row["owned_cosmetics"] or "[]"),
            "equipped_cosmetics": equipped,
        }


def update_player_state(
    *,
    coins_delta: int = 0,
    correct_delta: int = 0,
    answered_delta: int = 0,
    new_best_combo: int | None = None,
    badges_update: dict[str, bool] | None = None,
) -> None:
    """增量更新玩家状态。所有 delta 默认 0,调用方必须显式传想增加的字段。

    历史上 answered_delta 默认 1 是个隐患:某次"只为写勋章"的更新如果忘了
    显式传 answered_delta=0,会被静默多记一次答题。改默认 0 之后,所有
    delta 一致,需要 +1 时调用方写明。
    """
    with get_conn() as conn:
        c = conn.cursor()
        if badges_update:
            row = c.execute("SELECT badges FROM player_state WHERE id = 1").fetchone()
            badges = json.loads(row["badges"] or "{}")
            badges.update(badges_update)
            badges_json = json.dumps(badges)
        else:
            badges_json = None

        if new_best_combo is not None:
            c.execute(
                """UPDATE player_state SET
                   total_coins = total_coins + ?,
                   total_correct = total_correct + ?,
                   total_answered = total_answered + ?,
                   best_combo = MAX(best_combo, ?)
                   WHERE id = 1""",
                (coins_delta, correct_delta, answered_delta, new_best_combo),
            )
        else:
            c.execute(
                """UPDATE player_state SET
                   total_coins = total_coins + ?,
                   total_correct = total_correct + ?,
                   total_answered = total_answered + ?
                   WHERE id = 1""",
                (coins_delta, correct_delta, answered_delta),
            )

        if badges_json is not None:
            c.execute("UPDATE player_state SET badges = ? WHERE id = 1", (badges_json,))


def settle_wrongs(answers: list[bool], *, coins: int, gems: int) -> dict[str, Any]:
    """按顺序看每道题的对错:答错扣金币和宝石,从连着错的第二道起加倍;答对就重新数。最少扣到 0。

    返回真的扣掉了多少,给前端显示。
    """
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")  # 先锁住再读,两个请求一起来也不会扣错
        row = conn.execute("SELECT total_coins, gems, wrong_streak FROM player_state WHERE id = 1").fetchone()
        streak, times, doubled = row["wrong_streak"] or 0, 0, False
        for correct in answers:
            streak = 0 if correct else streak + 1
            if not correct:
                times += 2 if streak >= 2 else 1
                doubled = doubled or streak >= 2
        coins_lost, gems_lost = min(row["total_coins"], coins * times), min(row["gems"], gems * times)
        conn.execute(
            "UPDATE player_state SET total_coins = total_coins - ?, gems = gems - ?, wrong_streak = ? WHERE id = 1",
            (coins_lost, gems_lost, streak),
        )
    return {"coins_lost": coins_lost, "gems_lost": gems_lost, "loss_doubled": doubled}


def set_equipped(slot: str, cosmetic_id: str | None) -> None:
    """更新 player_state.equipped_cosmetics 的某个槽位。

    不校验所有权或 slot 归属,调用方(api 层)负责校验。
    """
    with get_conn() as conn:
        c = conn.cursor()
        row = c.execute(
            "SELECT equipped_cosmetics FROM player_state WHERE id = 1"
        ).fetchone()
        equipped = json.loads(row["equipped_cosmetics"] or "{}")
        equipped[slot] = cosmetic_id
        c.execute(
            "UPDATE player_state SET equipped_cosmetics = ? WHERE id = 1",
            (json.dumps(equipped),),
        )


BuyErrorReason = Literal["insufficient_coins", "already_owned"]


class BuyCosmeticError(Exception):
    """购买装扮失败。reason 是 wire 接口的稳定契约,不是 db 内部。"""
    def __init__(self, reason: BuyErrorReason):
        super().__init__(reason)
        self.reason: BuyErrorReason = reason


def buy_cosmetic(cosmetic_id: str, slot: str, price: int) -> dict[str, Any]:
    """原子购买装扮。抛 BuyCosmeticError 表示业务失败。

    成功:扣金币、加入 owned、装备到对应 slot,返回新 player_state。
    """
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    # 这里用裸 sqlite3 而不是 get_conn(),因为我们需要显式 BEGIN IMMEDIATE
    # 以保证 SELECT-then-UPDATE 的原子性(防双击重复购买)。
    # get_conn() 在退出时自动 commit,与显式事务管理冲突。
    conn = sqlite3.connect(DB_PATH, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT total_coins, owned_cosmetics, equipped_cosmetics FROM player_state WHERE id = 1"
        ).fetchone()
        owned = json.loads(row["owned_cosmetics"] or "[]")
        equipped = json.loads(row["equipped_cosmetics"] or "{}")

        if cosmetic_id in owned:
            conn.execute("ROLLBACK")
            raise BuyCosmeticError("already_owned")
        if row["total_coins"] < price:
            conn.execute("ROLLBACK")
            raise BuyCosmeticError("insufficient_coins")

        owned.append(cosmetic_id)
        equipped[slot] = cosmetic_id
        conn.execute(
            """UPDATE player_state
               SET total_coins = total_coins - ?,
                   owned_cosmetics = ?,
                   equipped_cosmetics = ?
               WHERE id = 1""",
            (price, json.dumps(owned), json.dumps(equipped)),
        )
        conn.execute("COMMIT")
    finally:
        conn.close()

    return get_player_state()


# ============== 答题记录 ==============

def log_answer(
    a: int,
    b: int,
    user_answer: int,
    correct: bool,
    elapsed_ms: int,
    used_hint: bool,
) -> None:
    """记录一次答题,同时更新 daily_log。"""
    today = today_str()
    with get_conn() as conn:
        c = conn.cursor()
        c.execute(
            """INSERT INTO answers (a, b, user_answer, correct, elapsed_ms, used_hint)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (a, b, user_answer, int(correct), elapsed_ms, int(used_hint)),
        )
        # upsert daily_log
        c.execute(
            """INSERT INTO daily_log (date, questions_done, correct_count)
               VALUES (?, 1, ?)
               ON CONFLICT(date) DO UPDATE SET
                 questions_done = questions_done + 1,
                 correct_count = correct_count + ?""",
            (today, int(correct), int(correct)),
        )


def log_item_answer(
    table: str,
    *,
    item_id: str,
    kind: str,
    user_answer: str,
    correct: bool,
    elapsed_ms: int,
    used_hint: bool,
) -> None:
    """记录一道题库里的数学题 (乘除法、去绝对值),同时写入共享 daily_log。"""
    if table not in ("cheng_chu_answers", "jue_dui_zhi_answers"):
        raise ValueError(table)
    with get_conn() as conn:
        c = conn.cursor()
        c.execute(
            f"""INSERT INTO {table}
               (item_id, kind, user_answer, correct, elapsed_ms, used_hint)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (item_id, kind, user_answer, int(correct), elapsed_ms, int(used_hint)),
        )
        c.execute(
            """INSERT INTO daily_log (date, questions_done, correct_count)
               VALUES (?, 1, ?)
               ON CONFLICT(date) DO UPDATE SET
                 questions_done = questions_done + 1,
                 correct_count = correct_count + ?""",
            (today_str(), int(correct), int(correct)),
        )


# ============== 家长仪表盘统计 ==============

def get_stats(days: int = 30) -> dict[str, Any]:
    """给家长仪表盘用的聚合统计。"""
    with get_conn() as conn:
        c = conn.cursor()

        # 最近 N 天每天的答题数 + 正确数
        daily = c.execute(
            """SELECT date, questions_done, correct_count
               FROM daily_log
               ORDER BY date DESC
               LIMIT ?""",
            (days,),
        ).fetchall()
        daily_list = [
            {
                "date": r["date"],
                "done": r["questions_done"],
                "correct": r["correct_count"],
                "accuracy": round(r["correct_count"] / r["questions_done"] * 100)
                if r["questions_done"] > 0 else 0,
            }
            for r in daily
        ]
        daily_list.reverse()  # 时间正序方便画图

        # 错题 top 10 (按错误次数)
        wrong_top = c.execute(
            """SELECT a, b, (a + b) as answer, COUNT(*) as wrong_count
               FROM answers
               WHERE correct = 0
               GROUP BY a, b
               ORDER BY wrong_count DESC
               LIMIT 10"""
        ).fetchall()
        wrong_list = [dict(r) for r in wrong_top]

        # 总体统计
        total = c.execute(
            """SELECT
                 COUNT(*) as total,
                 SUM(correct) as correct,
                 AVG(elapsed_ms) as avg_ms,
                 SUM(used_hint) as hints_used
               FROM answers"""
        ).fetchone()

        return {
            "daily": daily_list,
            "wrong_top": wrong_list,
            "total_questions": total["total"] or 0,
            "total_correct": total["correct"] or 0,
            "avg_seconds": round((total["avg_ms"] or 0) / 1000, 1),
            "hints_used": total["hints_used"] or 0,
            "overall_accuracy": round((total["correct"] or 0) / total["total"] * 100)
            if total["total"] else 0,
        }


def reset_all() -> None:
    """清空所有数据 (开发/调试用)。生产环境别暴露这个端点。"""
    with get_conn() as conn:
        c = conn.cursor()
        c.execute("DELETE FROM answers")
        c.execute("DELETE FROM decompose_answers")
        c.execute("DELETE FROM cheng_chu_answers")
        c.execute("DELETE FROM jue_dui_zhi_answers")
        c.execute("DELETE FROM grammar_answers")
        c.execute("DELETE FROM grammar_progress")
        c.execute("DELETE FROM grammar_book")
        c.execute("DELETE FROM reading_answers")
        c.execute("DELETE FROM reading_progress")
        c.execute("DELETE FROM fish_album")
        c.execute("DELETE FROM fish_rods")
        c.execute("DELETE FROM daily_log")
        c.execute("UPDATE player_state SET total_coins=0, total_correct=0, "
                  "total_answered=0, best_combo=0, badges='{}', "
                  "owned_cosmetics='[]', equipped_cosmetics='{}', "
                  "grammar_unlock_all=0, gems=0, equipped_rod='wood', wrong_streak=0 WHERE id=1")


# ============== 分解游戏 (chai-kuang) ==============

def log_decompose_answer(
    *,
    number: int,
    question_type: str,
    user_tens: int | None,
    user_ones: int | None,
    user_number: int | None,
    correct: bool,
    elapsed_ms: int,
) -> None:
    """记录分解游戏的一道答题,同时写入共享 daily_log。"""
    today = today_str()
    with get_conn() as conn:
        c = conn.cursor()
        c.execute(
            """INSERT INTO decompose_answers
               (number, question_type, user_tens, user_ones, user_number,
                correct, elapsed_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (number, question_type, user_tens, user_ones, user_number,
             int(correct), elapsed_ms),
        )
        c.execute(
            """INSERT INTO daily_log (date, questions_done, correct_count)
               VALUES (?, 1, ?)
               ON CONFLICT(date) DO UPDATE SET
                 questions_done = questions_done + 1,
                 correct_count = correct_count + ?""",
            (today, int(correct), int(correct)),
        )


def get_decompose_total_count() -> int:
    """累计敲过多少颗矿石(=分解游戏总答题数,无论题型/对错)。"""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS n FROM decompose_answers"
        ).fetchone()
    return row["n"]


def get_decompose_streak() -> int:
    """最近一段连续答对的 'decompose' 题型数量(尾部连击)。

    其它题型不打断也不计入(只看 decompose)。
    """
    with get_conn() as conn:
        rows = conn.execute(
            """SELECT correct FROM decompose_answers
               WHERE question_type = 'decompose'
               ORDER BY id DESC"""
        ).fetchall()
    streak = 0
    for r in rows:
        if r["correct"] == 1:
            streak += 1
        else:
            break
    return streak


def get_compose_correct_count() -> int:
    """compose 题型累计答对次数。"""
    with get_conn() as conn:
        row = conn.execute(
            """SELECT COUNT(*) AS n FROM decompose_answers
               WHERE question_type = 'compose' AND correct = 1"""
        ).fetchone()
    return row["n"]


# ============== 英语三步闯关 (san-bu) ==============

def record_grammar_answers(
    entries: list[dict[str, Any]],
    *,
    book_add: list[str],
    book_remove: list[str],
) -> None:
    """记录若干个空的答题,写共享 daily_log,并增删错题本。一个连接里完成。

    entries 每项: item_id, stage_id, mode, user_answer, correct,
    perfect, pred_misses, cat_misses, elapsed_ms。
    每个空在 daily_log 里算一道题。
    """
    if not entries:
        return
    today = today_str()
    n_correct = sum(1 for e in entries if e["correct"])
    with get_conn() as conn:
        c = conn.cursor()
        c.executemany(
            """INSERT INTO grammar_answers
               (item_id, stage_id, mode, user_answer, correct, perfect,
                pred_misses, cat_misses, elapsed_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                (e["item_id"], e["stage_id"], e["mode"], e["user_answer"],
                 int(e["correct"]), int(e["perfect"]), e["pred_misses"],
                 e["cat_misses"], e["elapsed_ms"])
                for e in entries
            ],
        )
        c.execute(
            """INSERT INTO daily_log (date, questions_done, correct_count)
               VALUES (?, ?, ?)
               ON CONFLICT(date) DO UPDATE SET
                 questions_done = questions_done + ?,
                 correct_count = correct_count + ?""",
            (today, len(entries), n_correct, len(entries), n_correct),
        )
        c.executemany(
            "INSERT OR IGNORE INTO grammar_book (item_id) VALUES (?)",
            [(i,) for i in book_add],
        )
        c.executemany(
            "DELETE FROM grammar_book WHERE item_id = ?",
            [(i,) for i in book_remove],
        )


def get_grammar_book() -> list[str]:
    """错题本里的空,按加入顺序。"""
    with get_conn() as conn:
        rows = conn.execute("SELECT item_id FROM grammar_book ORDER BY id").fetchall()
    return [r["item_id"] for r in rows]


# 三步闯关和阅读闯关的关卡进度表结构一样,共用下面两个函数。table 只会是这两个常量。
_PROGRESS_TABLES = ("grammar_progress", "reading_progress")


def _record_stage(table: str, stage_id: str, *, correct: int, total: int, passed: bool) -> dict:
    """记一次整关成绩:最好成绩取最大值,过关一次就一直算过关。返回该关最新记录。"""
    assert table in _PROGRESS_TABLES
    with get_conn() as conn:
        c = conn.cursor()
        c.execute(
            f"""INSERT INTO {table} (stage_id, best, total, passed)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(stage_id) DO UPDATE SET
                 best = MAX(best, excluded.best),
                 total = excluded.total,
                 passed = MAX(passed, excluded.passed),
                 updated_at = datetime('now', 'localtime')""",
            (stage_id, correct, total, int(passed)),
        )
        row = c.execute(
            f"SELECT best, total, passed FROM {table} WHERE stage_id = ?",
            (stage_id,),
        ).fetchone()
    return {"best": row["best"], "total": row["total"], "passed": bool(row["passed"])}


def _get_progress(table: str) -> dict[str, dict]:
    """所有打过的关: {stage_id: {best, total, passed}}。没打过的关不在里面。"""
    assert table in _PROGRESS_TABLES
    with get_conn() as conn:
        rows = conn.execute(f"SELECT stage_id, best, total, passed FROM {table}").fetchall()
    return {
        r["stage_id"]: {"best": r["best"], "total": r["total"], "passed": bool(r["passed"])}
        for r in rows
    }


def record_grammar_stage(stage_id: str, *, correct: int, total: int, passed: bool) -> dict:
    return _record_stage("grammar_progress", stage_id, correct=correct, total=total, passed=passed)


def get_grammar_progress() -> dict[str, dict]:
    return _get_progress("grammar_progress")


def get_grammar_unlock_all() -> bool:
    with get_conn() as conn:
        row = conn.execute("SELECT grammar_unlock_all FROM player_state WHERE id = 1").fetchone()
    return bool(row["grammar_unlock_all"]) if row else False


def set_grammar_unlock_all(enabled: bool) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE player_state SET grammar_unlock_all = ? WHERE id = 1", (int(enabled),)
        )


# ============== 英语阅读闯关 (yue-du) ==============

def record_reading_answer(
    *,
    question_id: str,
    stage_id: str,
    mode: str,
    choice: str,
    correct: bool,
    perfect: bool,
    clue_misses: int,
    elapsed_ms: int,
) -> None:
    """记录一道阅读题,并写共享 daily_log (每道题算一题)。"""
    today = today_str()
    with get_conn() as conn:
        c = conn.cursor()
        c.execute(
            """INSERT INTO reading_answers
               (question_id, stage_id, mode, choice, correct, perfect, clue_misses, elapsed_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (question_id, stage_id, mode, choice, int(correct), int(perfect),
             clue_misses, elapsed_ms),
        )
        c.execute(
            """INSERT INTO daily_log (date, questions_done, correct_count)
               VALUES (?, 1, ?)
               ON CONFLICT(date) DO UPDATE SET
                 questions_done = questions_done + 1,
                 correct_count = correct_count + ?""",
            (today, int(correct), int(correct)),
        )


def record_reading_stage(stage_id: str, *, correct: int, total: int, passed: bool) -> dict:
    return _record_stage("reading_progress", stage_id, correct=correct, total=total, passed=passed)


def get_reading_progress() -> dict[str, dict]:
    return _get_progress("reading_progress")


# ============== 海底钓鱼 (diao-yu) 的图鉴 ==============

def add_fish(kind: str, count: int) -> int:
    """图鉴里记上钓到的鱼,发宝石,返回这种鱼一共钓到几条。"""
    with get_conn() as conn:
        conn.execute("UPDATE player_state SET gems = gems + ? WHERE id = 1", (diao_yu.gems_for(kind, count),))
        conn.execute(
            """INSERT INTO fish_album (kind, count) VALUES (?, ?)
               ON CONFLICT(kind) DO UPDATE SET count = count + excluded.count""",
            (kind, count),
        )
        return conn.execute("SELECT count FROM fish_album WHERE kind = ?", (kind,)).fetchone()["count"]


def get_fish_album() -> dict[str, int]:
    with get_conn() as conn:
        return {r["kind"]: r["count"] for r in conn.execute("SELECT kind, count FROM fish_album")}


# ============== 海底钓鱼 (diao-yu) 的鱼竿商城 ==============

class RodError(Exception):
    """买鱼竿、升级、换鱼竿没成功。reason 会原样发给前端。"""
    def __init__(self, reason: Literal["insufficient", "already_owned", "not_owned", "wrong_level"]):
        super().__init__(reason)
        self.reason = reason


def _rod_shop(conn: sqlite3.Connection) -> dict[str, Any]:
    row = conn.execute("SELECT total_coins, gems, equipped_rod FROM player_state WHERE id = 1").fetchone()
    levels = {r["kind"]: r["level"] for r in conn.execute("SELECT kind, level FROM fish_rods")}
    return {"coins": row["total_coins"], "gems": row["gems"], "equipped": row["equipped_rod"],
            "levels": {diao_yu.STARTER_ROD: 1, **levels}}


def get_rod_shop() -> dict[str, Any]:
    """金币、宝石、正在用的鱼竿、每根买到的鱼竿几级。"""
    with get_conn() as conn:
        return _rod_shop(conn)


def _pay(conn: sqlite3.Connection, pay: str, price: int) -> None:
    column = {"coins": "total_coins", "gems": "gems"}[pay]
    done = conn.execute(
        f"UPDATE player_state SET {column} = {column} - ? WHERE id = 1 AND {column} >= ?", (price, price))
    if not done.rowcount:
        raise RodError("insufficient")


# 下面三个都是"先查再改":先 BEGIN IMMEDIATE 占住数据库,连点两下也不会扣两次。
# 中途 raise 的话 get_conn 不会 commit,什么都不会改。

def buy_rod(kind: str) -> dict[str, Any]:
    """买一根鱼竿,买完直接装上。"""
    rod = diao_yu.RODS[kind]
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if kind in _rod_shop(conn)["levels"]:
            raise RodError("already_owned")
        _pay(conn, rod["pay"], rod["price"])
        conn.execute("INSERT INTO fish_rods (kind) VALUES (?)", (kind,))
        conn.execute("UPDATE player_state SET equipped_rod = ? WHERE id = 1", (kind,))
        return _rod_shop(conn)


def upgrade_rod(kind: str, level: int) -> dict[str, Any]:
    """用宝石把鱼竿升到 level 级 (只能一级一级升),升完直接装上。"""
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        now = _rod_shop(conn)["levels"].get(kind)
        if now is None:
            raise RodError("not_owned")
        if kind == diao_yu.STARTER_ROD or level != now + 1 or level > diao_yu.MAX_LEVEL:
            raise RodError("wrong_level")
        _pay(conn, "gems", diao_yu.UPGRADE_GEMS[level])
        conn.execute("UPDATE fish_rods SET level = ? WHERE kind = ?", (level, kind))
        conn.execute("UPDATE player_state SET equipped_rod = ? WHERE id = 1", (kind,))
        return _rod_shop(conn)


def equip_rod(kind: str) -> dict[str, Any]:
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if kind not in _rod_shop(conn)["levels"]:
            raise RodError("not_owned")
        conn.execute("UPDATE player_state SET equipped_rod = ? WHERE id = 1", (kind,))
        return _rod_shop(conn)
