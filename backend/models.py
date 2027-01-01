"""请求/响应的 Pydantic 模型。

保持窄而清晰。前端代码也会拿这些字段名做事,改名要同步改前端。
"""
from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, Field


class AnswerSubmit(BaseModel):
    """前端提交一道题的答案。"""
    a: int = Field(..., ge=0, le=99)
    b: int = Field(..., ge=0, le=99)
    user_answer: int = Field(..., ge=0, le=999)
    elapsed_ms: int = Field(..., ge=0)
    used_hint: bool = False
    current_combo: int = Field(..., ge=0)


class WrongLoss(BaseModel):
    """答错扣掉的金币和宝石,所有判题结果都带着。前端统一在 platform.js 的 showLoss() 里显示。"""
    coins_lost: int = 0
    gems_lost: int = 0
    loss_doubled: bool = False  # 连着错两道以上,加倍扣了


class AnswerResult(WrongLoss):
    """后端判定结果 + 增量更新后的状态。"""
    correct: bool
    expected: int
    coins_earned: int
    new_combo: int
    new_badges: list[str]
    today_done: int
    daily_target_reached: bool


class PlayerState(BaseModel):
    """完整玩家状态,前端启动/返主菜单时拉取。"""
    total_coins: int
    total_correct: int
    total_answered: int
    best_combo: int
    badges: dict[str, bool]
    today_done: int
    today_correct: int
    days_played: int
    today_date: str
    owned_cosmetics: list[str]
    equipped_cosmetics: dict[str, str | None]


class DailyStat(BaseModel):
    date: str
    done: int
    correct: int
    accuracy: int


class WrongQuestion(BaseModel):
    a: int
    b: int
    answer: int
    wrong_count: int


class StatsResponse(BaseModel):
    daily: list[DailyStat]
    wrong_top: list[WrongQuestion]
    total_questions: int
    total_correct: int
    avg_seconds: float
    hints_used: int
    overall_accuracy: int


class DecomposeAnswerSubmit(BaseModel):
    """分解游戏提交一道题的答案。

    question_type:
      'observe'   - 看演示题,无需答案,后端永远判对
      'decompose' - 敲完填十位/个位,要 user_tens 和 user_ones
      'compose'   - 看图填完整两位数,要 user_number
    """
    number: int = Field(..., ge=10, le=99)
    question_type: str = Field(..., pattern="^(observe|decompose|compose)$")
    user_tens: int | None = Field(None, ge=0, le=9)
    user_ones: int | None = Field(None, ge=0, le=9)
    user_number: int | None = Field(None, ge=0, le=99)
    elapsed_ms: int = Field(..., ge=0)


class DecomposeAnswerResult(WrongLoss):
    """分解游戏的判定结果 + 增量更新后的状态。"""
    correct: bool
    expected_tens: int      # 总是有,用于前端"答错时演示正确分解"
    expected_ones: int
    coins_earned: int
    new_badges: list[str]
    today_done: int
    daily_target_reached: bool


class EquipCosmeticRequest(BaseModel):
    slot: str = Field(..., pattern="^(head|top|hand|legs)$")
    cosmetic_id: str | None = None


class BuyCosmeticRequest(BaseModel):
    cosmetic_id: str


# ============== 英语三步闯关 (san-bu) ==============

class GrammarCategory(BaseModel):
    key: str
    name: str
    short: str          # 空格上方的小标签,如 "n."
    desc: str


class GrammarItem(BaseModel):
    """题库里的一个空。"""
    id: str             # 如 "1A-0"
    stage_id: str
    sentence: str       # {} 是空格,后面的 (xxx) 是提示词
    predicates: list[str]   # 已有谓语 (小写);空表示空格本身就是谓语
    category: str
    answer: str
    tag: int            # 考点,见 GrammarBank.tags
    clue: str           # 第二步的位置线索
    why: str            # 解析


class GrammarStage(BaseModel):
    id: str
    index: int
    group: str
    name: str
    label: str          # 关卡页按钮上的名字
    kind: str           # "drill" 单句三步 / "passage" 短文
    hints: bool         # 第三步是否给规则提示
    open: bool          # 试卷专练:不参加解锁链,一直开着
    time_limit: int     # 秒,0 = 不限时 (只对短文有意义)
    title: str | None
    paragraphs: list[str]   # 短文原文,{n} 是第 n 个空
    max_wrong: int
    items: list[GrammarItem]


class GrammarGroup(BaseModel):
    name: str
    desc: str


class GlossaryExample(BaseModel):
    en: str             # 例句,[[...]] 里是要看的词
    zh: str             # 中文说明,可以为空


class GlossarySection(BaseModel):
    h: str              # 小标题
    points: list[str]
    examples: list[GlossaryExample]


class GlossaryEntry(BaseModel):
    """一张讲解卡片 (点带 "?" 的词弹出来)。内容在 backend/glossary.py。"""
    title: str
    lead: str
    sections: list[GlossarySection]


class GrammarBank(BaseModel):
    categories: list[GrammarCategory]
    tags: dict[int, str]
    rules: dict[int, str]
    groups: list[GrammarGroup]
    stages: list[GrammarStage]
    glossary: dict[str, GlossaryEntry]  # "pred" / "cat" / "cat:<词性>" / "form" / "tag:<考点>"


class GrammarStageProgress(BaseModel):
    attempted: bool
    best: int
    total: int
    passed: bool
    unlocked: bool


class GrammarProgress(BaseModel):
    stages: dict[str, GrammarStageProgress]
    book: list[str]     # 错题本里的空 id,按加入顺序
    passed_count: int
    unlock_all: bool


class GrammarAnswerSubmit(BaseModel):
    """单句三步里提交第三步的答案。

    mode:
      'drill'  - 正常闯关:做错加入错题本
      'book'   - 错题重练:做对从错题本划掉,做错留着
      'review' - 短文交卷后的三步复盘:不改错题本
    """
    item_id: str = Field(..., max_length=16)
    user_answer: str = Field(..., max_length=60)
    mode: str = Field(..., pattern="^(drill|book|review|tafang|diaoyu)$")
    pred_misses: int = Field(0, ge=0)
    cat_misses: int = Field(0, ge=0)
    elapsed_ms: int = Field(..., ge=0)


class GrammarAnswerResult(WrongLoss):
    correct: bool
    expected: str
    perfect: bool       # 答对,而且前两步也一次做对
    book_count: int
    today_done: int
    daily_target_reached: bool


class GrammarStageFinish(BaseModel):
    """单句关做完一整关后提交成绩。"""
    stage_id: str = Field(..., max_length=8)
    correct_count: int = Field(..., ge=0)


class GrammarStageResult(BaseModel):
    passed: bool
    max_wrong: int
    best: int
    total: int
    next_stage_id: str | None   # 过关后才有


class GrammarPassageSubmit(BaseModel):
    """短文关交卷:按空的顺序给出所有答案,没填的给空串。"""
    stage_id: str = Field(..., max_length=8)
    answers: list[Annotated[str, Field(max_length=60)]] = Field(..., max_length=30)
    elapsed_ms: int = Field(..., ge=0)


class GrammarBlankResult(BaseModel):
    item_id: str
    correct: bool
    expected: str


class GrammarPassageResult(WrongLoss):
    results: list[GrammarBlankResult]
    correct_count: int
    total: int
    passed: bool
    max_wrong: int
    time_limit: int
    over_time: bool
    book_count: int
    today_done: int
    daily_target_reached: bool
    next_stage_id: str | None


class GrammarUnlockAllRequest(BaseModel):
    enabled: bool


# ============== 英语阅读闯关 (yue-du) ==============

class ReadingQuestion(BaseModel):
    """一道题。read 关是四选一的阅读题,gap 关是七选五的一个空。"""
    id: str             # 如 "R5A-0"
    stage_id: str
    stem: str           # 题干 (gap 关为空串)
    options: list[str]  # 四个选项 (gap 关为空,选项在关卡的 options 里)
    answer: str         # 正确选项的字母
    skill: str          # 考点,见 ReadingBank.skills
    evidence: list[int] # read: 证据句的编号 (全文句子从 0 数)
    links: list[str]    # gap: 空格所在段落里的关联词 (小写)
    hint: str           # 第一步点错时的提示
    why: str            # 解析


class ReadingStage(BaseModel):
    id: str
    index: int
    group: str
    name: str
    kind: str           # "read" 阅读理解 / "gap" 七选五
    title: str | None
    paragraphs: list[list[str]]  # 每段一个句子列表;gap 关里 "{n}" 是第 n 个空
    options: list[str]  # gap: 七个备选句子,依次是 A~G
    max_wrong: int
    questions: list[ReadingQuestion]


class ReadingBank(BaseModel):
    skills: dict[str, str]
    groups: list[GrammarGroup]
    stages: list[ReadingStage]
    glossary: dict[str, GlossaryEntry]  # "clue:read" / "clue:gap" / "skill:<考点>"


class ReadingStageProgress(BaseModel):
    attempted: bool
    best: int
    total: int
    passed: bool


class ReadingProgress(BaseModel):
    stages: dict[str, ReadingStageProgress]
    passed_count: int


class ReadingAnswerSubmit(BaseModel):
    """提交第二步选的答案。mode: 'stage' 正常闯关 / 'redo' 结算页的错题重做。"""
    question_id: str = Field(..., max_length=16)
    choice: str = Field(..., pattern="^[A-Ga-g]$")
    mode: str = Field(..., pattern="^(stage|redo)$")
    clue_misses: int = Field(0, ge=0)
    elapsed_ms: int = Field(..., ge=0)


class ReadingAnswerResult(WrongLoss):
    correct: bool
    expected: str       # 正确选项的字母
    perfect: bool       # 答对,而且第一步找线索也一次做对
    today_done: int
    daily_target_reached: bool


class ReadingStageFinish(BaseModel):
    stage_id: str = Field(..., max_length=8)
    correct_count: int = Field(..., ge=0)


class ReadingStageResult(BaseModel):
    passed: bool
    max_wrong: int
    best: int
    total: int
    next_stage_id: str | None   # 过关后才有


# ============== 蛋糕保卫战 (ta-fang) ==============

class TaFangItem(BaseModel):
    """塔防里的一道英语题:句子怪身上的句子 + 单词怪背的三个词 (一个对的)。"""
    id: str             # 三步闯关的题号,如 "1C-4"
    sentence: str       # "{}" 是空格;猜词义、读关键句没有空格,[[ ]] 标出要看的地方
    ask: str = ""       # 猜词义、读关键句的问题;填空题没有
    choices: list[str]
    chunks: list[str] = []  # 仿写整句的词块 (有一块多余);有它时 sentence 是佳句,ask 是要写的中文
    clue: str           # 点错后的提示
    why: str            # 点对后的解析
    focus: bool = False # 练习卷上错过的考点,Unit 7 玩法里多出现


class TaFangAnswerSubmit(BaseModel):
    """有 ask 的题的答案:猜词义、读关键句、补词组、仿写整句 (填空题走 /api/grammar/answer)。"""
    item_id: str = Field(..., max_length=16)
    user_answer: str = Field(..., max_length=200)
    helped: bool = False
    typed: bool = False  # 仿写整句时自己打字的
    elapsed_ms: int = Field(..., ge=0)
    mode: str = Field("tafang", pattern="^(tafang|diaoyu)$")  # 哪个游戏里答的


class TaFangAnswerResult(WrongLoss):
    correct: bool
    right_words: int    # 仿写整句:从头连着对了几个词
    today_done: int


class TaFangBank(BaseModel):
    items: list[TaFangItem]


class ChengChuPic(BaseModel):
    """"帮帮我"里画的方块:一份几个、有几份。"""
    per: int
    count: int
    ask: str            # total 问一共几个 / count 问有几份


class ChengChuItem(BaseModel):
    """塔防里的一道乘除法题 (backend/cheng_chu.py)。答案不发给前端。"""
    id: str
    kind: str           # 题型,如 MUL / SELF;前端按题型轮着出
    sets: list[str]     # 出现在哪几个玩法里: mul / div / think
    sentence: str       # "{}" 是空格
    choices: list[str]
    clue: str
    why: str
    level: int          # 1 容易 / 2 / 3 难
    focus: bool         # 试卷上错过的题型,多出现
    pic: ChengChuPic | None


class ChengChuBank(BaseModel):
    items: list[ChengChuItem]


class ChengChuSubmit(BaseModel):
    item_id: str = Field(..., max_length=20)
    user_answer: str = Field(..., max_length=20)
    elapsed_ms: int = Field(..., ge=0)
    used_hint: bool = False
    current_combo: int = Field(..., ge=0)


class ChengChuResult(WrongLoss):
    correct: bool
    coins_earned: int
    new_combo: int
    new_badges: list[str]
    today_done: int
    daily_target_reached: bool


# ============== 海底钓鱼 (diao-yu) ==============

class AbsItem(BaseModel):
    """一道去绝对值的题 (backend/jue_dui_zhi.py)。答案不发给前端。"""
    id: str
    kind: str
    sets: list[str]         # 第几关: abs1 – abs4
    level: int
    sentence: str           # "{}" 是空格
    choices: list[str]
    need: int               # 要钓上来几条才算做完 (解方程是 2)
    ask: str
    clue: str
    why: str
    focus: bool
    chain: str              # 同一个 chain 的题连着出
    step: int               # chain 里的第几步,从 1 开始;0 是单独的题
    marks: list[str]        # "帮帮我"时画在数轴上的字母,从左到右
    center: int | None      # 解方程:船停在数轴上的几
    dist: int               # 离船几格
    axis: bool              # 一开始就画出数轴;不画的要点"帮帮我"


class AbsBank(BaseModel):
    items: list[AbsItem]


class AbsSubmit(BaseModel):
    item_id: str = Field(..., max_length=32)
    user_answer: str = Field(..., max_length=32)
    elapsed_ms: int = Field(..., ge=0)
    used_hint: bool = False
    current_combo: int = Field(..., ge=0)


class FishCatch(BaseModel):
    kind: str = Field(..., max_length=16)
    count: int = Field(1, ge=1, le=50)  # 鱼群里一次能捞好多条


class FishCatchResult(BaseModel):
    kind: str
    count: int      # 这种鱼一共钓到几条
    is_new: bool    # 第一次钓到
    gems_earned: int  # 这次得到几颗宝石


class FishAlbum(BaseModel):
    caught: dict[str, int]  # 没钓到过的鱼不在里面


class RodPrice(BaseModel):
    pay: str        # coins 平台金币 / gems 宝石
    price: int
    speed: float    # 1 级时收线快多少倍


class RodShop(BaseModel):
    coins: int
    gems: int
    equipped: str
    levels: dict[str, int]          # 买到的鱼竿各几级,没买的不在里面
    rods: dict[str, RodPrice]       # 商城里的全部鱼竿
    upgrade_gems: dict[int, int]    # 升到几级要几颗宝石
    level_speed: float              # 每升一级收线再快多少


class RodRequest(BaseModel):
    kind: str = Field(..., max_length=16)


class RodUpgradeRequest(RodRequest):
    level: int = Field(..., ge=2, le=9)  # 想升到几级 (连点两下时第二下会被挡住)


# ============== 账号和登录 ==============

class RegisterRequest(BaseModel):
    """名字和密码合不合规矩在 backend/auth.py 里查,这里只挡住特别长的。"""
    username: str = Field(..., max_length=40)
    password: str = Field(..., max_length=200)
    invite_code: str = Field("", max_length=100)


class LoginRequest(BaseModel):
    username: str = Field(..., max_length=40)
    password: str = Field(..., max_length=200)


class PasswordChangeRequest(BaseModel):
    old_password: str = Field(..., max_length=200)
    new_password: str = Field(..., max_length=200)


class Account(BaseModel):
    username: str


class AuthConfig(BaseModel):
    """登录页要知道的:注册要不要邀请码,页脚写什么备案号。"""
    invite_required: bool
    icp: str = ""
