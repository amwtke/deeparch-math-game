"""讲解卡片:点一下页面上带 "?" 的词 (谓语、词性、形式、线索、考点……),弹出来的那一页。

两个英语游戏共用这一个文件:
  GRAMMAR  三步闯关 (san-bu) —— 随 GET /api/grammar/bank 发给前端
  READING  阅读闯关 (yue-du) —— 随 GET /api/reading/bank 发给前端

每张卡片: {title, lead, sections}。section: {h, points, examples}。
example: {en, zh},en 里用 [[...]] 标出要看的词,前端会标成黄色。

写给初一的孩子看:先说它是什么,再说怎么认,每一条都配例句。

**例句不能和题库里的题一样** —— 孩子做题时随时能打开讲解,例句撞了题就等于把答案亮出来。
换一个人名、换一个词,句型不变就行。tests/test_glossary.py 会校验这一条,
也会校验每个词性、考点都有卡片 (key 的约定见下面两个字典)。
"""
from __future__ import annotations

from typing import Any

Section = dict[str, Any]
Entry = dict[str, Any]


def ex(en: str, zh: str = "") -> dict[str, str]:
    return {"en": en, "zh": zh}


def sec(h: str, points: list[str] | None = None,
        examples: list[dict[str, str]] | None = None) -> Section:
    return {"h": h, "points": points or [], "examples": examples or []}


def entry(title: str, lead: str, *sections: Section) -> Entry:
    return {"title": title, "lead": lead, "sections": list(sections)}


# =====================================================================
# 三步闯关 (san-bu)
# =====================================================================

# ---- 几张卡片共用的小节 (词性卡片和考点卡片讲的是同一件事时,只写一遍) ----

_TO_DO = sec(
    "用 to do",
    ["want、hope、learn、need 的后面：want to join。",
     "want sb. 的后面：want her to join（想让她参加）。",
     "time 的后面：have time to play。",
     "It is + 形容词的后面：It is important to learn。"],
    [ex("They hope [[to win]] the game. (win)", "hope to do sth. 希望做某事。"),
     ex("Mum wants me [[to clean]] my room. (clean)", "want sb. to do sth. 想让某人做某事。"),
     ex("I have no time [[to watch]] TV today. (watch)", "have time to do sth. 有时间做某事。")],
)
_DOING = sec(
    "用 doing",
    ["enjoy、finish 的后面：enjoy playing。",
     "介词 at、for、in、about、of 的后面：good at drawing，Thank you for helping。"],
    [ex("Lucy enjoys [[reading]] storybooks. (read)", "enjoy doing sth. 喜欢做某事。"),
     ex("My sister is good at [[dancing]]. (dance)", "at 是介词，介词后面用 doing。dance 去掉 e 再加 ing。"),
     ex("Thank you for [[coming]] to my party. (come)", "for 是介词，后面用 doing。")],
)
_BARE = sec(
    "用动词原形",
    ["can、must 这些情态动词的后面：can swim。",
     "do、don't 的后面：Do you like …？Don't run。",
     "Let's 的后面：Let's go。"],
    [ex("My little brother can [[ride]] a bike. (ride)", "can 后面用原形，不加 s，不加 to。"),
     ex("Let's [[play]] chess after school. (play)", "let's 后面用原形。")],
)

_ARTICLES = sec(
    "冠词 a、an、the",
    ["a / an：第一次提到的“一个”。后面的词以元音开头就用 an：an interesting book，an apple。",
     "the：特指“那个”；序数词的前面：the second floor；乐器的前面：play the piano。"],
    [ex("There is [[an]] old tree in front of our house.", "old 以元音开头，用 an。"),
     ex("My cousin plays [[the]] guitar very well.", "乐器前面用 the。"),
     ex("Our classroom is on [[the]] third floor.", "序数词 third 前面用 the。")],
)
_COLLOCATIONS = sec(
    "介词和固定搭配",
    ["be good at：擅长。be good with：善于和……相处。be good for：对……有好处。",
     "share … with：和……分享。be interested in：对……感兴趣。",
     "动词加小词，意思会变：get up 起床，put up 张贴，act out 表演，work out 算出，find out 查明。",
     "固定搭配没有道理可讲，见一个记一个。"],
    [ex("My cousin is good [[at]] swimming.", "be good at 擅长。"),
     ex("The nurse is good [[with]] little kids.", "be good with 善于和……相处。"),
     ex("Milk is good [[for]] your teeth.", "be good for 对……有好处。"),
     ex("I often share my snacks [[with]] my sister.", "share sth. with sb."),
     ex("The students act [[out]] a short play at the party.", "act out 表演出来。")],
)

_CONJ_FOUR = sec(
    "四个常用的连词",
    ["and：并列。两件事顺着说下去。",
     "but：转折。前后意思相反。",
     "so：所以。前面是原因，后面是结果。",
     "because：因为。前面是结果，后面是原因。"],
    [ex("I have a cat, [[and]] she has a dog.", "两件事是一个方向，用 and。"),
     ex("The bag is nice, [[but]] it is too small for me.", "好看，却太小：意思相反，用 but。"),
     ex("It is very cold today, [[so]] I wear a warm coat.",
        "天冷是原因，穿外套是结果，用 so。"),
     ex("Lily is late for school [[because]] she misses the bus.",
        "没赶上车是原因，放在后面说，用 because。")],
)
_CONJ_CARE = sec(
    "容易错的地方",
    ["分不清 so 和 because？只看空格后面那句：它是原因就用 because，它是结果就用 so。",
     "so 和 because 不能同时出现在一句话里。",
     "空格前后必须各是一句完整的话（各有主语和谓语）才用连词。"],
)

_PRON_POSS = sec(
    "两种“谁的”",
    ["后面有名词：my、your、his、her、its、our、their。",
     "后面没有名词：mine、yours、his、hers、ours、theirs（等于“我的那个”）。",
     "一对一对地记：I—my—mine，you—your—yours，he—his—his，she—her—hers，"
     "we—our—ours，they—their—theirs。"],
    [ex("That is [[her]] new schoolbag. (she)", "后面有名词 schoolbag，用 her。"),
     ex("Are these keys [[yours]]? (you)", "后面没有名词，yours 等于 your keys。"),
     ex("Your bike is new. [[Mine]] is old. (I)",
        "Mine 后面直接是 is，没有名词，等于 my bike。在句子开头要大写。")],
)
_PRON_IT = sec(
    "it 作形式主语",
    ["句型：It is + 形容词 + to do sth.（做某事是……的）。",
     "怎么认：is 的前面缺主语，没有提示词，后面是“形容词 + to do”。",
     "真正的主语是后面的 to do，it 只是先占个位置。",
     "I think、People think 的后面也一样用 it。"],
    [ex("[[It]] is important to drink water every day.", "每天喝水很重要。句首要大写。"),
     ex("I think [[it]] is hard to get up early in winter.", "I think 后面跟的小句子缺主语，填 it。")],
)

_NUM = sec(
    "“几个”还是“第几”",
    ["说“几个”，用 one、two、three，后面的名词常用复数：three gifts。",
     "说“第几”，用 first、second、third，前面常有 the：the third gift。",
     "前面已经有 my、his、Tom's，就不再用 the：my first class。"],
    [ex("Lucy has [[two]] brothers. (two)", "说“有几个”，用 two。"),
     ex("Turn to the [[second]] page, please. (two)", "说“第几页”，用 second。")],
)
_NUM_SPELL = sec(
    "“第几”怎么写",
    ["一、二、三单独记：first、second、third。",
     "其他的一般加 th：sixth、seventh、tenth。",
     "要小心的：five → fifth，twelve → twelfth，nine → ninth，eight → eighth。",
     "几十：把 y 变成 ie 再加 th：twenty → twentieth。",
     "几十几：只变最后一个词：twenty-one → twenty-first。"],
    [ex("August is the [[eighth]] month. (eight)", "eight 只加 h。"),
     ex("It is Grandma's [[seventieth]] birthday. (seventy)", "y 变 ie，再加 th。")],
)
_WH = sec(
    "看回答，选疑问词",
    ["when 问时间，where 问地方，who 问人，why 问原因，what 问“什么”。",
     "how old 问年龄，how much 问价格，how many 问数量（后面跟复数名词）。",
     "怎么认：先看回答说的是什么，再选疑问词。"],
    [ex("[[When]] is Children's Day? It's on 1st June.", "回答是日期，用 When。"),
     ex("[[How much]] is the red pen? It's 5 yuan.", "回答是价格，用 How much。"),
     ex("[[How many]] books do you have? I have twenty.", "回答是数量，用 How many。"),
     ex("[[Where]] is my schoolbag? It's under the chair.", "回答是地方，用 Where。")],
)

_SV_AGREE = [
    sec("第一步：找主语的中心词",
        ["主语常常很长，先把修饰语划掉，剩下的那个名词就是中心词。",
         "in the photos、of the flowers、under the bed、in our class 都是修饰语。",
         "one of + 复数名词：中心词是 one，算单数。",
         "the number of + 复数名词：中心词是 number，算单数。"],
        [ex("The girl with long hair [[is]] my cousin. (be)", "中心词是 girl，单数，用 is。"),
         ex("The books on the desk [[are]] new. (be)", "中心词是 books，复数，用 are。"),
         ex("One of the boys [[is]] from Canada. (be)", "中心词是 one，用 is。"),
         ex("The number of the teachers [[is]] 30. (be)", "中心词是 number，用 is。")]),
    sec("第二步：按单复数定形式",
        ["be 动词：I 用 am；he、she、it 和单数名词用 is；we、you、they 和复数名词用 are。",
         "行为动词：he、she、it 和单数名词，动词加 s；其余用原形。",
         "加 s 的写法：一般直接加 —— works、likes、sounds；"
         "以 s、x、ch、sh、o 结尾加 es —— watches、goes；have 变 has。"],
        [ex("My aunt [[teaches]] maths in a school. (teach)", "My aunt 是单数；teach 以 ch 结尾，加 es。"),
         ex("The children in the park [[play]] football. (play)", "中心词 children 是复数，用原形。"),
         ex("The song [[sounds]] nice. (sound)", "The song 是单数，加 s。")]),
]

GRAMMAR: dict[str, Entry] = {
    # ------------------------------------------------------------ 第一步
    "pred": entry(
        "谓语",
        "谓语是句子的心脏，它说的是主语“做什么”或者“是什么”。"
        "一个简单的句子里，谓语只有一个。",
        sec("谓语长什么样",
            ["be 动词：am、is、are，否定是 isn't、aren't。",
             "行为动词：like、play、go、have……主语是 he、she、it 这一类时要加 s："
             "likes、plays、goes、has。",
             "can 加动词原形，合起来算谓语：can swim。",
             "don't、doesn't 加动词原形，合起来算谓语：doesn't like。",
             "am、is、are 加 doing，合起来算谓语：are playing。"],
            [ex("Lucy [[is]] my sister.", "is 是谓语：Lucy“是”我的姐姐。"),
             ex("He [[plays]] football every day.", "plays 是谓语：他“踢”足球。"),
             ex("Birds [[can fly]].", "can fly 合起来是谓语。在游戏里点 can 就行。"),
             ex("My dad [[doesn't drink]] coffee.", "doesn't drink 合起来是谓语，点哪个都对。"),
             ex("We [[are having]] lunch now.", "are having 合起来是谓语，点哪个都对。")]),
        sec("怎么找谓语",
            ["先找主语：这句话在说谁、说什么东西？",
             "再问：它怎么了？它是什么？回答这个问题的动词就是谓语。",
             "主语和谓语中间常常夹着修饰语，跳过去再找。"],
            [ex("The girl with long hair [[is]] my cousin.",
                "主语是 The girl；with long hair 只是说明“哪个女孩”，跳过它，谓语是 is。"),
             ex("After school, my friends [[go]] to the library.",
                "主语是 my friends，他们“去”，谓语是 go。")]),
        sec("这些动词不是谓语",
            ["to 后面的动词：want to join 里，谓语是 want，to join 不是。",
             "介词后面的 doing：good at drawing 里，drawing 不是谓语。",
             "enjoy 后面的 doing：enjoys playing 里，谓语是 enjoys。"],
            [ex("They [[hope]] to win the game.", "谓语是 hope；to win 是“希望做的事”。"),
             ex("Lucy [[enjoys]] reading storybooks.", "谓语是 enjoys；reading 不是。"),
             ex("She [[is]] good at dancing.", "谓语是 is；dancing 在介词 at 后面，不是谓语。")]),
        sec("一句话里有两个谓语？",
            ["用 and、but、so、because 连起来的，其实是两个小句子，每个小句子各有一个谓语。",
             "I think 后面还跟着一个小句子，它也有自己的谓语。",
             "在游戏里：点空格所在的那个小句子里的谓语。"],
            [ex("Jack [[is]] ill, so he [[stays]] at home.",
                "so 连着两个小句子：前一句的谓语是 is，后一句的谓语是 stays。"),
             ex("I think the film [[is]] great.",
                "I think 后面的小句子 the film is great，它的谓语是 is。")]),
        sec("找到谓语有什么用",
            ["句子已经有谓语了：空格就不能再填谓语动词，只能填名词、形容词、副词、"
             "to do、doing 这些。",
             "句子里找不到谓语：空格本身就是谓语，要按主语来变形式（is 还是 are，加不加 s）。"],
            [ex("Many ___ (visit) [[come]] to our city every year.",
                "已经有谓语 come，visit 不能再当动词，要变成名词 visitors。"),
             ex("My aunt ___ (teach) maths in a school.",
                "找不到别的动词，空格就是谓语。主语 My aunt 是单数，填 teaches。")]),
    ),

    # ------------------------------------------------------------ 第二步
    "cat": entry(
        "词性",
        "词性就是一个词属于哪一类：名词、形容词、副词、动词……"
        "空格在句子里的位置，决定了它要填哪一类词。所以先看空格的前面和后面，再定词性。",
        sec("问自己三个问题",
            ["句子有谓语了吗？没有 —— 空格就是谓语动词。",
             "空格后面有名词吗？有 —— 多半填形容词、my 这一类代词，或者冠词。",
             "空格前面是什么？a、the、my 后面要名词；行为动词后面常是副词或 to do；"
             "介词后面是名词或 doing。",
             "没有提示词的空，想想代词 it、冠词、介词、连词这些小词。"]),
    ),
    "cat:n": entry(
        "名词",
        "名词是人、东西、地方的名字：teacher、book、park、life。",
        sec("什么位置填名词",
            ["a、an、the 的后面：a bus ___。",
             "my、our、this 的后面，或者形容词的后面：our English ___。",
             "数字和 many、some、different 的后面，这时要用复数：many ___。",
             "谓语的前面，当主语：The two ___ are from our school.",
             "介词的后面。"],
            [ex("Her mother is a [[writer]]. (write)", "a 的后面要名词；write 变成“人”是 writer。"),
             ex("There are many [[players]] on the playground. (play)", "many 后面用复数，别忘了 s。"),
             ex("City [[life]] is busy. (live)",
                "空格在谓语 is 前面，是主语；live 的名词是 life。")]),
        sec("动词怎么变成名词",
            ["表示“做这件事的人”，加 er 或 or：teach → teacher，sing → singer，visit → visitor。",
             "以 e 结尾只加 r：write → writer，drive → driver。",
             "run → runner，要双写 n。",
             "有些要单独记：live → life。"]),
        sec("写完再检查单复数",
            ["前面有 a、an：单数。",
             "前面有 many、two、thirty、different，或者谓语是 are：复数，加 s。"],
            [ex("The three [[dancers]] are my classmates. (dance)", "three 和 are 都说明是复数。")]),
    ),
    "cat:adj": entry(
        "形容词",
        "形容词说人或东西“怎么样”：happy、big、careful、interesting。",
        sec("什么位置填形容词",
            ["名词的前面：a ___ student。",
             "be 动词的后面：is very ___。",
             "look、feel、sound、get 这些系动词的后面：looks ___，sounds ___。"],
            [ex("Kate is a [[helpful]] girl. (help)", "名词 girl 前面，用形容词。"),
             ex("The film is very [[exciting]]. (excite)", "is 后面，说 film 怎么样。"),
             ex("The boy looks [[sad]] today. (sad)",
                "look 是“看起来”，后面用形容词，不用副词 sadly。")]),
        sec("怎么变成形容词",
            ["名词加 y：sun → sunny，health → healthy。",
             "加 ful：care → careful，help → helpful；beauty → beautiful（y 变 i）。",
             "interest、excite、relax、bore：说事物加 ing，说人的感受加 ed。"],
            [ex("Apples are [[healthy]] food. (health)"),
             ex("We are [[excited]] about the school trip. (excite)", "说的是人的感受，用 -ed。")]),
    ),
    "cat:adv": entry(
        "副词",
        "副词说动作“怎么做”：quickly、carefully、well。",
        sec("什么位置填副词",
            ["行为动词的后面，修饰这个动作：runs ___。",
             "句子的末尾，说整件事是怎么做的：does his homework ___。",
             "very 的后面，如果前面是行为动词：sings very ___。"],
            [ex("The bus goes [[slowly]] in the snow. (slow)", "修饰 goes 这个动作。"),
             ex("She writes every word [[carefully]]. (care)", "care 先变 careful，再变 carefully。"),
             ex("He plays the piano very [[well]]. (good)", "good 的副词是 well。")]),
        sec("怎么变成副词",
            ["形容词加 ly：slow → slowly，quick → quickly，beautiful → beautifully。",
             "以 y 结尾，把 y 变成 i 再加 ly：happy → happily。",
             "特殊的要记住：good → well。"]),
        sec("形容词还是副词？",
            ["修饰名词，用形容词；修饰动作，用副词。",
             "be 动词和 look、feel、sound 的后面，用形容词。"],
            [ex("She is a [[careful]] driver.", "修饰名词 driver，用形容词。"),
             ex("She drives [[carefully]].", "修饰动作 drives，用副词。")]),
    ),
    "cat:v": entry(
        "谓语动词",
        "句子里找不到别的谓语时，空格本身就是谓语动词。这时要看主语，决定动词写成什么样。",
        *_SV_AGREE,
    ),
    "cat:nf": entry(
        "to do / doing / 原形",
        "句子已经有谓语了，括号里的提示词又是一个动词 —— 它不能再当谓语，"
        "只能写成 to do、doing，或者保持原形。用哪一种，看空格前面的那个词。",
        _TO_DO, _DOING, _BARE,
    ),
    "cat:pron": entry(
        "代词",
        "代词用来代替名词，免得一直重复：I、my、mine、it。"
        "括号里是 I、you、he、she、we、they，或者句子缺主语又没有提示词，就想到代词。",
        _PRON_POSS, _PRON_IT,
    ),
    "cat:w": entry(
        "冠词或介词",
        "这些都是很短的小词，常常没有提示词。句子不缺主语、也不缺谓语，"
        "读起来却少了点什么 —— 多半是少了一个小词。",
        _ARTICLES, _COLLOCATIONS,
    ),
    "cat:conj": entry(
        "连词",
        "连词把两个小句子连成一句话。空格的前面和后面各是一句完整的话"
        "（各有自己的主语和谓语），中间就要填连词。",
        _CONJ_FOUR, _CONJ_CARE,
    ),

    "cat:num": entry(
        "数词",
        "数词有两种：one、two、three 说“几个”，first、second、third 说“第几”。",
        _NUM, _NUM_SPELL,
    ),
    "cat:wh": entry(
        "疑问词",
        "问句开头的词，告诉别人你想问什么：时间、地方、人，还是价格。",
        _WH,
    ),

    # ------------------------------------------------------------ 第三步
    "form": entry(
        "形式",
        "词性定了，最后一步是把这个词写成正确的样子。先想这个空考的是哪一条规则，再动笔。",
        sec("写完检查三样",
            ["名词：单数还是复数？",
             "谓语动词：要不要加 s？用 is 还是 are？",
             "在句子开头：第一个字母大写了吗？"]),
    ),
    "tag:1": entry(
        "物主代词",
        "my、mine 这一类词表示“谁的”。选哪一个，只看一件事：后面有没有名词。",
        _PRON_POSS,
    ),
    "tag:2": entry(
        "词性转换",
        "括号里的词要换一种词性才能填进去。先定空格要什么词性，再把词变过去。",
        sec("变成名词",
            ["表示“人”，加 er / or：teach → teacher，visit → visitor，report → reporter。",
             "以 e 结尾只加 r：write → writer，drive → driver。run → runner（双写 n）。",
             "要单独记的：live → life，sell → sale，celebrate → celebration。",
             "变完再看单复数：many、two、different 后面加 s。"],
            [ex("My uncle is a taxi [[driver]]. (drive)"),
             ex("Many [[visitors]] come to the zoo on weekends. (visit)", "many 后面用复数。")]),
        sec("变成形容词",
            ["加 y：sun → sunny，health → healthy。",
             "加 ful：care → careful，help → helpful，beauty → beautiful。"],
            [ex("It is [[sunny]] in Sanya now. (sun)"),
             ex("My deskmate is very [[helpful]]. (help)")]),
        sec("变成副词",
            ["加 ly：slow → slowly，quiet → quietly，careful → carefully。",
             "happy → happily（y 变 i）。good → well。"],
            [ex("The children sing [[happily]]. (happy)"),
             ex("Please speak [[quietly]] in the library. (quiet)")]),
        sec("有时候不用变",
            ["提示词本来就是需要的词性，照抄就行。别看到括号就急着加 ly。"],
            [ex("It is a [[slow]] train. (slow)", "修饰名词，要形容词，slow 不用变。"),
             ex("The baby looks [[happy]]. (happy)", "look 后面用形容词，happy 不用变。")]),
    ),
    "tag:3": entry(
        "-ing 和 -ed",
        "interest、excite、relax、bore、surprise 这几个词都有两种形容词。"
        "说事物用 -ing，说人的感受用 -ed。",
        sec("怎么选",
            ["-ing：“让人觉得……的”，说的是事情、东西。",
             "-ed：“感到……的”，说的是人。",
             "It is ___ to do sth.：说的是“做这件事”，用 -ing。",
             "be interested in：对……感兴趣，是固定搭配。"],
            [ex("The film is very [[exciting]]. (excite)", "说的是 film，用 -ing。"),
             ex("Tom is [[interested]] in science. (interest)", "说的是 Tom，用 -ed。"),
             ex("It is [[interesting]] to visit the museum. (interest)", "说的是“参观博物馆”这件事，用 -ing。"),
             ex("We feel [[relaxed]] after the walk. (relax)", "说的是 We 的感受，用 -ed。")]),
        sec("五对词",
            ["interesting 有趣的 —— interested 感兴趣的",
             "exciting 令人激动的 —— excited 激动的",
             "relaxing 令人放松的 —— relaxed 放松的",
             "boring 无聊的 —— bored 觉得无聊的",
             "surprising 让人吃惊的 —— surprised 感到吃惊的",
             "surprise 是名词“惊喜”：give her a surprise，a surprise party。"]),
    ),
    "tag:4": entry(
        "主谓一致",
        "谓语动词要和主语“对上号”：主语是单数还是复数，决定用 is 还是 are，动词加不加 s。",
        *_SV_AGREE,
    ),
    "tag:5": entry(
        "一句一个谓语",
        "一个简单的句子只能有一个谓语。已经有谓语了，后面再出现的动词就要写成 "
        "to do、doing，或者保持原形。用哪一种，看空格前面的那个词。",
        _TO_DO, _DOING, _BARE,
    ),
    "tag:6": entry(
        "it 作形式主语",
        "“做某事是……的”这种句子，英语喜欢用 it 开头，把真正的主语 to do 放到后面去。",
        _PRON_IT,
    ),
    "tag:7": entry(
        "小词与搭配",
        "没有提示词的空，常常考冠词、介词，或者“动词 + 小词”的固定搭配。",
        _ARTICLES, _COLLOCATIONS,
    ),
    "tag:8": entry(
        "连词",
        "空格的前面和后面各是一句完整的话，中间就要连词。用哪一个，看两句话是什么关系。",
        _CONJ_FOUR, _CONJ_CARE,
    ),
    "tag:9": entry(
        "序数词",
        "first、second、third 这些表示“第几”的词，叫序数词。",
        _NUM, _NUM_SPELL,
    ),
    "tag:10": entry(
        "特殊疑问词",
        "when、where、who、how much 这些词放在问句开头。用哪一个，看回答就知道。",
        _WH,
    ),
    "tag:11": entry(
        "词义和拼写",
        "括号里给的是中文意思。先想起这个英语词，再一个字母一个字母写对。",
        sec("容易弄混的词",
            ["price 是价格，prize 是奖品。",
             "sell 是动词“卖”，sale 是名词“减价”，buy 是“买”。",
             "gift 是礼物，wish 是愿望，idea 是主意，hope 是希望。",
             "mark 是分数，也可以是记号。"],
            [ex("What is the [[price]] of the ruler? (价格)"),
             ex("I have a good [[idea]] for the weekend. (主意)")]),
        sec("长的词分段记",
            ["celebrate：ce-le-brate。",
             "language：lan-guage。",
             "surprise：sur-prise，中间有两个 r，一前一后。"]),
    ),
}


# =====================================================================
# 阅读闯关 (yue-du)
# 例句都不取自题库里的短文,免得讲解把答案说出来。
# =====================================================================

_LINK_NOUN = sec(
    "名词关联",
    ["空格前后的句子和答案里，出现同一个词，或者同一类的词。",
     "做法：点出前后句里最要紧的名词，去选项里找它。"],
    [ex("Do you like [[music]]? ___",
        "答案里多半有 music，或者 song、piano 这类词：Do you want to play the piano?"),
     ex("___ [[This week]], it's swimming.",
        "后面说“这个星期”，前面常说“每个星期”：Every week, there is a different sport.")],
)
_LINK_PRON = sec(
    "代词关联",
    ["答案里有 it、they、them、this、there、one、he、she 这些词时，"
     "它一定指着前一句里的某个人或东西。",
     "做法：把代词换回它指的那个词，读一读通不通。"],
    [ex("We have a new [[library]]. ___", "It is very big. —— It 指的是 library。"),
     ex("My friend [[Tom]] can cook. ___", "He often makes dinner. —— He 指的是 Tom。"),
     ex("There are many [[bikes]] here. ___",
        "Do you want to ride one? —— one 指的是 a bike。")],
)
_LINK_LOGIC = sec(
    "逻辑关联",
    ["看前后两句是什么关系，不一定有相同的词。",
     "一问一答：前面是问句，后面给回答；或者先提问，再说“下面是我的办法”。",
     "转折：前面说难，后面说 But …。",
     "因果：前面是原因，后面说 So …。",
     "建议：前面说“别只做某事”，后面说“你可以……”。"],
    [ex("The maths problem looks [[difficult]]. ___", "But you can ask your teacher for help."),
     ex("I love [[drawing]]. ___", "So I join the art club."),
     ex("Don't [[just watch TV]] at home. ___", "You can go out and play with your friends.")],
)

READING: dict[str, Entry] = {
    # ------------------------------------------------------------ 第一步
    "clue:read": entry(
        "线索（证据句）",
        "阅读题的答案都藏在短文里。能回答这道题的那句话，就是证据句。"
        "先找到它，再去看选项，就不会凭感觉选了。",
        sec("怎么找证据句",
            ["先读题目，圈出关键词：人名、地点、时间、数字。",
             "带着关键词回短文，找有同样的词的那句话。",
             "读这句话，再读它前面一句和后面一句。",
             "拿证据句去对选项：意思一样的才是答案；原文没有说的，不选。"],
            [ex("The swimming club meets [[every Monday]].",
                "题目问 When does the swimming club meet? —— 关键词是 swimming club，"
                "找到这句，答案就是 every Monday。")]),
        sec("不同的题，线索在不同的地方",
            ["细节题：线索是一两句话，题目里的关键词会在那里出现。",
             "配对题、比较题：线索不止一句，要一句一句找齐。",
             "推理题：原文不会直接说，找到相关的句子以后还要推一步。",
             "主旨题、标题题：线索常在开头或者结尾。",
             "猜词题：线索在这个词的前一句或后一句。"]),
        sec("为什么要先找线索",
            ["选项里常有“看起来对”的句子：词是原文里的，意思却被改了。",
             "找到证据句再选，就能看出哪里被改过。"]),
    ),
    "clue:gap": entry(
        "线索（关联词）",
        "七选五的每一个空，都和它前面或后面的句子“拉着手”。把它们拉在一起的那个词，"
        "就是关联词。先找到它，再去选项里找能接上的句子。",
        sec("做题的顺序",
            ["先读空格的前一句和后一句，点出最要紧的词。",
             "带着这个词去看七个选项。",
             "选好以后放进去，连着前后读一遍，通顺才对。",
             "用过的选项划掉。七个选项里有两个是多余的。"]),
        _LINK_NOUN, _LINK_PRON, _LINK_LOGIC,
    ),

    # ------------------------------------------------------------ 阅读理解的题型
    "skill:detail": entry(
        "细节理解",
        "问的是短文里明明白白写着的事：谁、什么、哪里、什么时候、多少、怎么样。",
        sec("怎么做",
            ["圈出题目里的关键词，回短文找到有它的那句话。",
             "四个选项都要回原文核对，不要看到一个眼熟的就选。",
             "选项常常只改一个词：把 club 改成 school，把 girls 改成 teachers。"],
            [ex("Tom plays football [[every Friday]] at four o'clock.",
                "选项 every Monday at four o'clock 只改了一个词，看着眼熟，其实不对。")]),
    ),
    "skill:infer": entry(
        "推理判断",
        "原文没有直接说出答案，要根据写出来的内容推一步。题目里常有 may、can we know。",
        sec("怎么做",
            ["先找到相关的句子。",
             "再想：这句话说明了什么？",
             "只推一步。原文完全没提到的事，不能自己编。"],
            [ex("Lily goes to the [[dancing club]] every Monday.",
                "题目问 What may Lily like? —— 她参加舞蹈社团，所以可能喜欢 dancing。")]),
    ),
    "skill:match": entry(
        "信息匹配",
        "把人和事一个一个对上号，比如谁参加哪个社团。",
        sec("怎么做",
            ["一个人一个人地找，不要一次看全部。",
             "每找到一个，就把选项里对不上的划掉。",
             "小心 doesn't、not：He doesn't want to join … 说的是他“不”参加。",
             "最后把剩下的那个选项从头到尾核对一遍。"],
            [ex("Nick [[doesn't want]] to join the art club. He wants to join the [[computer club]].",
                "Nick 配的是 computer club，不是 art club。")]),
    ),
    "skill:main": entry(
        "主旨大意",
        "问整篇短文主要在讲什么，或者让你选一个最好的标题。",
        sec("怎么做",
            ["先看第一段和最后一段，中心句常常在那里。",
             "再看每一段是不是都在讲这件事。"],
            [ex("[[Our school life is very interesting.]]",
                "开头这一句管住了全文，后面讲的同学、社团都是在说明它。")]),
        sec("怎么排除",
            ["太小的不选：它只是文章里的一个细节，比如只讲了某个朋友、某个社团。",
             "太大的不选：文章没有讲那么多。",
             "没提到的不选。",
             "好标题 = 谁 + 做了什么，要能盖住全文。"]),
    ),
    "skill:word": entry(
        "词义猜测",
        "遇到不认识的词不用慌，用上下文把意思猜出来。",
        sec("怎么做",
            ["读这个词的前一句和后一句，线索就在那里。",
             "看连词：but 说明前后意思相反；because、so 说明原因和结果。",
             "把选项的意思放回句子里读，通顺的就是答案。"],
            [ex("I feel [[tired]]. I want to go to bed.", "想去睡觉，说明 tired 是“累的”。"),
             ex("When I dance, I feel great. But I feel [[worried]] before a test.",
                "But 说明它和 great 意思相反，是不好的感受：担心的。")]),
    ),

    # ------------------------------------------------------------ 七选五的三种关联
    "skill:noun": entry(
        "名词关联",
        "七选五的一种线索：空格前后的句子和答案里，有同一个词或同一类词。",
        _LINK_NOUN,
    ),
    "skill:pron": entry(
        "代词关联",
        "七选五的一种线索：答案里的代词，指着前一句里的某个人或东西。",
        _LINK_PRON,
    ),
    "skill:logic": entry(
        "逻辑关联",
        "七选五的一种线索：前后两句没有相同的词，但意思上有关系 —— 问答、转折、因果、建议。",
        _LINK_LOGIC,
    ),
}
