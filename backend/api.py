"""REST API 路由 + 业务逻辑。

判对错、算金币、查徽章,都在后端做。前端只负责显示和发请求。
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from . import cheng_chu, db, diao_yu, grammar, jue_dui_zhi, reading, ta_fang
from .auth import require_user
from .cosmetics import COSMETICS
from .models import (
    AbsBank, AbsSubmit,
    AnswerResult, AnswerSubmit, PlayerState, StatsResponse,
    DecomposeAnswerSubmit, DecomposeAnswerResult,
    ChengChuBank, ChengChuResult, ChengChuSubmit,
    EquipCosmeticRequest, BuyCosmeticRequest,
    FishAlbum, FishCatch, FishCatchResult, RodRequest, RodShop, RodUpgradeRequest,
    GrammarAnswerResult, GrammarAnswerSubmit, GrammarBank, GrammarBlankResult,
    GrammarPassageResult, GrammarPassageSubmit, GrammarProgress,
    GrammarStageFinish, GrammarStageProgress, GrammarStageResult, GrammarUnlockAllRequest,
    ReadingAnswerResult, ReadingAnswerSubmit, ReadingBank, ReadingProgress,
    ReadingStageFinish, ReadingStageProgress, ReadingStageResult,
    TaFangAnswerResult,
    TaFangAnswerSubmit,
    TaFangBank,
)

# 这里的接口都要登录。require_user 会告诉 db.py 读写谁的存档,所以下面不用管是哪个玩家
router = APIRouter(prefix="/api", dependencies=[Depends(require_user)])

DAILY_TARGET = 10  # 每日任务目标题数

# 选错要扣的 (家长要求的,所有游戏一样)。连着错两道起加倍,答对就恢复,最少扣到 0
WRONG_COINS = 5
WRONG_GEMS = 1
WRONG_COINS_DECOMPOSE = 1  # 矿石分解答对一题只给 1 金币,所以少扣一点


def _settle(*answers: bool, coins: int = WRONG_COINS) -> dict:
    return db.settle_wrongs(list(answers), coins=coins, gems=WRONG_GEMS)


@router.get("/state", response_model=PlayerState)
def get_state() -> PlayerState:
    """前端启动 / 回主菜单时调用。"""
    return PlayerState(**db.get_player_state())


@router.post("/answer", response_model=AnswerResult)
def submit_answer(payload: AnswerSubmit) -> AnswerResult:
    """提交一道题的答案。后端判对错并更新所有状态。"""
    expected = payload.a + payload.b
    correct = payload.user_answer == expected

    # 1. 记录这次答题
    db.log_answer(
        a=payload.a,
        b=payload.b,
        user_answer=payload.user_answer,
        correct=correct,
        elapsed_ms=payload.elapsed_ms,
        used_hint=payload.used_hint,
    )

    # 2. 连击、金币、徽章
    return AnswerResult(expected=expected, **_score_math(
        correct, payload.current_combo, payload.elapsed_ms, payload.used_hint))


def _score_math(correct: bool, combo: int, elapsed_ms: int, used_hint: bool) -> dict:
    """数学题判完以后:更新连击、金币、徽章。加法和塔防的乘除法共用。"""
    loss = _settle(correct)
    if not correct:
        # 答错:连击清零,扣金币和宝石,不查徽章
        db.update_player_state(answered_delta=1)
        state = db.get_player_state()
        return dict(
            correct=False,
            coins_earned=0,
            new_combo=0,
            new_badges=[],
            today_done=state["today_done"],
            daily_target_reached=state["today_done"] >= DAILY_TARGET,
            **loss,
        )

    # 答对:算连击、金币、徽章
    new_combo = combo + 1
    coins = 10
    if new_combo >= 3:
        coins += 5
    if new_combo >= 5:
        coins += 5

    # 先更新状态 (这样查徽章时数据是最新的)
    db.update_player_state(
        coins_delta=coins,
        correct_delta=1,
        answered_delta=1,
        new_best_combo=new_combo,
    )

    # 查徽章 (此时 state 已经是更新后的)
    state = db.get_player_state()
    new_badges = check_new_badges(
        state=state,
        new_combo=new_combo,
        elapsed_ms=elapsed_ms,
        used_hint=used_hint,
    )

    if new_badges:
        update = {key: True for key in new_badges}
        db.update_player_state(answered_delta=0, badges_update=update)
        # 重新读取以包含新解锁
        state = db.get_player_state()

    return dict(
        correct=True,
        coins_earned=coins,
        new_combo=new_combo,
        new_badges=new_badges,
        today_done=state["today_done"],
        daily_target_reached=state["today_done"] >= DAILY_TARGET,
    )


def check_new_badges(
    state: dict,
    new_combo: int,
    elapsed_ms: int,
    used_hint: bool,
) -> list[str]:
    """返回这次答题新解锁的徽章 key 列表。"""
    badges = state["badges"]
    newly = []

    def check(key: str, condition: bool):
        if condition and not badges.get(key, False):
            newly.append(key)

    check("first_correct", state["total_correct"] >= 1)
    check("combo_5", new_combo >= 5)
    check("combo_10", new_combo >= 10)
    check("daily_done", state["today_done"] >= DAILY_TARGET)
    check("diamond_master", state["total_correct"] >= 100)
    check("week_warrior", state["days_played"] >= 7)
    check("speed_demon", elapsed_ms <= 5000 and not used_hint)
    # no_hint 这个比较难单题判定,留给后续按"一关不用提示"统计

    return newly


@router.get("/stats", response_model=StatsResponse)
def get_stats(days: int = 30) -> StatsResponse:
    """家长仪表盘的聚合数据。"""
    return StatsResponse(**db.get_stats(days=days))


@router.post("/reset")
def reset() -> dict:
    """清空当前登录的这个账号的所有数据。"""
    db.reset_all()
    return {"ok": True, "message": "数据已清空"}


@router.post("/decompose/answer", response_model=DecomposeAnswerResult)
def submit_decompose_answer(payload: DecomposeAnswerSubmit) -> DecomposeAnswerResult:
    """提交分解游戏一道题。后端判对错并更新状态。"""
    expected_tens = payload.number // 10
    expected_ones = payload.number % 10

    if payload.question_type == "observe":
        correct = True
    elif payload.question_type == "decompose":
        correct = (payload.user_tens == expected_tens
                   and payload.user_ones == expected_ones)
    elif payload.question_type == "compose":
        correct = (payload.user_number == payload.number)
    else:
        # Pydantic pattern 已挡掉,兜底
        correct = False

    db.log_decompose_answer(
        number=payload.number,
        question_type=payload.question_type,
        user_tens=payload.user_tens,
        user_ones=payload.user_ones,
        user_number=payload.user_number,
        correct=correct,
        elapsed_ms=payload.elapsed_ms,
    )

    # 只是看一看的题 (observe) 没有对错,不算进连错
    loss = {} if payload.question_type == "observe" else _settle(correct, coins=WRONG_COINS_DECOMPOSE)
    coins = 1 if correct else 0
    if coins:
        db.update_player_state(coins_delta=coins, correct_delta=1, answered_delta=1)
    else:
        db.update_player_state(answered_delta=1)

    state = db.get_player_state()
    new_badges = check_decompose_badges(state=state)
    if new_badges:
        update = {key: True for key in new_badges}
        db.update_player_state(answered_delta=0, badges_update=update)
        state = db.get_player_state()

    return DecomposeAnswerResult(
        correct=correct,
        expected_tens=expected_tens,
        expected_ones=expected_ones,
        coins_earned=coins,
        new_badges=new_badges,
        today_done=state["today_done"],
        daily_target_reached=state["today_done"] >= DAILY_TARGET,
        **loss,
    )


def check_decompose_badges(state: dict) -> list[str]:
    """返回这次答题新解锁的分解游戏勋章 key 列表。"""
    badges = state["badges"]
    newly = []

    def check(key: str, condition: bool):
        if condition and not badges.get(key, False):
            newly.append(key)

    check("decompose_50", db.get_decompose_total_count() >= 50)
    check("decompose_streak_5", db.get_decompose_streak() >= 5)
    check("compose_perfect_10", db.get_compose_correct_count() >= 10)
    return newly


@router.post("/cosmetics/equip", response_model=PlayerState)
def equip_cosmetic(payload: EquipCosmeticRequest) -> PlayerState:
    """装备 / 取下指定槽位的装扮。cosmetic_id=None 表示清空槽位。"""
    if payload.cosmetic_id is not None:
        meta = COSMETICS.get(payload.cosmetic_id)
        if meta is None:
            raise HTTPException(400, "unknown_cosmetic")
        if meta["slot"] != payload.slot:
            raise HTTPException(400, "slot_mismatch")
        owned = db.get_player_state()["owned_cosmetics"]
        if payload.cosmetic_id not in owned:
            raise HTTPException(400, "not_owned")
    db.set_equipped(payload.slot, payload.cosmetic_id)
    return PlayerState(**db.get_player_state())


@router.post("/cosmetics/buy", response_model=PlayerState)
def buy_cosmetic_endpoint(payload: BuyCosmeticRequest) -> PlayerState:
    """购买装扮。原子扣金币 + 加入 owned + 自动装备。"""
    meta = COSMETICS.get(payload.cosmetic_id)
    if meta is None:
        raise HTTPException(400, "unknown_cosmetic")
    try:
        new_state = db.buy_cosmetic(payload.cosmetic_id, meta["slot"], meta["price"])
    except db.BuyCosmeticError as e:
        raise HTTPException(400, e.reason)
    return PlayerState(**new_state)


# ============== 英语三步闯关 (san-bu) ==============

@router.get("/grammar/bank", response_model=GrammarBank)
def get_grammar_bank() -> GrammarBank:
    """题库 + 关卡定义。内容固定,前端进游戏时拉一次。"""
    return GrammarBank(**grammar.bank())


def _grammar_progress() -> GrammarProgress:
    records = db.get_grammar_progress()
    unlock_all = db.get_grammar_unlock_all()
    passed = {sid for sid, r in records.items() if r["passed"]}
    stages = {}
    for st in grammar.STAGES:
        r = records.get(st["id"])
        stages[st["id"]] = GrammarStageProgress(
            attempted=r is not None,
            best=r["best"] if r else 0,
            total=len(st["items"]),
            passed=st["id"] in passed,
            unlocked=grammar.unlocked(st["id"], passed, unlock_all),
        )
    # 题库改过之后,错题本里可能有已经不存在的空,跳过
    book = [i for i in db.get_grammar_book() if i in grammar.ITEMS]
    return GrammarProgress(
        stages=stages,
        book=book,
        passed_count=sum(1 for sid in passed if sid in grammar.STAGE_MAP),
        unlock_all=unlock_all,
    )


@router.get("/grammar/progress", response_model=GrammarProgress)
def get_grammar_progress() -> GrammarProgress:
    """每关成绩、是否解锁、错题本。"""
    return _grammar_progress()


def _record_grammar_stats(n_correct: int, n_answered: int) -> dict:
    """更新共享的答题统计 (英语闯关不发金币)。返回最新 player_state。"""
    db.update_player_state(correct_delta=n_correct, answered_delta=n_answered)
    return db.get_player_state()


@router.post("/grammar/answer", response_model=GrammarAnswerResult)
def submit_grammar_answer(payload: GrammarAnswerSubmit) -> GrammarAnswerResult:
    """单句三步的第三步:判对错、记录、更新错题本。"""
    item = grammar.ITEMS.get(payload.item_id)
    if item is None:
        raise HTTPException(404, "unknown_item")

    correct = grammar.is_correct(item["id"], payload.user_answer)
    perfect = correct and payload.pred_misses == 0 and payload.cat_misses == 0
    book_add = [item["id"]] if not correct and payload.mode != "review" else []
    book_remove = [item["id"]] if correct and payload.mode == "book" else []
    db.record_grammar_answers(
        [{
            "item_id": item["id"], "stage_id": item["stage_id"], "mode": payload.mode,
            "user_answer": payload.user_answer.strip(), "correct": correct, "perfect": perfect,
            "pred_misses": payload.pred_misses, "cat_misses": payload.cat_misses,
            "elapsed_ms": payload.elapsed_ms,
        }],
        book_add=book_add,
        book_remove=book_remove,
    )
    state = _record_grammar_stats(int(correct), 1)
    return GrammarAnswerResult(
        correct=correct,
        expected=item["answer"],
        perfect=perfect,
        **_settle(correct),
        book_count=len(db.get_grammar_book()),
        today_done=state["today_done"],
        daily_target_reached=state["today_done"] >= DAILY_TARGET,
    )


@router.post("/grammar/stage", response_model=GrammarStageResult)
def finish_grammar_stage(payload: GrammarStageFinish) -> GrammarStageResult:
    """单句关做完一整关:按错的个数判过关,记最好成绩。"""
    stage = grammar.STAGE_MAP.get(payload.stage_id)
    if stage is None or stage["kind"] != "drill":
        raise HTTPException(404, "unknown_stage")
    total = len(stage["items"])
    if payload.correct_count > total:
        raise HTTPException(400, "too_many_correct")
    passed = total - payload.correct_count <= stage["max_wrong"]
    rec = db.record_grammar_stage(
        stage["id"], correct=payload.correct_count, total=total, passed=passed,
    )
    return GrammarStageResult(
        passed=passed,
        max_wrong=stage["max_wrong"],
        best=rec["best"],
        total=total,
        next_stage_id=grammar.next_stage_id(stage["id"]) if passed else None,
    )


@router.post("/grammar/passage", response_model=GrammarPassageResult)
def submit_grammar_passage(payload: GrammarPassageSubmit) -> GrammarPassageResult:
    """短文关交卷:逐空判分,错的进错题本,记整关成绩。超时只提示,不扣分。"""
    stage = grammar.STAGE_MAP.get(payload.stage_id)
    if stage is None or stage["kind"] != "passage":
        raise HTTPException(404, "unknown_stage")
    items = stage["items"]
    if len(payload.answers) != len(items):
        raise HTTPException(400, "wrong_answer_count")

    results, entries, wrong = [], [], []
    for item, answer in zip(items, payload.answers):
        correct = grammar.is_correct(item["id"], answer)
        results.append(GrammarBlankResult(
            item_id=item["id"], correct=correct, expected=item["answer"],
        ))
        entries.append({
            "item_id": item["id"], "stage_id": stage["id"], "mode": "passage",
            "user_answer": answer.strip(), "correct": correct, "perfect": False,
            "pred_misses": 0, "cat_misses": 0, "elapsed_ms": None,
        })
        if not correct:
            wrong.append(item["id"])
    db.record_grammar_answers(entries, book_add=wrong, book_remove=[])

    total = len(items)
    n_correct = total - len(wrong)
    passed = len(wrong) <= stage["max_wrong"]
    db.record_grammar_stage(stage["id"], correct=n_correct, total=total, passed=passed)
    state = _record_grammar_stats(n_correct, total)
    limit = stage["time_limit"]
    return GrammarPassageResult(
        results=results,
        **_settle(*(r.correct for r in results)),
        correct_count=n_correct,
        total=total,
        passed=passed,
        max_wrong=stage["max_wrong"],
        time_limit=limit,
        over_time=bool(limit) and payload.elapsed_ms > limit * 1000,
        book_count=len(db.get_grammar_book()),
        today_done=state["today_done"],
        daily_target_reached=state["today_done"] >= DAILY_TARGET,
        next_stage_id=grammar.next_stage_id(stage["id"]) if passed else None,
    )


@router.post("/grammar/unlock-all", response_model=GrammarProgress)
def set_grammar_unlock_all(payload: GrammarUnlockAllRequest) -> GrammarProgress:
    """家长开关:全部解锁 / 恢复按顺序解锁。已有的过关记录不受影响。"""
    db.set_grammar_unlock_all(payload.enabled)
    return _grammar_progress()


# ============== 英语阅读闯关 (yue-du) ==============

@router.get("/reading/bank", response_model=ReadingBank)
def get_reading_bank() -> ReadingBank:
    """短文 + 题目 + 关卡定义。内容固定,前端进游戏时拉一次。"""
    return ReadingBank(**reading.bank())


@router.get("/reading/progress", response_model=ReadingProgress)
def get_reading_progress() -> ReadingProgress:
    """每关的最好成绩和是否过关。阅读闯关的关卡都不上锁。"""
    records = db.get_reading_progress()
    stages = {}
    for st in reading.STAGES:
        r = records.get(st["id"])
        stages[st["id"]] = ReadingStageProgress(
            attempted=r is not None,
            best=r["best"] if r else 0,
            total=len(st["questions"]),
            passed=bool(r and r["passed"]),
        )
    return ReadingProgress(
        stages=stages,
        passed_count=sum(1 for s in stages.values() if s.passed),
    )


@router.post("/reading/answer", response_model=ReadingAnswerResult)
def submit_reading_answer(payload: ReadingAnswerSubmit) -> ReadingAnswerResult:
    """第二步选答案:判对错、记录。和三步闯关一样不发金币,只算进今日题数。"""
    q = reading.QUESTIONS.get(payload.question_id)
    if q is None:
        raise HTTPException(404, "unknown_question")

    correct = reading.is_correct(q["id"], payload.choice)
    perfect = correct and payload.clue_misses == 0
    db.record_reading_answer(
        question_id=q["id"], stage_id=q["stage_id"], mode=payload.mode,
        choice=payload.choice.upper(), correct=correct, perfect=perfect,
        clue_misses=payload.clue_misses, elapsed_ms=payload.elapsed_ms,
    )
    db.update_player_state(correct_delta=int(correct), answered_delta=1)
    state = db.get_player_state()
    return ReadingAnswerResult(
        correct=correct,
        expected=q["answer"],
        perfect=perfect,
        **_settle(correct),
        today_done=state["today_done"],
        daily_target_reached=state["today_done"] >= DAILY_TARGET,
    )


@router.post("/reading/stage", response_model=ReadingStageResult)
def finish_reading_stage(payload: ReadingStageFinish) -> ReadingStageResult:
    """做完一整关:按错的个数判过关,记最好成绩。"""
    stage = reading.STAGE_MAP.get(payload.stage_id)
    if stage is None:
        raise HTTPException(404, "unknown_stage")
    total = len(stage["questions"])
    if payload.correct_count > total:
        raise HTTPException(400, "too_many_correct")
    passed = total - payload.correct_count <= stage["max_wrong"]
    rec = db.record_reading_stage(
        stage["id"], correct=payload.correct_count, total=total, passed=passed,
    )
    return ReadingStageResult(
        passed=passed,
        max_wrong=stage["max_wrong"],
        best=rec["best"],
        total=total,
        next_stage_id=reading.next_stage_id(stage["id"]) if passed else None,
    )


# ============== 蛋糕保卫战 (ta-fang) ==============

@router.get("/ta-fang/bank", response_model=TaFangBank)
def get_ta_fang_bank() -> TaFangBank:
    """塔防的英语题。填空题判分用 POST /api/grammar/answer (mode='tafang'),加法用 POST /api/answer。"""
    return TaFangBank(items=ta_fang.ITEMS)


@router.post("/ta-fang/answer", response_model=TaFangAnswerResult)
def submit_ta_fang_answer(payload: TaFangAnswerSubmit) -> TaFangAnswerResult:
    """猜词义、读关键句:判对错、记录。不发金币,不进错题本。补词组、仿写整句也走这里。

    蛋糕保卫战和海底钓鱼 (diao-yu) 共用,mode 记下是哪个游戏。
    """
    if payload.item_id not in ta_fang.EXTRA:
        raise HTTPException(404, "unknown_item")
    correct = ta_fang.is_correct(payload.item_id, payload.user_answer)
    db.record_grammar_answers(
        [{
            "item_id": payload.item_id, "stage_id": payload.item_id.split("-")[0], "mode": payload.mode,
            "user_answer": payload.user_answer.strip(), "correct": correct,
            "perfect": correct and not payload.helped, "pred_misses": 0,
            "cat_misses": int(payload.helped), "elapsed_ms": payload.elapsed_ms,
        }],
        book_add=[],
        book_remove=[],
    )
    state = _record_grammar_stats(int(correct), 1)
    return TaFangAnswerResult(
        correct=correct,
        right_words=ta_fang.right_words(payload.item_id, payload.user_answer),
        **({} if payload.typed and not correct else _settle(correct)),  # 自己打整句,对的写法多,怕冤枉,打错不扣
        today_done=state["today_done"],
    )


@router.get("/ta-fang/cheng-chu", response_model=ChengChuBank)
def get_cheng_chu_bank() -> ChengChuBank:
    """塔防的乘除法题。"""
    return ChengChuBank(items=cheng_chu.ITEMS)


@router.post("/ta-fang/cheng-chu", response_model=ChengChuResult)
def submit_cheng_chu_answer(payload: ChengChuSubmit) -> ChengChuResult:
    """一道乘除法题 (塔防和海底钓鱼共用)。和加法一样发金币、算连击。"""
    item = cheng_chu.BY_ID.get(payload.item_id)
    if item is None:
        raise HTTPException(404, "unknown_item")
    correct = cheng_chu.is_correct(payload.item_id, payload.user_answer)
    db.log_item_answer(
        "cheng_chu_answers", item_id=payload.item_id, kind=item["kind"], user_answer=payload.user_answer.strip(),
        correct=correct, elapsed_ms=payload.elapsed_ms, used_hint=payload.used_hint,
    )
    return ChengChuResult(**_score_math(
        correct, payload.current_combo, payload.elapsed_ms, payload.used_hint))


# ============== 海底钓鱼 (diao-yu) 的去绝对值 ==============

@router.get("/diao-yu/abs", response_model=AbsBank)
def get_abs_bank() -> AbsBank:
    return AbsBank(items=jue_dui_zhi.ITEMS)


@router.post("/diao-yu/abs", response_model=ChengChuResult)
def submit_abs_answer(payload: AbsSubmit) -> ChengChuResult:
    """一条鱼背的答案。解方程有两个解,一条一条交,是其中一个就算对。发金币、算连击和加法一样。"""
    item = jue_dui_zhi.BY_ID.get(payload.item_id)
    if item is None:
        raise HTTPException(404, "unknown_item")
    correct = jue_dui_zhi.is_correct(payload.item_id, payload.user_answer)
    db.log_item_answer(
        "jue_dui_zhi_answers", item_id=payload.item_id, kind=item["kind"], user_answer=payload.user_answer.strip(),
        correct=correct, elapsed_ms=payload.elapsed_ms, used_hint=payload.used_hint,
    )
    return ChengChuResult(**_score_math(
        correct, payload.current_combo, payload.elapsed_ms, payload.used_hint))


# ============== 海底钓鱼 (diao-yu) 的图鉴 ==============

@router.get("/diao-yu/album", response_model=FishAlbum)
def get_fish_album() -> FishAlbum:
    return FishAlbum(caught=db.get_fish_album())


@router.post("/diao-yu/catch", response_model=FishCatchResult)
def catch_fish(payload: FishCatch) -> FishCatchResult:
    """鱼拉上船后记进图鉴。只是收集,不算答题,也不发金币;给宝石,在鱼竿商城里用。"""
    if payload.kind not in diao_yu.FISH_KINDS:
        raise HTTPException(404, "unknown_fish")
    if payload.kind in diao_yu.ROD_FISH:
        rod, level = diao_yu.ROD_FISH[payload.kind]
        if db.get_rod_shop()["levels"].get(rod, 0) < level:
            raise HTTPException(400, "need_better_rod")
    count = db.add_fish(payload.kind, payload.count)
    return FishCatchResult(kind=payload.kind, count=count, is_new=count == payload.count,
                           gems_earned=diao_yu.gems_for(payload.kind, payload.count))


# ============== 海底钓鱼 (diao-yu) 的鱼竿商城 ==============

def _rod_shop(change, *args) -> RodShop:
    try:
        state = change(*args)
    except db.RodError as e:
        raise HTTPException(400, e.reason)
    return RodShop(**state, rods=diao_yu.RODS, upgrade_gems=diao_yu.UPGRADE_GEMS, level_speed=diao_yu.LEVEL_SPEED)


def _known_rod(kind: str) -> str:
    if kind not in diao_yu.RODS:
        raise HTTPException(404, "unknown_rod")
    return kind


@router.get("/diao-yu/rods", response_model=RodShop)
def get_rods() -> RodShop:
    return _rod_shop(db.get_rod_shop)


@router.post("/diao-yu/rods/buy", response_model=RodShop)
def buy_rod(payload: RodRequest) -> RodShop:
    return _rod_shop(db.buy_rod, _known_rod(payload.kind))


@router.post("/diao-yu/rods/upgrade", response_model=RodShop)
def upgrade_rod(payload: RodUpgradeRequest) -> RodShop:
    return _rod_shop(db.upgrade_rod, _known_rod(payload.kind), payload.level)


@router.post("/diao-yu/rods/equip", response_model=RodShop)
def equip_rod(payload: RodRequest) -> RodShop:
    return _rod_shop(db.equip_rod, _known_rod(payload.kind))
