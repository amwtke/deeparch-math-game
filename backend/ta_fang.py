"""蛋糕保卫战 (ta-fang) 的英语题:三步闯关的单句题 + 每题两个干扰词。

句子、答案、提示、解析都用 grammar.py 里的,这里只写干扰词 (怪物背的错词)。
判分走 POST /api/grammar/answer (mode='tafang'),答错会进三步闯关的错题本。
grammar.py 加了新的单句题,在 _WRONG 里补上两个干扰词就会出现在塔防里
(tests/test_ta_fang_api.py 会检查有没有漏)。

Unit 7 玩法还有几种题只在塔防里有 (_WORDS 猜词义、_READS 读关键句、_PHRASES 补词组、_COPIES 仿写整句),
走 POST /api/ta-fang/answer 判分,不进错题本 (错题本只认三步闯关的题)。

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
    "U7A": [("surprised", "surprising"), ("surprising", "surprise"), ("surprised", "surprise"),
            ("surprised", "surprises"), ("surprised", "surprising"), ("surprise", "surprises"),
            ("celebration", "celebrates"), ("celebrate", "celebrates"),
            ("celebrate", "celebrates"), ("celebrate", "celebrating")],
    "U7B": [("one", "ones"), ("twelve", "twelveth"), ("twelfth", "tweleve"), ("five", "fiveth"),
            ("nine", "nineth"), ("two", "twoth"), ("three", "threeth"), ("eighty", "eightyth"),
            ("in", "at"), ("on", "at")],
    "U7C": [("buy", "buying"), ("have", "to have"), ("bring", "brings"), ("to have", "having"),
            ("at", "in"), ("at", "of"), ("on", "at"), ("on", "at"), ("leaves", "leaving"),
            ("is", "am")],
    "U7D": [("sale", "prize"), ("sell", "sells"), ("sale", "sell"), ("only", "one"),
            ("gift", "wish"), ("celebrate", "hop"), ("celebrete", "celebrat"),
            ("country", "lesson"), ("price", "part"), ("woman", "womans")],
    "U7E": [("Where", "Who"), ("How many", "How old"), ("How much", "How many"),
            ("When", "Who"), ("How much", "How old"), ("When", "Who"), ("Where", "When")],
}

# 孩子在练习卷上错过的考点 (surprise、celebrate、序数词、日期前的 on、易混词)。
# 塔防的 Unit 7 玩法里,这些题一轮出两次,其余的出一次。
_FOCUS: dict[str, set[int]] = {
    "U7A": set(range(10)),
    "U7B": set(range(9)),
    "U7C": {4},
    "U7D": {3, 4, 5, 6, 7},
}


# 猜词义: (句子, 对的意思, 两个错的意思, 提示, 解析, 是不是练习卷上错过的)。[[ ]] 是要猜的词。
_WORDS: list[tuple[str, str, tuple[str, str], str, str, bool]] = [
    ("We have a birthday [[celebration]] at home every year.", "庆祝活动", ("生日礼物", "生日蛋糕"),
     "每年在家里办的是什么？", "celebration 是名词“庆祝活动”，动词是 celebrate。", True),
    ("Many people eat dumplings to [[celebrate]] the New Year.", "庆祝", ("忘记", "开始"),
     "过新年吃饺子，是为了做什么？", "celebrate 是动词“庆祝”。", True),
    ("The party is a big [[surprise]] for Grandma.", "惊喜", ("奖品", "问题"),
     "奶奶事先不知道有派对。", "surprise 作名词是“惊喜”。", True),
    ("She opens the box and looks [[surprised]].", "感到吃惊的", ("令人吃惊的", "感到生气的"),
     "说的是她自己的感受。", "surprised 说人的感受；surprising 才是“令人吃惊的”。", True),
    ("It is a [[meaningful]] day for our family.", "有意义的", ("很普通的", "很忙的"),
     "词里面有 meaning，“意义”。", "meaning 是“意义”，meaningful 是“有意义的”。", False),
    ("Noodles are a [[symbol]] of long life.", "象征", ("开头", "声音"),
     "面条长长的，让人想到长寿。", "a symbol of 是“……的象征”。", False),
    ("Everyone [[prepares]] food for the party.", "准备", ("吃光", "忘记"),
     "派对开始前，大家要做什么？", "prepare 是“准备”。", False),
    ("We want to [[mark]] this special day with a photo.", "纪念", ("打分", "弄脏"),
     "为特别的日子拍照，是为了什么？", "mark 作动词有好几个意思，后面跟特别的日子，是“纪念”。", False),
    ("My teacher gave me a high [[mark]] for my story.", "分数", ("记号", "纪念"),
     "老师给作文打的是什么？", "mark 作名词，这里是“分数”。a high mark 是“高分”。", False),
    ("My birthday [[falls on]] a Sunday this year.", "正好在", ("掉下来", "改到"),
     "生日和星期日是同一天。", "fall 本来是“落下”，fall on 加日子是“正好在那天”。", False),
    ("Tom can't find the answer and feels [[puzzled]].", "困惑的", ("兴奋的", "满意的"),
     "找不到答案，会有什么感受？", "puzzled 是“困惑的”。前半句就是线索。", False),
    ("She loves gifts, so she waits [[eagerly]] for her birthday.", "热切地", ("安静地", "难过地"),
     "很喜欢礼物，会怎样等生日？", "eagerly 是“热切地、渴望地”。前半句就是线索。", False),
    ("Eating mooncakes on that day is an old [[tradition]].", "传统", ("考试", "梦想"),
     "很久以来，大家都这样做。", "tradition 是“传统”。", False),
    ("A cake and a card are 50 yuan [[in total]].", "一共", ("每个", "便宜"),
     "两样东西加起来 50 元。", "in total 是“一共”。", False),
    ("Take your [[own]] bag to the shop. Don't buy one.", "自己的", ("新的", "最大的"),
     "不用买，说明家里已经有了。", "your own 是“你自己的”。后一句就是线索。", True),
    ("It is late, and Mum [[grows]] worried.", "变得", ("种植", "长高"),
     "后面的 worried 是“担心的”。", "grow 后面跟形容词，是“渐渐变得”。", False),
]

# 读关键句: (句子, 问题, 答案, 两个错的, 解析, 是不是练习卷上错过的题型)。
# [[ ]] 是线索,点错或点"帮帮我"以后才标黄。句子是照着练习卷的阅读题改写的。
_READS: list[tuple[str, str, str, tuple[str, str], str, bool]] = [
    ("Read about [[three special days]]: Tree Day, Book Day and Kindness Day.",
     "这段话在报纸的哪一版？", "FESTIVAL", ("PEOPLE", "TRAVEL"),
     "三个都是节日，所以在 FESTIVAL“节日”版。", True),
    ("On Word Day, you can [[learn some new words]] or play a word game.",
     "Word Day 想让我们做什么？", "多学新词", ("买新词典", "写一本书"),
     "learn some new words 是“学一些新词”。选项要和原文的意思一样。", True),
    ("[[Make a card]] on Mother's Day. [[Plant a tree]] on Tree Day.",
     "两句话都在说什么？", "怎么过节", ("怎么交朋友", "怎么省钱"),
     "找共同点：每句都是“在某个节日做什么”。", True),
    ("Help your neighbours: [[walk their dogs]] or water their plants.",
     "可以帮邻居做什么？", "遛狗", ("买狗", "送花"),
     "walk their dogs 是“遛狗”；water their plants 是“浇花”，不是送花。", False),
    ("This day [[celebrates the birth of a writer]]. He was born on 16th October.",
     "这一天是为了纪念什么？", "作家的生日", ("一本新书", "一次比赛"),
     "the birth of a writer 是“一位作家的出生”。", True),
    ("[[Be kind to others]] on this day. Say hello and help someone.",
     "哪个标题最合适？", "Kindness Day", ("Art Day", "Sports Day"),
     "be kind 是“友善”，它的名词是 kindness。", False),
    ("Amy gives Lucy a doll every year. [[Lucy calls her Mum]].",
     "Amy 是谁？", "Lucy 的妈妈", ("Lucy 的女儿", "Lucy 的老师"),
     "her 指 Amy，Lucy 叫她 Mum。", False),
    ("Grandma [[never had a doll as a child]], so she gives me one every year.",
     "奶奶为什么总送娃娃？", "她小时候没有", ("娃娃很便宜", "我想要娃娃"),
     "so 的前面是原因：她小时候从来没有过娃娃。", False),
    ("[[My birthday is on 9th March]], so March is special to me.",
     "三月为什么特别？", "生日在三月", ("天气很好", "学校放假"),
     "so 的前面是原因：生日在三月九日。", False),
    ("My parents make ice cream for my birthday. It [[shows their love]].",
     "冰淇淋代表什么？", "父母的爱", ("夏天来了", "考得很好"),
     "It 指做冰淇淋这件事，shows their love 是“表达他们的爱”。", False),
    ("The cake was [[60 yuan]]. Today it is only [[40 yuan]].",
     "今天买，能省多少钱？", "20 元", ("40 元", "60 元"),
     "原来 60 元，今天 40 元，省 20 元。", False),
    ("In Chinese, “fish” [[sounds like “having more”]], so we eat fish at New Year.",
     "过年为什么吃鱼？", "读音吉利", ("鱼很便宜", "鱼长得快"),
     "sounds like 是“听起来像”：“鱼”和“余”读音一样。", False),
]
_READ_CLUE = "看黄色的地方。"

# 仿写第一步,补词组: (句子, 中文, 对的词组, 两个错的, 提示, 解析)。
_PHRASES: list[tuple[str, str, str, tuple[str, str], str, str]] = [
    ("Mooncakes are {} family love.", "月饼象征着家人的爱。", "a symbol of", ("a symbol", "symbol of"),
     "前面要有 a，后面要有 of。", "be a symbol of 是“象征着……”，a 和 of 都不能少。"),
    ("My father {} dinner for us on that day.", "那天爸爸为我们准备晚饭。", "prepares",
     ("prepare", "preparing"), "主语是 My father，一个人。", "prepare sth. for sb. 是“为某人准备某物”，单数主语加 s。"),
    ("We can do many things. {}, we can wash the dishes.", "比如，我们可以洗碗。", "For example",
     ("In fact", "At last"), "后面举了一个例子。", "for example 是“比如”；in fact 是“事实上”，at last 是“最后”。"),
    ("I {} visit my grandparents on my birthday.", "生日那天我想去看爷爷奶奶。", "would like to",
     ("would like", "like would"), "后面是动词 visit，要有 to。", "would like to do sth. 是“想要做某事”。"),
    ("We have much fun {} the day together.", "我们一起过这一天，很开心。", "spending",
     ("spend", "spends"), "have fun 后面的动词要变一变。", "have fun doing sth. 是“开心地做某事”。"),
    ("My birthday {} 9th May.", "我的生日是五月九日。", "falls on", ("falls in", "fall on"),
     "具体的一天用哪个小词？", "fall on 加日期，是“在某一天”；主语单数，用 falls。"),
]

# 仿写第二、三步,写整句: (佳句, 要写的中文, 按顺序的词块, 多余的词块, 解析, 也算对的写法)。
# 佳句里的 [[ ]] 是要学着用的词组。"也算对"主要给自己打字的时候用,大小写和标点不用管。
_COPIES: list[tuple[str, str, list[str], str, str, list[str]]] = [
    ("It is [[a symbol of]] my parents' love.", "蛋糕上的蜡烛象征着美好的祝愿。",
     ["The candles on the cake", "are", "a symbol of", "good wishes"], "is",
     "主语是 The candles，复数，用 are。",
     ["Candles on the cake are a symbol of good wishes", "The candles on the cake are the symbol of good wishes"]),
    ("Every year, they [[prepare]] ice cream [[for]] me.", "我妈妈每天为我们准备美味的食物。",
     ["My mother", "prepares", "delicious food", "for us", "every day"], "prepare",
     "主语 My mother 是单数，用 prepares。prepare sth. for sb. 是“为某人准备某物”。",
     ["Every day my mother prepares delicious food for us"]),
    ("[[For example]], my favourite gift is the teddy bear.", "比如，我们可以帮他们打扫房间。",
     ["For example,", "we", "can help", "them", "clean the rooms"], "they",
     "help 后面用 them，不用 they。help sb. do sth. 是“帮某人做某事”。",
     ["For example we can help them to clean the rooms", "For example we can help them clean the room",
      "For example we can help them to clean the room", "For example we can help them clean rooms",
      "For example we can help them clean their rooms", "For example we can help them clean their room"]),
    ("My birthday [[falls on]] 9th June.", "今年她的生日正好在星期日。",
     ["Her birthday", "falls on", "a Sunday", "this year"], "fall on",
     "主语 Her birthday 是单数，用 falls on。",
     ["This year her birthday falls on a Sunday", "Her birthday falls on Sunday this year",
      "This year her birthday falls on Sunday"]),
    ("We [[would like to]] go to the park on my birthday.", "他们想在我生日那天做一个蛋糕。",
     ["They", "would like to", "make a cake", "on my birthday"], "making a cake",
     "would like to 后面用动词原形 make。",
     ["On my birthday they would like to make a cake", "They'd like to make a cake on my birthday"]),
    ("I [[have much fun spending]] the day with my parents.", "我们和老师一起玩游戏，很开心。",
     ["We", "have much fun", "playing games", "with our teacher"], "play games",
     "have fun 后面用 doing：playing games。",
     ["We have fun playing games with our teacher", "We have a lot of fun playing games with our teacher"]),
    ("It's really [[a meaningful day for]] me.", "对我们来说，这真是有意义的一天。",
     ["It is", "really", "a meaningful day", "for us"], "for we",
     "for 后面用 us，不用 we。",
     ["It is a really meaningful day for us", "For us it is really a meaningful day",
      "This is really a meaningful day for us"]),
    ("[[First]], I have cake, [[then]] I open my gifts.", "首先我们唱一首歌，然后我们切蛋糕。",
     ["First,", "we sing a song,", "and then", "we cut the cake"], "we cuts the cake",
     "主语是 we，动词用原形 cut。",
     ["First we sing a song then we cut the cake"]),
    ("[[How much is]] this cake?", "这些气球一共多少钱？",
     ["How much", "are", "these balloons", "in total?"], "is",
     "these balloons 是复数，用 are。in total 是“一共”。", []),
    ("I want to [[buy something special for]] my dad.", "她想给奶奶买些特别的东西。",
     ["She", "wants to buy", "something special", "for her grandma"], "special something",
     "形容词要放在 something 的后面：something special。",
     ["She wants to buy her grandma something special"]),
]
_COPY_CLUE = "先找“谁”，再找“做什么”或“是什么”。"


def _extra() -> list[dict[str, Any]]:
    words = [{"id": f"U7W-{i}", "sentence": s, "ask": "黄色的词是什么意思？", "answer": a, "wrong": w,
              "clue": clue, "why": why, "focus": focus}
             for i, (s, a, w, clue, why, focus) in enumerate(_WORDS)]
    reads = [{"id": f"U7R-{i}", "sentence": s, "ask": ask, "answer": a, "wrong": w,
              "clue": _READ_CLUE, "why": why, "focus": focus}
             for i, (s, ask, a, w, why, focus) in enumerate(_READS)]
    phrases = [{"id": f"U7P-{i}", "sentence": s, "ask": zh, "answer": a, "wrong": w,
                "clue": clue, "why": why, "focus": False}
               for i, (s, zh, a, w, clue, why) in enumerate(_PHRASES)]
    copies = [{"id": f"U7S-{i}", "sentence": model, "ask": zh, "answer": " ".join(chunks), "wrong": (),
               "chunks": sorted([*chunks, extra]), "also": also,
               "clue": _COPY_CLUE, "why": why, "focus": False}
              for i, (model, zh, chunks, extra, why, also) in enumerate(_COPIES)]
    return words + reads + phrases + copies


EXTRA = {i["id"]: i for i in _extra()}


def is_correct(item_id: str, user_answer: str) -> bool:
    """只在塔防里有的题的判分。填空题的判分在 grammar.py。"""
    item = EXTRA[item_id]
    if "chunks" in item:
        return _plain(user_answer) in [_plain(a) for a in (item["answer"], *item["also"])]
    return grammar.normalize(user_answer) == grammar.normalize(item["answer"])


_SAME = {"it's": "it is", "they'd": "they would", "mum": "mother", "mom": "mother",
         "grandmother": "grandma", "math": "maths"}


def _plain(text: str) -> list[str]:
    """整句只比单词:大小写、标点不管,mum 和 mother 这样的算一样。"""
    words = re.sub(r"[^a-z0-9' ]", " ", grammar.normalize(text)).split()
    return " ".join(_SAME.get(w, w) for w in words).split()


def right_words(item_id: str, user_answer: str) -> int:
    """整句从头数,连着对了几个词 (答错时告诉孩子从哪里开始改)。"""
    item, mine, best = EXTRA[item_id], _plain(user_answer), 0
    for answer in (item["answer"], *item.get("also", ())):
        n = 0
        for x, y in zip(mine, _plain(answer)):
            if x != y:
                break
            n += 1
        best = max(best, n)
    return best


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
                "focus": int(item["id"].rsplit("-", 1)[1]) in _FOCUS.get(stage_id, ()),
            })
    for e in EXTRA.values():
        out.append({
            "id": e["id"], "sentence": e["sentence"], "ask": e["ask"],
            "choices": [] if "chunks" in e else sorted([e["answer"], *e["wrong"]]),
            "chunks": e.get("chunks", []),
            "clue": e["clue"], "why": e["why"], "focus": e["focus"],
        })
    return out


ITEMS = _build()


def spoken_sentences() -> dict[str, str]:
    """每道题填好答案的整句 (去掉括号里的提示词和 [[ ]])。录音按这个读,见 tools/make_ta_fang_voice.py。"""
    out = {}
    for i in ITEMS:
        text = re.sub(r" *\([^)]*\)|\[\[|\]\]", "", i["sentence"])
        answer = (EXTRA.get(i["id"]) or grammar.ITEMS.get(i["id"]))["answer"]
        if i.get("chunks"):
            out[i["id"]] = answer if answer.endswith("?") else answer + "."
        else:
            out[i["id"]] = text.replace("{}", answer)
    return out
