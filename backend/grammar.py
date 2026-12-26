"""英语三步闯关 (san-bu) 的题库 + 判分规则。

题库和判分都放在后端:前端通过 GET /api/grammar/bank 拿题,
提交答案时由这里的 is_correct() 判对错。改题、改判分规则只改这一个文件。

每个空在步骤上分三步:找谓语 (predicates)、定词性 (category)、定形式 (answer)。
前两步是教学脚手架,在前端即时检查;只有第三步的答案由后端判定。
"""
from __future__ import annotations

import re
from typing import Any

from . import glossary

# ============== 词性选项 (第二步) ==============
# (key, 名称, 空格上方的小标签, 选项下面的提示)。顺序就是按钮顺序。
CATEGORIES = [
    ("n", "名词", "n.", "人或事物，如 reporter"),
    ("adj", "形容词", "adj.", "名词前，或 be、look 后"),
    ("adv", "副词", "adv.", "修饰动作，如 quickly"),
    ("v", "谓语动词", "v.", "这个空就是谓语"),
    ("nf", "to do / doing / 原形", "to do · -ing", "句子已经有谓语"),
    ("pron", "代词", "pron.", "my、yours、it"),
    ("w", "冠词或介词", "小词", "a、an、the、up"),
    ("conj", "连词", "conj.", "and、but、so、because"),
    ("num", "数词", "num.", "one、first"),
    ("wh", "疑问词", "疑问", "when、how much"),
]
CATEGORY_KEYS = {c[0] for c in CATEGORIES}

# ============== 考点 + 第三步的规则提示 ==============
TAGS = {
    1: "物主代词",
    2: "词性转换",
    3: "-ing 和 -ed",
    4: "主谓一致",
    5: "一句一个谓语",
    6: "it 作形式主语",
    7: "小词与搭配",
    8: "连词",
    9: "序数词",
    10: "特殊疑问词",
    11: "词义和拼写",
}
RULES = {
    1: "后面有名词，用 my、your 这一类；后面没有名词，用 mine、yours 这一类。",
    2: "变词性：指人加 -er / -or，副词加 -ly，形容词加 -y / -ful。名词还要看单复数。",
    3: "说事物用 -ing，说人的感受用 -ed。",
    4: "先找主语的中心词，再定单数还是复数。",
    5: "看前面的词：want、hope、learn、time 后面用 to do；enjoy 和介词后面用 doing；"
       "can、do、let's 后面用原形。",
    6: "is 前面缺主语，后面是“形容词 + to do”，填 it。",
    7: "想一想固定搭配，或者冠词 a、an、the。",
    8: "看前后两句话的关系：先原因后结果用 so，先结果后原因用 because，"
       "意思相反用 but，并列用 and。",
    9: "“第几”用序数词 first、second、third……，“几个”用 one、two、three……。",
    10: "先看回答说的是什么：时间、地方、人、原因、年龄、价格还是数量。",
    11: "括号里是中文意思，想一想英语怎么说，再把每个字母写对。",
}

NOPRED = "句子里没有别的动词，这个空就是谓语。"

# ============== 题目 ==============
# 每个空: (句子, 已有谓语 '|' 分隔 (空串表示空格就是谓语), 词性, 答案, 考点, 位置线索, 解析)
# 句子里的 {} 是空格,紧跟的 (xxx) 是提示词。
# 短文关 (3 / 4A / 4B / U5C) 这里的句子用于"三步复盘"和错题本,短文原文见 STAGES 的 paragraphs。
_ROWS: dict[str, list[tuple[str, str, str, str, int, str, str]]] = {
    "1A": [
        ("This is {} (I) English book.", "is", "pron", "my", 1,
         "空格在名词 English book 的前面。", "后面有名词，用形容词性物主代词 my。"),
        ("Is this pencil {} (you)?", "is", "pron", "yours", 1,
         "空格后面没有名词了。", "后面没有名词，用名词性物主代词 yours，等于 your pencil。"),
        ("{} (she) mother is a teacher.", "is", "pron", "Her", 1,
         "空格在名词 mother 的前面。", "后面有名词，用 her；句首要大写。"),
        ("My bag is black. {} (he) is blue.", "is", "pron", "His", 1,
         "空格后面直接是 is，没有名词。", "后面没有名词，用名词性物主代词 his，等于 his bag。"),
        ("These are {} (we) classrooms.", "are", "pron", "our", 1,
         "空格在名词 classrooms 的前面。", "后面有名词，用 our。"),
        ("Those are {} (they).", "are", "pron", "theirs", 1,
         "空格后面没有名词了。", "后面没有名词，用 theirs，等于 their classrooms。"),
    ],
    "1B": [
        ("My father is a bus {} (drive).", "is", "n", "driver", 2,
         "空格在 a bus 的后面，要名词。", "drive 变成“人”是 driver；a 后面用单数。"),
        ("Mr. Wang is our English {} (teach).", "is", "n", "teacher", 2,
         "空格在 our English 的后面，要名词。", "teach 变成“人”是 teacher。"),
        ("There are many {} (visit) in the park on Sunday.", "are", "n", "visitors", 2,
         "空格在 many 的后面，要名词。", "visit 变成“人”是 visitor；many 后面用复数 visitors。"),
        ("The two {} (sing) are from our school.", "are", "n", "singers", 2,
         "空格在 The two 的后面、谓语 are 的前面，是主语。",
         "sing 变成“人”是 singer；two 和 are 说明是复数 singers。"),
        ("Lucy and Lily are good tennis {} (play).", "are", "n", "players", 2,
         "空格在 good tennis 的后面，要名词。", "play 变成“人”是 player；主语是两个人，用复数 players。"),
    ],
    "1C": [
        ("The old man walks {} (slow).", "walks", "adv", "slowly", 2,
         "空格在行为动词 walks 的后面，修饰“走”这个动作。", "修饰动词用副词：slow 变 slowly。"),
        ("Please listen to the teacher {} (careful).", "listen", "adv", "carefully", 2,
         "空格修饰 listen 这个动作。", "修饰动词用副词：careful 变 carefully。"),
        ("The children are playing {} (happy) in the park.", "are|playing", "adv", "happily", 2,
         "空格在 are playing 的后面，修饰“玩”这个动作。",
         "修饰动词用副词：happy 变 y 为 i 再加 ly，是 happily。"),
        ("Tom is a {} (quick) runner.", "is", "adj", "quick", 2,
         "空格在名词 runner 的前面。", "修饰名词用形容词，quick 不用变。"),
        ("He runs {} (quick).", "runs", "adv", "quickly", 2,
         "空格在行为动词 runs 的后面。", "修饰动词用副词：quick 变 quickly。"),
        ("She sings very {} (good).", "sings", "adv", "well", 2,
         "空格修饰 sings 这个动作。", "good 的副词是 well。"),
        ("The girl looks {} (happy) today.", "looks", "adj", "happy", 2,
         "looks 是系动词“看起来”，后面说的是女孩的状态。", "系动词 look 后面用形容词，happy 不用变。"),
    ],
    "1D": [
        ("The story is very {} (interest).", "is", "adj", "interesting", 3,
         "空格在 is very 的后面，说的是 story。", "主语是事物，用 -ing：interesting。"),
        ("I am {} (interest) in music.", "am", "adj", "interested", 3,
         "空格在 am 的后面，说的是 I。", "主语是人，用 -ed：be interested in。"),
        ("The football game is {} (excite).", "is", "adj", "exciting", 3,
         "空格在 is 的后面，说的是 game。", "主语是事物，用 -ing：exciting。"),
        ("We are all {} (excite).", "are", "adj", "excited", 3,
         "空格在 are 的后面，说的是 We。", "主语是人，用 -ed：excited。"),
        ("It is {} (relax) to listen to music.", "is", "adj", "relaxing", 3,
         "空格在 It is 的后面，说的是“听音乐”这件事。", "说事情用 -ing：relaxing。"),
        ("The film is {} (bore).", "is", "adj", "boring", 3,
         "空格在 is 的后面，说的是 film。", "主语是事物，用 -ing：boring。"),
        ("I feel {} (bore).", "feel", "adj", "bored", 3,
         "feel 是系动词“感到”，后面说的是 I 的感受。", "主语是人，用 -ed：bored。"),
    ],
    "1E": [
        ("The boy in the photos {} (be) my brother.", "", "v", "is", 4,
         NOPRED, "主语中心词是 boy，单数；in the photos 只是修饰语，用 is。"),
        ("The colour of the flowers {} (be) red.", "", "v", "is", 4,
         NOPRED, "主语中心词是 colour，单数，用 is。"),
        ("The students in our class {} (like) sports.", "", "v", "like", 4,
         NOPRED, "主语中心词是 students，复数，动词用原形 like。"),
        ("One of my friends {} (be) from Shanghai.", "", "v", "is", 4,
         NOPRED, "one of 加复数名词，中心词是 one，用 is。"),
        ("The number of the students in my class {} (be) 45.", "", "v", "is", 4,
         NOPRED, "the number of 加复数名词，中心词是 number，用 is。"),
    ],
    "1F": [
        ("I want {} (join) the music club.", "want", "nf", "to join", 5,
         "句子已经有谓语 want，join 不能再当谓语。", "want to do sth.，填 to join。"),
        ("She has no time {} (play) games.", "has", "nf", "to play", 5,
         "句子已经有谓语 has，play 不能再当谓语。", "have time to do sth.，填 to play。"),
        ("My brother enjoys {} (play) basketball.", "enjoys", "nf", "playing", 5,
         "句子已经有谓语 enjoys，play 不能再当谓语。", "enjoy doing sth.，填 playing。"),
        ("He is good at {} (draw).", "is", "nf", "drawing", 5,
         "句子已经有谓语 is，空格在介词 at 的后面。", "介词后面用 doing，填 drawing。"),
        ("It is important {} (learn) English well.", "is", "nf", "to learn", 5,
         "句子已经有谓语 is，learn 不能再当谓语。", "It is + 形容词 + to do，填 to learn。"),
        ("Can you {} (swim)?", "can", "nf", "swim", 5,
         "句子里已经有情态动词 Can。", "can 后面用动词原形 swim。"),
    ],
    "1G": [
        ("{} is fun to play football with friends.", "is", "pron", "It", 6,
         "is 的前面缺主语，而且没有提示词，要代词。", "It is + 形容词 + to do，it 作形式主语；句首要大写。"),
        ("I think {} is easy to learn Chinese.", "is", "pron", "it", 6,
         "is 的前面缺主语，而且没有提示词，要代词。", "it 作形式主语，真正的主语是后面的 to learn Chinese。"),
        ("He wants to find {} interesting book to read.", "wants", "w", "an", 7,
         "空格在 interesting book 的前面，句子不缺主语，填小词。",
         "单数可数名词前要冠词；interesting 以元音开头，用 an。"),
        ("Please put {} the picture on the wall.", "put", "w", "up", 7,
         "空格紧跟在动词 put 的后面，句子不缺主语，填小词。", "put up 是“张贴、挂起”。"),
        ("I get {} at 6:30 every morning.", "get", "w", "up", 7,
         "空格紧跟在动词 get 的后面，句子不缺主语，填小词。", "get up 是“起床”。"),
    ],
    "2A": [
        ("{} (they) English teacher is very kind.", "is", "pron", "Their", 1,
         "空格在名词 English teacher 的前面。", "后面有名词，用 their；句首要大写。"),
        ("Many {} (run) come to the park every morning.", "come", "n", "runners", 2,
         "空格在 Many 的后面、谓语 come 的前面，是主语，要名词。",
         "run 变成“人”是 runner；many 后面用复数 runners。"),
        ("The little girl dances {} (beautiful).", "dances", "adv", "beautifully", 2,
         "空格在行为动词 dances 的后面。", "修饰动词用副词 beautifully。"),
        ("I think the book is {} (interest).", "is", "adj", "interesting", 3,
         "空格在 is 的后面，说的是 book。", "说事物用 -ing：interesting。"),
        ("My sister is {} (interest) in it, too.", "is", "adj", "interested", 3,
         "空格在 is 的后面，说的是 my sister。", "说人的感受用 -ed：be interested in。"),
        ("The shoes under the bed {} (be) mine.", "", "v", "are", 4,
         NOPRED, "主语中心词是 shoes，复数；under the bed 是修饰语，用 are。"),
        ("We hope {} (visit) Beijing next year.", "hope", "nf", "to visit", 5,
         "句子已经有谓语 hope，visit 不能再当谓语。", "hope to do sth.，填 to visit。"),
        ("My mother is a {} (write).", "is", "n", "writer", 2,
         "空格在 a 的后面，要名词。", "write 变成“人”是 writer。"),
        ("It is {} (health) to eat vegetables every day.", "is", "adj", "healthy", 2,
         "空格在 It is 的后面，要形容词。", "health 是名词，形容词是 healthy。"),
        ("Thank you for {} (help) me with my English.", "thank", "nf", "helping", 5,
         "句子已经有动词 Thank，空格在介词 for 的后面。", "介词后面用 doing，填 helping。"),
    ],
    "2B": [
        ("This isn't my ruler. {} (I) is in my pencil case.", "is|isn't", "pron", "Mine", 1,
         "空格后面直接是 is，没有名词。", "后面没有名词，用 mine，等于 my ruler；句首要大写。"),
        ("My uncle {} (work) in a hospital.", "", "v", "works", 4,
         NOPRED, "主语 My uncle 是第三人称单数，用 works。"),
        ("He is a good {} (work).", "is", "n", "worker", 2,
         "空格在 a good 的后面，要名词。", "work 变成“人”是 worker。"),
        ("People think {} is useful to learn English.", "is", "pron", "it", 6,
         "is 的前面缺主语，而且没有提示词，要代词。", "it 作形式主语，后面是“形容词 + to do”。"),
        ("The weather is {} (sun) today.", "is", "adj", "sunny", 2,
         "空格在 is 的后面，要形容词。", "sun 是名词，形容词是 sunny。"),
        ("Let's {} (go) to the park.", "let's", "nf", "go", 5,
         "空格在 Let's 的后面。", "let's 后面用动词原形 go。"),
        ("Tom is a {} (care) student.", "is", "adj", "careful", 2,
         "空格在名词 student 的前面，要形容词。", "care 的形容词是 careful。"),
        ("He does his homework {} (care).", "does", "adv", "carefully", 2,
         "空格修饰 does his homework 这个动作，要副词。", "care 先变 careful，再变副词 carefully。"),
        ("The number of the book {} (love) in our city grows quickly.", "grows", "n", "lovers", 2,
         "空格在 the number of the book 的后面，要名词。",
         "love 变成“人”是 lover；the number of 后面用复数 lovers。"),
        ("The number of the book lovers in our city {} (grow) quickly.", "", "v", "grows", 4,
         NOPRED, "主语中心词是 the number，单数，用三单 grows。"),
    ],
    "3": [
        ("The music club is {} (I) favourite club at school.", "is", "pron", "my", 1,
         "空格在名词 favourite club 的前面。", "后面有名词，用 my。"),
        ("There are thirty {} (member) in the club.", "are", "n", "members", 2,
         "空格在 thirty 的后面，要名词。", "thirty 后面用复数 members。"),
        ("Our music {} (teach), Ms. Zhang, is very kind.", "is", "n", "teacher", 2,
         "空格在 Our music 的后面、谓语 is 的前面，是主语。", "teach 变成“人”是 teacher。"),
        ("She sings {} (beautiful).", "sings", "adv", "beautifully", 2,
         "空格在行为动词 sings 的后面。", "修饰动词用副词 beautifully。"),
        ("First, Ms. Zhang plays {} piano for us.", "plays", "w", "the", 7,
         "空格在名词 piano 的前面，句子不缺主语，填小词。", "play the piano，乐器前用 the。"),
        ("Then we learn {} (sing) new songs.", "learn", "nf", "to sing", 5,
         "句子已经有谓语 learn，sing 不能再当谓语。", "learn to do sth.，填 to sing。"),
        ("I think the lessons are {} (interest).", "are", "adj", "interesting", 3,
         "空格在 are 的后面，说的是 lessons。", "说事物用 -ing：interesting。"),
        ("My friend Tom is good at {} (play) the guitar.", "is", "nf", "playing", 5,
         "句子已经有谓语 is，空格在介词 at 的后面。", "be good at doing sth.，填 playing。"),
        ("He often {} (help) me after class.", "", "v", "helps", 4,
         NOPRED, "主语 He 是第三人称单数，often 提示一般现在时，用 helps。"),
        ("I think {} is fun to play music with friends.", "is", "pron", "it", 6,
         "is 的前面缺主语，而且没有提示词，要代词。", "it 作形式主语，后面是 fun to play。"),
    ],
    "4A": [
        ("If {} (you) answer is yes, come and join the Green Park Running Club!", "is", "pron",
         "your", 1, "空格在名词 answer 的前面。", "后面有名词，用 your。"),
        ("Every Sunday morning, many {} (run) meet at the gate of the park.", "meet", "n",
         "runners", 2, "空格在 many 的后面、谓语 meet 的前面，是主语，要名词。",
         "run 变成“人”是 runner；many 后面用复数 runners。"),
        ("He loves running, but he doesn't want {} (run) alone.", "doesn't|want", "nf",
         "to run", 5, "句子已经有谓语 doesn't want，run 不能再当谓语。", "want to do sth.，填 to run。"),
        ("So he puts {} a notice at the park gate.", "puts", "w", "up", 7,
         "空格紧跟在动词 puts 的后面，句子不缺主语，填小词。", "put up a notice 是“张贴通知”。"),
        ("Many people think it is {} (excite) to run together.", "is", "adj", "exciting", 3,
         "空格在 it is 的后面，说的是“一起跑步”这件事。", "说事情用 -ing：exciting。"),
        ("But the number of the members {} (grow) quickly.", "", "v", "grows", 4,
         NOPRED, "主语中心词是 the number，单数，用三单 grows。"),
        ("{} is relaxing to run in the park in the morning.", "is", "pron", "It", 6,
         "is 的前面缺主语，而且没有提示词，要代词。", "It is + 形容词 + to do；句首要大写。"),
        ("Some people in the club {} (be) over sixty.", "", "v", "are", 4,
         NOPRED, "主语中心词是 people，复数；in the club 是修饰语，用 are。"),
        ("They run very {} (good).", "run", "adv", "well", 2,
         "空格修饰 run 这个动作，要副词。", "good 的副词是 well。"),
        ("We also have {} (help) lessons for new members.", "have", "adj", "helpful", 2,
         "空格在名词 lessons 的前面，要形容词。", "help 的形容词是 helpful。"),
    ],
    "4B": [
        ("She is also a {} (report) for the school newspaper.", "is", "n", "reporter", 2,
         "空格在 a 的后面，要名词。", "report 变成“人”是 reporter。"),
        ("Every week, she talks with different {} (teacher) and students.", "talks", "n",
         "teachers", 2, "空格在 different 的后面，要名词。",
         "different 后面用复数，和 students 并列，填 teachers。"),
        ("Then she writes {} (they) stories.", "writes", "pron", "their", 1,
         "空格在名词 stories 的前面。", "后面有名词，用 their。"),
        ("The art room is on {} second floor.", "is", "w", "the", 7,
         "空格在 second floor 的前面，句子不缺主语，填小词。", "序数词 second 前用 the。"),
        ("The walls of the room {} (be) full of pictures.", "", "v", "are", 4,
         NOPRED, "主语中心词是 walls，复数；of the room 是修饰语，用 are。"),
        ("They look really {} (beauty).", "look", "adj", "beautiful", 2,
         "look 是系动词“看起来”，后面要形容词。", "beauty 是名词，形容词是 beautiful。"),
        ("The club members are drawing {} (quiet).", "are|drawing", "adv", "quietly", 2,
         "空格在 are drawing 的后面，修饰“画”这个动作。", "修饰动词用副词 quietly。"),
        ("Because I am {} (interest) in drawing.", "am", "adj", "interested", 3,
         "空格在 am 的后面，说的是 I。", "说人的感受用 -ed：be interested in。"),
        ("I don't have much time {} (draw) at home.", "don't|have", "nf", "to draw", 5,
         "句子已经有谓语 don't have，draw 不能再当谓语。", "have time to do sth.，填 to draw。"),
        ("I think {} is relaxing to draw with my friends.", "is", "pron", "it", 6,
         "is 的前面缺主语，而且没有提示词，要代词。", "it 作形式主语，后面是 relaxing to draw。"),
    ],

    # ---- 试卷专练:七年级上册第五单元测试卷。每个空对应卷子上错过的一个考点 ----
    "U5A": [
        ("Monica is good {} singing.", "is", "w", "at", 7,
         "空格在 good 的后面、singing 的前面，句子不缺主语，填小词。",
         "be good at 是“擅长”，后面接名词或 doing。"),
        ("Our teacher is good {} children.", "is", "w", "with", 7,
         "空格在 good 的后面、名词 children 的前面，填小词。",
         "be good with sb. 是“善于和某人相处”。"),
        ("Sport is good {} our health.", "is", "w", "for", 7,
         "空格在 good 的后面、our health 的前面，填小词。",
         "be good for 是“对……有好处”。"),
        ("Cathy likes to share food {} her good friends.", "likes", "w", "with", 7,
         "空格在名词 food 的后面、her good friends 的前面，填小词。",
         "share sth. with sb. 是“和某人分享某物”。"),
        ("We act {} the stories in English class.", "act", "w", "out", 7,
         "空格紧跟在动词 act 的后面，句子不缺主语，填小词。",
         "act out 是“表演出来”。别和 work out（算出、解决）、find out（查明）弄混。"),
        ("Mike wants to learn to cook, {} he buys a book about cooking.", "wants|buys", "conj",
         "so", 8, "空格的前面和后面各有一句完整的话，要用连词把它们连起来。",
         "想学做饭是原因，买书是结果。先原因后结果，用 so（所以）。"),
        ("Helen joins the reading club {} she loves reading books.", "joins|loves", "conj",
         "because", 8, "空格的前面和后面各有一句完整的话，要用连词把它们连起来。",
         "爱看书是原因。先说结果、再说原因，用 because（因为）。"),
    ],
    "U5B": [
        ("Cats and pandas are good at {} (climb) trees.", "are", "nf", "climbing", 5,
         "句子已经有谓语 are，空格在介词 at 的后面。",
         "be good at doing sth.，介词后面用 doing，填 climbing。"),
        ("Frank is {} (interest) in science.", "is", "adj", "interested", 3,
         "空格在 is 的后面，说的是 Frank。",
         "说人的感受用 -ed：be interested in。拼写是 interest 加 ed。"),
        ("I think it is {} (interest) to sing with my friends.", "is", "adj", "interesting", 3,
         "空格在 it is 的后面，说的是“和朋友一起唱歌”这件事。", "说事情用 -ing：interesting。"),
        ("That {} (sound) good.", "", "v", "sounds", 4,
         NOPRED, "主语 That 是单数，用三单 sounds。That sounds good. 用来同意别人的建议。"),
        ("He {} (change) his mind so often.", "", "v", "changes", 4,
         NOPRED, "主语 He 是第三人称单数，用 changes。change one's mind 是“改变主意”。"),
        ("Monica's parents want her {} (join) the chess club.", "want", "nf", "to join", 5,
         "句子已经有谓语 want，join 不能再当谓语。", "want sb. to do sth.，填 to join。"),
        ("Our school {} (live) is very interesting.", "is", "n", "life", 2,
         "空格在 Our school 的后面、谓语 is 的前面，是主语，要名词。",
         "live 是动词“生活”，名词是 life。school life 是“学校生活”。"),
    ],
    "U5C": [
        ("Monica's parents want her {} (join) the chess club.", "want", "nf", "to join", 5,
         "句子已经有谓语 want，join 不能再当谓语。", "want sb. to do sth.，填 to join。"),
        ("Monica doesn't look {} (happy).", "doesn't|look", "adj", "happy", 2,
         "look 是系动词“看起来”，后面说的是 Monica 的状态。",
         "系动词 look 后面用形容词，happy 不用变。"),
        ("Tell us {} (you) problem.", "tell", "pron", "your", 1,
         "空格在名词 problem 的前面。", "后面有名词，用 your。"),
        ("I know you like chess, {} I am not happy when I play it.", "know|like|am|play", "conj",
         "but", 8, "空格的前面和后面各有一句完整的话，要用连词把它们连起来。",
         "你们喜欢象棋，我下棋却不开心，前后意思相反，用 but（但是）。"),
        ("I want to join the music club because I am good {} singing.", "want|am", "w", "at", 7,
         "空格在 good 的后面、singing 的前面，句子不缺主语，填小词。",
         "be good at 是“擅长”，后面接名词或 doing。"),
        ("{} (I) friends are in the music club, too.", "are", "pron", "My", 1,
         "空格在名词 friends 的前面。", "后面有名词，用 my；句首要大写。"),
        ("I think it is {} (interest) to sing with them.", "is", "adj", "interesting", 3,
         "空格在 it is 的后面，说的是“和朋友一起唱歌”这件事。", "说事情用 -ing：interesting。"),
        ("It is your {} (live).", "is", "n", "life", 2,
         "空格在 your 的后面，要名词。", "live 是动词“生活”，名词是 life。"),
        ("We want you {} (be) happy.", "want", "nf", "to be", 5,
         "句子已经有谓语 want，be 不能再当谓语。", "want sb. to do sth.，填 to be。"),
        ("Now Monica {} (sing) in the music club every Tuesday.", "", "v", "sings", 4,
         NOPRED, "主语 Monica 是第三人称单数，every Tuesday 提示一般现在时，用 sings。"),
    ],

    # ---- 第七单元 Happy Birthday! 专练。考点来自孩子的练习卷,句子是照着改写的 ----
    "U7A": [
        ("I want to give my dad a {} (surprise).", "want", "n", "surprise", 2,
         "空格在 a 的后面，要名词。",
         "surprise 本身就是名词“惊喜”，不用变。give sb. a surprise 是“给某人一个惊喜”。"),
        ("We are {} (surprise) at the big cake.", "are", "adj", "surprised", 3,
         "空格在 are 的后面，说的是 We 的感受。", "说人的感受用 -ed：be surprised at 是“对……感到吃惊”。"),
        ("The news is very {} (surprise).", "is", "adj", "surprising", 3,
         "空格在 is very 的后面，说的是 news。", "说事物用 -ing：surprising，“让人吃惊的”。"),
        ("Let's have a {} (surprise) party for Grandma.", "let's|have", "n", "surprise", 2,
         "“惊喜派对”是固定的说法，用名词。", "a surprise party 是“惊喜派对”，surprise 不用变。"),
        ("To my {} (surprise), the dog can dance.", "can|dance", "n", "surprise", 2,
         "空格在 my 的后面，要名词。", "to my surprise 是“让我吃惊的是”，surprise 用名词。"),
        ("The gift makes Mum {} (surprise).", "makes", "adj", "surprised", 3,
         "句子已经有谓语 makes，空格说的是 Mum 的感受。",
         "make sb. + 形容词，“让某人觉得……”。说人的感受用 -ed：surprised。"),
        ("How do you {} (celebration) your birthday?", "do", "nf", "celebrate", 5,
         "句子里已经有 do，空格要动词原形。",
         "celebration 是名词“庆祝活动”，动词是 celebrate。前面有 do，用原形。"),
        ("We have a big {} (celebrate) every New Year.", "have", "n", "celebration", 2,
         "空格在 a big 的后面，要名词。", "celebrate 是动词“庆祝”，名词是 celebration。"),
        ("It is fun {} (celebrate) Grandpa's birthday together.", "is", "nf", "to celebrate", 5,
         "句子已经有谓语 is，celebrate 不能再当谓语。", "It is + 形容词 + to do，填 to celebrate。"),
        ("My aunt always {} (celebrate) the Spring Festival at home.", "", "v", "celebrates", 4,
         NOPRED, "主语 My aunt 是第三人称单数，用 celebrates。"),
    ],
    "U7B": [
        ("My classroom is on the {} (one) floor.", "is", "num", "first", 9,
         "空格在 the 的后面、floor 的前面，说的是“第几层”。", "“第一”用序数词 first。the first floor 是“第一层”。"),
        ("December is the {} (twelve) month of the year.", "is", "num", "twelfth", 9,
         "空格在 the 的后面，说的是“第几个月”。", "“第十二”是 twelfth：把 ve 变成 f，再加 th。"),
        ("There are {} (twelfth) months in a year.", "are", "num", "twelve", 9,
         "空格在 months 的前面，说的是“有几个月”。", "说“几个”用基数词 twelve，别拼成 tweleve。"),
        ("Friday is the {} (five) school day of the week.", "is", "num", "fifth", 9,
         "空格在 the 的后面，说的是“第几天”。", "“第五”是 fifth：把 ve 变成 f，再加 th。"),
        ("Today is my sister's {} (nine) birthday.", "is", "num", "ninth", 9,
         "空格在 birthday 的前面，说的是“第几个生日”。", "“第九”是 ninth：去掉 e，再加 th。"),
        ("This is my {} (two) visit to Wuhan.", "is", "num", "second", 9,
         "空格在单数名词 visit 的前面，说的是“第几次”。", "“第二”是 second。前面有 my，就不用 the 了。"),
        ("The {} (three) gift is from my cousin.", "is", "num", "third", 9,
         "gift 是单数，说的是“第几件礼物”。", "“第三”是 third。一、二、三要单独记：first、second、third。"),
        ("Grandpa's {} (eighty) birthday is next week.", "is", "num", "eightieth", 9,
         "空格在 birthday 的前面，说的是“第几个生日”。", "“第八十”是 eightieth：把 y 变成 ie，再加 th。"),
        ("Our sports day is {} 12th November.", "is", "w", "on", 7,
         "空格后面是具体的某一天。", "具体的某一天前面用 on：on 12th November。"),
        ("My birthday is {} October.", "is", "w", "in", 7,
         "空格后面只有月份，没有哪一天。", "月份前面用 in：in October。"),
    ],
    "U7C": [
        ("I want {} (buy) a gift for my mum.", "want", "nf", "to buy", 5,
         "句子已经有谓语 want，buy 不能再当谓语。", "want to do sth.，填 to buy。"),
        ("What do you think about {} (have) a party?", "do|think", "nf", "having", 5,
         "句子已经有谓语 do think，空格在介词 about 的后面。",
         "介词后面用 doing，填 having。How about 的后面也一样用 doing。"),
        ("Remember {} (bring) a gift to the party.", "remember", "nf", "to bring", 5,
         "句子已经有动词 Remember，bring 不能再当谓语。",
         "remember to do sth. 是“记得要去做某事”，填 to bring。"),
        ("Let's {} (have) a party on Sunday.", "let's", "nf", "have", 5,
         "空格在 Let's 的后面。", "let's 后面用动词原形 have。"),
        ("Let's sing a song {} our teacher.", "let's|sing", "w", "for", 7,
         "空格在 a song 的后面、our teacher 的前面，填小词。", "sing a song for sb. 是“为某人唱一首歌”。"),
        ("The cake comes {} ten candles.", "comes", "w", "with", 7,
         "空格在 comes 的后面、ten candles 的前面，填小词。", "come with 是“带有、配有”：蛋糕配十根蜡烛。"),
        ("The cake and drinks are 90 yuan {} total.", "are", "w", "in", 7,
         "空格在 total 的前面，填小词。", "in total 是“一共”。"),
        ("My brother wants to be a doctor when he grows {}.", "wants|grows", "w", "up", 7,
         "空格紧跟在动词 grows 的后面，填小词。", "grow up 是“长大”。"),
        ("Don't {} (leave) the party early.", "don't", "nf", "leave", 5,
         "空格在 Don't 的后面。", "don't 后面用动词原形 leave。"),
        ("How much {} (be) these candles?", "", "v", "are", 4,
         NOPRED, "主语是 these candles，复数，用 are。"),
    ],
    "U7D": [
        ("The {} (价格) of this book is very low.", "is", "n", "price", 11,
         "空格在 The 的后面，是主语，要名词。", "price 是“价格”。价格高低用 high 和 low。"),
        ("We have a big {} (sell) today, so everything is cheap.", "have|is", "n", "sale", 2,
         "空格在 a big 的后面，要名词。", "sell 是动词“卖”，名词是 sale。have a sale 是“大减价”。"),
        ("This shop {} (sale) birthday cakes.", "", "v", "sells", 4,
         NOPRED, "sale 是名词，动词是 sell。主语 This shop 是单数，用 sells。"),
        ("She takes her {} (自己的) bag to the shop.", "takes", "adj", "own", 11,
         "空格在名词 bag 的前面，要形容词。", "one's own 是“某人自己的”：her own bag，“她自己的包”。"),
        ("Making a cake for Mum is a good {} (主意).", "is", "n", "idea", 11,
         "空格在 a good 的后面，要名词。", "idea 是“主意”。别和 gift（礼物）、wish（愿望）弄混。"),
        ("We all {} (希望) for a sunny day.", "", "v", "hope", 11,
         NOPRED, "hope 是“希望”，celebrate 是“庆祝”。hope for sth. 是“盼望某事”。"),
        ("They {} (庆祝) the New Year with a big dinner.", "", "v", "celebrate", 11,
         NOPRED, "celebrate 分三段记：ce-le-brate，中间是 le，最后是 brate。"),
        ("English is a useful {} (语言).", "is", "n", "language", 11,
         "空格在 a useful 的后面，要名词。", "language 是“语言”。"),
        ("Tom gets a good {} (分数) in the maths test.", "gets", "n", "mark", 11,
         "空格在 a good 的后面，要名词。", "mark 作名词是“分数”。get a good mark 是“得高分”。"),
        ("There are many {} (woman) in the shop.", "are", "n", "women", 2,
         "空格在 many 的后面，要名词的复数。", "woman 的复数要变中间的字母：a 变 e，是 women。"),
    ],
    "U7E": [
        ("{} is your birthday? It's on 3rd May.", "is|it's", "wh", "When", 10,
         "看回答：on 3rd May，说的是时间。", "问时间用 When，“什么时候”。"),
        ("{} is this cake? It's 85 yuan.", "is|it's", "wh", "How much", 10,
         "看回答：85 yuan，说的是价格。", "问价格用 How much，“多少钱”。"),
        ("{} is your little brother? He is six.", "is", "wh", "How old", 10,
         "看回答：He is six，说的是年龄。", "问年龄用 How old，“几岁”。"),
        ("{} are the candles? They are on the table.", "are", "wh", "Where", 10,
         "看回答：on the table，说的是地方。", "问地方用 Where，“在哪里”。"),
        ("{} candles do you need? I need ten.", "do|need", "wh", "How many", 10,
         "看回答：ten，说的是数量。", "问可数名词的数量用 How many，后面跟复数 candles。"),
        ("{} do you like this gift? Because it is from Dad.", "do|like|is", "wh", "Why", 10,
         "看回答：Because，说的是原因。", "问原因用 Why，“为什么”，回答用 Because。"),
        ("{} is the girl in the red hat? She is my cousin.", "is", "wh", "Who", 10,
         "看回答：my cousin，说的是人。", "问人用 Who，“谁”。"),
    ],
}

# ============== 关卡 ==============
# 顺序即关卡页上的显示顺序。试卷专练放最上面,孩子一进来就能看到。
GROUPS = [
    ("第七单元", "Happy Birthday! 练习卷里的考点，不用解锁"),
    ("试卷专练", "第五单元测试卷里错过的考点，不用解锁"),
    ("第一关", "单句，每组一个考点，带规则提示"),
    ("第二关", "单句，考点混在一起，没有提示"),
    ("第三关", "短文入门，先填完再批改"),
    ("第四关", "考试难度短文，限时 8 分钟"),
]

# 顺序即解锁顺序。hints=True 表示第三步显示规则提示 (单句关只有第一关和试卷专练有)。
# open=True 的关 (试卷专练、第七单元) 不参加解锁链:一直开着,也不挡后面的关。
# 有 paragraphs 的是短文关:{n} 是第 n 个空,对应 _ROWS 里同一关的第 n 行。
_STAGES: list[dict[str, Any]] = [
    {"id": "1A", "group": "第一关", "name": "A 组 物主代词", "hints": True},
    {"id": "1B", "group": "第一关", "name": "B 组 动词变名词", "hints": True},
    {"id": "1C", "group": "第一关", "name": "C 组 形容词和副词", "hints": True},
    {"id": "1D", "group": "第一关", "name": "D 组 -ing 和 -ed", "hints": True},
    {"id": "1E", "group": "第一关", "name": "E 组 主谓一致", "hints": True},
    {"id": "1F", "group": "第一关", "name": "F 组 to do 和 doing", "hints": True},
    {"id": "1G", "group": "第一关", "name": "G 组 没有提示词", "hints": True},
    {"id": "2A", "group": "第二关", "name": "混合考点（上）"},
    {"id": "2B", "group": "第二关", "name": "混合考点（下）"},
    {"id": "3", "group": "第三关", "name": "短文入门", "label": "My Favourite Club",
     "time_limit": 0, "title": "My Favourite Club", "paragraphs": [
        "My name is Li Ming. I am a student in Class 2, Grade 7. I love music, and the music "
        "club is {1} (I) favourite club at school. There are thirty {2} (member) in the club. "
        "Our music {3} (teach), Ms. Zhang, is very kind. She sings {4} (beautiful), and all "
        "of us like her.",
        "Every Wednesday afternoon, we have a music lesson. First, Ms. Zhang plays {5} piano "
        "for us. Then we learn {6} (sing) new songs. I think the lessons are {7} (interest). "
        "My friend Tom is good at {8} (play) the guitar. He often {9} (help) me after class. "
        "I think {10} is fun to play music with friends. Do you want to join us?",
    ]},
    {"id": "4A", "group": "第四关", "name": "短文一", "label": "短文一 跑步俱乐部",
     "time_limit": 480, "paragraphs": [
        "Do you like sports? If {1} (you) answer is yes, come and join the Green Park Running "
        "Club! Every Sunday morning, many {2} (run) meet at the gate of the park. Now there are "
        "about 200 people in the club.",
        "Wang Lei is the starter of the club. He loves running, but he doesn't want {3} (run) "
        "alone. So he puts {4} a notice（通知）at the park gate. Many people read it and think "
        "it is {5} (excite) to run together. At first, only six people come. But the number of "
        "the members {6} (grow) quickly.",
        "Wang Lei says, “Running is good for our health. {7} is relaxing to run in the park in "
        "the morning. Some people in the club {8} (be) over sixty, but they run very {9} (good). "
        "We also have {10} (help) lessons for new members. Welcome to join us!”",
    ]},
    {"id": "4B", "group": "第四关", "name": "短文二", "label": "短文二 校报小记者",
     "time_limit": 480, "paragraphs": [
        "Li Hua is a student at No. 1 Middle School. She is also a {1} (report) for the school "
        "newspaper. Every week, she talks with different {2} (teacher) and students, and then "
        "writes {3} (they) stories.",
        "This week, Li Hua visits the school art club. The art room is on {4} second floor. "
        "The walls of the room {5} (be) full of pictures. They look really {6} (beauty). "
        "The club members are drawing {7} (quiet).",
        "Li Hua asks a boy, “Why do you join the club?” The boy says, “Because I am {8} "
        "(interest) in drawing. I don't have much time {9} (draw) at home, so I come here "
        "every Friday. I think {10} is relaxing to draw with my friends.”",
        "Li Hua thinks the art club is amazing. She wants more students to know about it.",
    ]},
    {"id": "U5A", "group": "试卷专练", "name": "第五单元 ① 搭配和连词", "hints": True,
     "open": True},
    {"id": "U5B", "group": "试卷专练", "name": "第五单元 ② 动词和形容词", "hints": True,
     "open": True},
    {"id": "U5C", "group": "试卷专练", "name": "第五单元 ③ 短文", "open": True,
     "label": "第五单元 ③ 短文 选社团", "time_limit": 0,
     "title": "Monica and the Music Club", "paragraphs": [
        "It is the new school year. Monica's parents want her {1} (join) the chess club. "
        "But at breakfast, Monica doesn't look {2} (happy).",
        "“Dad, is it important to be happy?” she asks. “Yes,” says Mr Black. “Tell us {3} "
        "(you) problem.”",
        "Monica says, “I know you like chess, {4} I am not happy when I play it. I want to "
        "join the music club because I am good {5} singing. {6} (I) friends are in the music "
        "club, too. I think it is {7} (interest) to sing with them.”",
        "Mr Black smiles. “Dear, join the club you like. It is your {8} (live). We want you "
        "{9} (be) happy.” Now Monica {10} (sing) in the music club every Tuesday. She is "
        "very happy.",
    ]},
    {"id": "U7A", "group": "第七单元", "name": "① surprise 和 celebrate", "hints": True,
     "open": True},
    {"id": "U7B", "group": "第七单元", "name": "② 序数词和日期", "hints": True, "open": True},
    {"id": "U7C", "group": "第七单元", "name": "③ 动词形式和搭配", "hints": True, "open": True},
    {"id": "U7D", "group": "第七单元", "name": "④ 买东西和易混词", "hints": True, "open": True},
    {"id": "U7E", "group": "第七单元", "name": "⑤ 特殊疑问词", "hints": True, "open": True},
]


def max_wrong(total: int) -> int:
    """过关标准:5~7 个空的关最多错 1 个,10 个空的关最多错 2 个。"""
    return 2 if total >= 10 else 1


def _build() -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    stages: list[dict[str, Any]] = []
    stage_map: dict[str, dict[str, Any]] = {}
    item_map: dict[str, dict[str, Any]] = {}
    for idx, meta in enumerate(_STAGES):
        sid = meta["id"]
        items = []
        for i, (sentence, preds, cat, answer, tag, clue, why) in enumerate(_ROWS[sid]):
            item = {
                "id": f"{sid}-{i}",
                "stage_id": sid,
                "sentence": sentence,
                "predicates": preds.split("|") if preds else [],
                "category": cat,
                "answer": answer,
                "tag": tag,
                "clue": clue,
                "why": why,
            }
            items.append(item)
            item_map[item["id"]] = item
        paragraphs = meta.get("paragraphs", [])
        stage = {
            "id": sid,
            "index": idx,
            "group": meta["group"],
            "name": meta["name"],
            "label": meta.get("label", meta["name"]),
            "kind": "passage" if paragraphs else "drill",
            "hints": meta.get("hints", False),
            "open": meta.get("open", False),
            "time_limit": meta.get("time_limit", 0),
            "title": meta.get("title"),
            "paragraphs": paragraphs,
            "max_wrong": max_wrong(len(items)),
            "items": items,
        }
        stages.append(stage)
        stage_map[sid] = stage
    return stages, stage_map, item_map


STAGES, STAGE_MAP, ITEMS = _build()


def bank() -> dict[str, Any]:
    """GET /api/grammar/bank 的完整内容。"""
    return {
        "categories": [
            {"key": k, "name": n, "short": s, "desc": d} for k, n, s, d in CATEGORIES
        ],
        "tags": TAGS,
        "rules": RULES,
        "groups": [{"name": n, "desc": d} for n, d in GROUPS],
        "stages": STAGES,
        # 讲解卡片:点"谓语""词性""形式"和考点标签时弹出来。内容在 glossary.py。
        "glossary": glossary.GRAMMAR,
    }


_QUOTES = re.compile(r"[’‘]")
_SPACES = re.compile(r"\s+")


def normalize(text: str) -> str:
    """判分前统一写法:弯引号变直引号、去首尾空格、多个空格合一、全小写。"""
    return _SPACES.sub(" ", _QUOTES.sub("'", str(text)).strip()).lower()


def is_correct(item_id: str, user_answer: str) -> bool:
    """大小写和多余空格不算错 (前端会另外提示句首大写)。"""
    return normalize(user_answer) == normalize(ITEMS[item_id]["answer"])


def next_stage_id(stage_id: str) -> str | None:
    """同一条线上的下一关:闯关线接闯关线;不用解锁的关只接同一组的。"""
    st = STAGE_MAP[stage_id]
    later = [s for s in STAGES[st["index"] + 1:]
             if s["open"] == st["open"] and (not s["open"] or s["group"] == st["group"])]
    return later[0]["id"] if later else None


def unlocked(stage_id: str, passed: set[str], unlock_all: bool) -> bool:
    """open 的关 (试卷专练、第七单元) 和第一关永远开;其余要闯关线的上一关过关,或家长开了"全部解锁"。"""
    st = STAGE_MAP[stage_id]
    if unlock_all or st["open"]:
        return True
    earlier = [s for s in STAGES[:st["index"]] if not s["open"]]
    return not earlier or earlier[-1]["id"] in passed
