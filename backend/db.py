"""SQLite 数据访问层。

所有数据库操作集中在这里。其他模块通过 import 函数使用,不直接接触 sqlite3。

每个账号一个存档文件 (data/players/<账号 id>.db),里面的表和以前单玩家时一模一样,
所以 player_state 还是只有 id = 1 那一行。这次请求读写谁的存档由 use_player() 决定
(backend/auth.py 在每个 /api 请求开头调)。账号和登录记录在 data/accounts.db。
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from . import diao_yu
from .cosmetics import SLOTS

# 数据目录。部署时用环境变量 MATH_GAME_DATA 指到代码外面,更新代码就碰不到存档
DATA_DIR = Path(os.environ.get("MATH_GAME_DATA") or Path(__file__).parent.parent / "data")

# 只给测试和工具用:设了以后不看是谁登录,所有存档操作都走这一个库。正式运行时一直是 None
DB_PATH: Path | None = None

# 以前单玩家时的存档,在 DATA_DIR 下面。用 backend/manage.py 的 adopt 交给一个账号
LEGACY_DB = "game.db"

_player: ContextVar[int | None] = ContextVar("player", default=None)
_ready: set[Path] = set()          # 这次启动后已经建过表的存档
_ready_lock = threading.Lock()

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


def use_player(user_id: int | None) -> None:
    """这次请求读写哪个账号的存档。"""
    _player.set(user_id)


def player_db_path(user_id: int) -> Path:
    return DATA_DIR / "players" / f"{int(user_id)}.db"


def _db_path() -> Path:
    if DB_PATH is not None:
        return DB_PATH
    user_id = _player.get()
    if user_id is None:
        # 宁可报错,也不能读到别人的存档
        raise RuntimeError("没有登录的玩家,不知道该读写谁的存档")
    return player_db_path(user_id)


def _connect(path: Path, **kwargs) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10, **kwargs)
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def _commit(conn: sqlite3.Connection):
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _ensure_schema(path: Path) -> None:
    """一个存档第一次用到时建表、补字段。新账号的存档就是这样建出来的。"""
    if path in _ready and path.exists():
        return
    with _ready_lock:
        if path in _ready and path.exists():
            return
        with _commit(_connect(path)) as conn:
            _init_schema(conn)
        _ready.add(path)


def get_conn():
    """当前玩家的存档。每次操作开一个连接,用完关掉。SQLite 在小负载下完全够用。"""
    path = _db_path()
    _ensure_schema(path)
    return _commit(_connect(path))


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
    """给当前玩家的存档建表、补字段。幂等,可以重复调用。平时不用调,get_conn 会自己做。"""
    path = _db_path()
    with _ready_lock:
        with _commit(_connect(path)) as conn:
            _init_schema(conn)
        _ready.add(path)


def _init_schema(conn: sqlite3.Connection) -> None:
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
    # 这里用裸连接而不是 get_conn(),因为我们需要显式 BEGIN IMMEDIATE
    # 以保证 SELECT-then-UPDATE 的原子性(防双击重复购买)。
    # get_conn() 在退出时自动 commit,与显式事务管理冲突。
    path = _db_path()
    _ensure_schema(path)
    conn = _connect(path, isolation_level=None)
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


# ============== 账号和登录 (data/accounts.db) ==============
# 这里只管存取。密码怎么算、cookie 怎么发在 backend/auth.py。

class UserError(Exception):
    """注册没成功。reason 会原样发给前端。"""
    def __init__(self, reason: Literal["name_taken", "full"]):
        super().__init__(reason)
        self.reason = reason


def _accounts_conn():
    return _commit(_connect(DATA_DIR / "accounts.db"))


def init_accounts() -> None:
    """建账号表。幂等,服务器启动时调一次。"""
    with _accounts_conn() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,   -- 不重复用,存档文件名就是它
            username TEXT NOT NULL,                 -- 注册时写的名字,显示用
            name_key TEXT NOT NULL UNIQUE,          -- 名字转成小写,查重和登录用
            password_hash TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        -- 登录记录:一台设备登录一次就有一行
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,            -- cookie 的 SHA-256。不存原文,库被人拿走也登不进来
            user_id INTEGER NOT NULL REFERENCES users(id),
            expires_at INTEGER NOT NULL,            -- unix 秒
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        """)


def create_user(username: str, name_key: str, password_hash: str, *, max_users: int) -> int:
    """新建账号,返回 id。名字有人用了、账号满了就抛 UserError。"""
    with _accounts_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")  # 先锁住再数,两个人同时注册也不会超
        if conn.execute("SELECT 1 FROM users WHERE name_key = ?", (name_key,)).fetchone():
            raise UserError("name_taken")
        if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] >= max_users:
            raise UserError("full")
        return conn.execute(
            "INSERT INTO users (username, name_key, password_hash) VALUES (?, ?, ?)",
            (username, name_key, password_hash),
        ).lastrowid


def get_user(name_key: str) -> dict[str, Any] | None:
    with _accounts_conn() as conn:
        row = conn.execute(
            "SELECT id, username, password_hash FROM users WHERE name_key = ?", (name_key,)
        ).fetchone()
    return dict(row) if row else None


def list_users() -> list[dict[str, Any]]:
    with _accounts_conn() as conn:
        return [dict(r) for r in conn.execute("SELECT id, username, created_at FROM users ORDER BY id")]


def set_password(user_id: int, password_hash: str, *, keep_session: str | None = None) -> None:
    """改密码,别的设备都要重新登录。keep_session 是正在用的这台的 token_hash。"""
    with _accounts_conn() as conn:
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id))
        conn.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?", (user_id, keep_session)
        )


MAX_SESSIONS_PER_USER = 20  # 一个账号最多同时登录这么多台设备,再多就把最早登录的挤掉


def add_session(token_hash: str, user_id: int, password_hash: str, *, now: int, expires_at: int) -> bool:
    """记一次登录。password_hash 是调用方刚验过的那个;这期间密码被改了就不记,返回 False。"""
    with _accounts_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))  # 顺手清掉过期的
        added = conn.execute(
            """INSERT INTO sessions (token_hash, user_id, expires_at)
               SELECT ?, id, ? FROM users WHERE id = ? AND password_hash = ?""",
            (token_hash, expires_at, user_id, password_hash),
        ).rowcount
        # 不让人靠反复登录把这张表撑大
        conn.execute(
            """DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (
                   SELECT token_hash FROM sessions WHERE user_id = ?
                   ORDER BY expires_at DESC, rowid DESC LIMIT ?)""",
            (user_id, user_id, MAX_SESSIONS_PER_USER),
        )
    return added == 1


def get_session_user(token_hash: str, *, now: int) -> dict[str, Any] | None:
    """这个 cookie 是谁的。没登录、过期了返回 None。"""
    with _accounts_conn() as conn:
        row = conn.execute(
            """SELECT u.id, u.username, u.password_hash FROM sessions s
               JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = ? AND s.expires_at > ?""",
            (token_hash, now),
        ).fetchone()
    return dict(row) if row else None


def delete_session(token_hash: str) -> None:
    with _accounts_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))


def adopt_legacy_db(user_id: int) -> Path:
    """把以前单玩家的存档 (DATA_DIR/game.db) 复制给一个账号。原来的文件不动,留着当备份。

    这个账号已经有存档了就抛 FileExistsError,不覆盖。
    """
    source, target = DATA_DIR / LEGACY_DB, player_db_path(user_id)
    if not source.exists():
        raise FileNotFoundError(source)
    if target.exists():
        raise FileExistsError(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    # 先复制到临时文件,弄好了再改名:老存档是坏的、复制到一半出错,都不会留下半个存档
    tmp = target.with_name(target.name + ".adopting")
    tmp.unlink(missing_ok=True)
    try:
        # 用 SQLite 自己的备份,老服务器还开着、正在写也能拿到完整的一份
        src = sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True)
        dst = sqlite3.connect(tmp)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        # 这里就把老库缺的表和字段补上,不指望正在跑的服务器再补一次
        with _commit(_connect(tmp)) as conn:
            _init_schema(conn)
        if target.exists():
            raise FileExistsError(target)
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)
    return target
