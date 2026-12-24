"""英语阅读闯关 (yue-du) 的题库 + 判分规则。

题库和判分都放在后端:前端通过 GET /api/reading/bank 拿题,
提交答案时由这里的 is_correct() 判对错。改题只改这一个文件。

每道题走两步:先找线索、再选答案。
第一步是教学脚手架,在前端即时检查;只有第二步的选项由后端判定。

两种关卡:
  read  阅读理解 —— 第一步在短文里点出"证据句" (evidence),第二步四选一
  gap   七选五   —— 第一步在空格所在的段落里点出"关联词" (links),第二步七选一

短文都是照着孩子的试卷改写的 (同样的题型和陷阱,换了人名和细节),
所以不能凭记忆选,要真的回原文找。
"""
from __future__ import annotations

import re
from typing import Any

from . import glossary

# ============== 考点 ==============
# 前五个是阅读理解的题型,后三个是七选五的三种关联 (老师在卷子上写的方法)。
SKILLS = {
    "detail": "细节理解",
    "infer": "推理判断",
    "match": "信息匹配",
    "main": "主旨大意",
    "word": "词义猜测",
    "noun": "名词关联",
    "pron": "代词关联",
    "logic": "逻辑关联",
}

GROUPS = [
    ("阅读理解", "先回短文点出证据句，再选答案"),
    ("七选五", "先在空格前后点出关联词，再选句子"),
]

LETTERS = "ABCDEFG"

# ============== 关卡 ==============
# paragraphs: 每段是一个句子列表。read 关里句子按顺序从 0 编号,题目的 evidence 指这些编号。
#             gap 关里 "{n}" 单独占一个句子,表示第 n 个空。
#             [[word]] 是划线词 (词义猜测题用);全角括号的中文注释在 gap 关要单独成词。
# questions:
#   read: (题干, [四个选项], 答案字母, 考点, [证据句编号], 第一步点错时的提示, 解析)
#   gap:  (答案字母, 考点, [关联词 (小写,在空格所在的段落里)], 第一步点错时的提示, 解析)
_STAGES: list[dict[str, Any]] = [
    {
        "id": "R5A", "group": "阅读理解", "kind": "read",
        "name": "第五单元 ① 社团时间",
        "paragraphs": [
            ["Hi, I'm Amy.",
             "Our afternoons at school are really fun.",
             "After the last lesson, my classmates all go to different clubs."],
            ["Ben loves sport, so he is in the basketball club.",
             "They play basketball every Tuesday at four o'clock.",
             "Lucy joins the art club because she is good at drawing.",
             "The art club meets every Tuesday at 3:30 p.m.",
             "Jack enjoys singing.",
             "He wants to join the music club.",
             "It meets on Thursdays."],
            ["There is also a chess club.",
             "It meets every Friday at four fifteen.",
             "Jack doesn't want to join it.",
             "He thinks chess is too difficult for him.",
             "I like reading stories with my friends, so I am in the reading club.",
             "The reading club meets every Wednesday at three forty-five."],
        ],
        "questions": [
            ("How does Amy like her afternoons at school?",
             ["Busy.", "Boring.", "Fun.", "Difficult."], "C", "detail", [1],
             "题目问 Amy 觉得怎么样。去开头找她说感受的那句话。",
             "第二句说 are really fun，fun 就是答案。"),
            ("Which game may Ben like?",
             ["Chess.", "Basketball.", "Ping-pong.", "Computer games."], "B", "infer", [3, 4],
             "题目问的是 Ben。去找有 Ben 的句子。",
             "Ben 在 basketball club，所以他可能喜欢打篮球。原文没有直接说，要自己推一步。"),
            ("Match the names with the clubs.\n"
             "a. Lucy　b. Jack　c. Ben　d. Amy\n"
             "① the reading club　② the art club　③ the music club　④ the basketball club",
             ["a—②  b—③  c—④  d—①", "a—②  b—④  c—③  d—①",
              "a—①  b—③  c—④  d—②", "a—③  b—②  c—④  d—①"], "A", "match", [3, 5, 8, 14],
             "一个人一个人地找：先找 Lucy 在哪个社团。",
             "Lucy—art，Jack—music，Ben—basketball，Amy—reading。"
             "配对题要回原文一个一个核对，对上一个就划掉一个。"),
            ("Which clubs meet on the same day?",
             ["The reading club and the art club.", "The music club and the chess club.",
              "The art club and the basketball club.", "The chess club and the reading club."],
             "C", "detail", [4, 6],
             "找写着星期几的句子，把每个社团的日子比一比。",
             "basketball club 和 art club 都在 Tuesday。其他三个社团分别在星期四、五、三。"),
            ("What is the passage mainly about?",
             ["Amy's friends.", "Amy's favourite club.", "Amy's school subjects.",
              "Club time at Amy's school."], "D", "main", [1, 2],
             "主旨常常在开头。看开头哪句话能管住全文。",
             "开头说下午很有趣、同学们去不同的社团，后面每一段都在讲社团。"
             "A、B 只是文章的一小部分，C 文章没有提。"),
        ],
    },
    {
        "id": "R5B", "group": "阅读理解", "kind": "read",
        "name": "第五单元 ② 女孩编程社",
        "paragraphs": [
            ["Li Na starts Star Coders in her city.",
             "It is a club for girls, and they can learn to make computer games there.",
             "Li Na wants to help more girls get interested in computers."],
            ["Li Na loves computers, and now she studies computer science at a university "
             "in Shanghai.",
             "She is also good at playing the violin.",
             "“When I play the violin, I feel relaxed,” Li Na says.",
             "“But I feel [[lonely]] in my computer class.",
             "There are 60 students in my class, but only 5 are girls.”",
             "So she starts Star Coders.",
             "Now about 200 girls are in the club.",
             "Every Saturday, they make small games together.",
             "They can also share ideas with their new friends."],
            ["People in the city think the club is great.",
             "Now many schools have clubs like this.",
             "They want more girls to love computers."],
        ],
        "questions": [
            ("What do we know about Star Coders?",
             ["It is a school in Shanghai.", "Girls learn the violin there.",
              "Li Na starts it in her city.", "It is a club for teachers."], "C", "detail", [0, 1],
             "题目问 Star Coders 是什么。回到第一段找。",
             "第一句：Li Na starts Star Coders in her city。它是给女孩的社团，不是学校，"
             "也不是给老师的。每个选项都要回原文核对。"),
            ("What can girls do in the club?",
             ["Play the violin.", "Make computer games.", "Talk with their teachers.",
              "Study at a university."], "B", "detail", [1, 10],
             "找写女孩们在社团里做什么的句子，注意 can 和 make。",
             "原文说 they can learn to make computer games。拉小提琴和上大学说的是 Li Na 自己。"),
            ("What does the underlined word “lonely” mean?",
             ["孤单的", "兴奋的", "放松的", "有趣的"], "A", "word", [7],
             "猜词要看它后面的那句话：班里有多少女生？",
             "60 个学生里只有 5 个女生，所以她觉得孤单。前面的 But 也说明它和 relaxed 意思相反。"),
            ("What do people in the city think of Star Coders?",
             ["Easy.", "Boring.", "Difficult.", "Great."], "D", "detail", [12],
             "找有 People in the city 的句子。",
             "原文：People in the city think the club is great。"),
            ("What's the best title for the passage?",
             ["Li Na Starts Star Coders", "A Girl and Her Violin",
              "Clubs in Shanghai Schools", "Girls Are Good at Computers"], "A", "main", [0],
             "标题要盖住全文。看第一句在说谁、做了什么。",
             "全文都在讲 Li Na 办 Star Coders 这件事。B 只是一个小细节，"
             "C、D 说得太大，文章没有这样讲。"),
        ],
    },
    {
        "id": "G5A", "group": "七选五", "kind": "gap",
        "name": "第五单元 ③ 放学后去哪儿",
        "paragraphs": [
            ["It's 4:30 in the afternoon.", "School is over.",
             "What do you want to do after school?",
             "Oh, don't just sit at home and play computer games.", "{1}"],
            ["Do you like sport?",
             "Come and play with Mr. Green at the sports club on Mondays and Thursdays.",
             "{2}", "This month, it's table tennis."],
            ["Do you like plants and animals?", "{3}", "Then come to the nature club!", "{4}",
             "Miss Lin is the teacher there, and she knows a lot about insects （昆虫）."],
            ["Do you like stories?", "Our reading club has more than 500 books.", "{5}",
             "Mr. Wu can help you find one.", "The club opens every Friday."],
            ["All the students have fun in the clubs.", "Come and join us!"],
        ],
        "options": [
            "I also like playing football.",
            "Do you want to know more about them?",
            "This club meets on Wednesdays.",
            "Do you want to read a good one?",
            "Boys like playing games in the park.",
            "You can join one of our after-school clubs.",
            "Every month, there is a different game for students.",
        ],
        "questions": [
            ("F", "logic", ["after", "school", "don't", "just", "home"],
             "这一空要看意思：别只待在家里。那放学后可以去哪儿？点 after school。",
             "前面说“别只待在家里玩电脑”，后面该给出建议：可以参加课后社团。"
             "after school 和 after-school 也呼应。"),
            ("G", "noun", ["month", "this"],
             "看空格后面那一句的开头。",
             "后面说 This month 打乒乓球，前面该说 Every month 都不一样。month 对 month。"),
            ("B", "pron", ["plants", "animals"],
             "看空格前面的问句，里面有两个名词。",
             "them 指的就是前面的 plants and animals。看到代词，就回前面找它代替谁。"),
            ("C", "pron", ["club", "nature", "there"],
             "空格前面刚提到一个社团，后面的 there 也指它。",
             "This club 指的是前面刚说的 the nature club，后面的 there 也是它。"),
            ("D", "pron", ["books", "stories"],
             "看空格前面那句：社团里有很多什么？",
             "one 代替前面的 book：有 500 多本书，想不想读一本好的？后面的 find one 也是它。"),
        ],
    },
    {
        "id": "G5B", "group": "七选五", "kind": "gap",
        "name": "第五单元 ④ 怎么选社团",
        "paragraphs": [
            ["Hello, everyone!", "I'm Peter from Class 3.", "{1}", "Here are my three ideas."],
            ["First, think about your hobbies.", "I love animals.", "{2}",
             "There I can learn a lot about cats and dogs."],
            ["Second, think about what you are good at.", "My friend Sam can draw very well.",
             "{3}", "Now his pictures are on the walls of our school."],
            ["Third, don't be afraid （害怕的） of new things.", "Some clubs look difficult.",
             "{4}", "Our teachers and classmates are always happy to help."],
            ["Clubs make our school life fun.", "{5}", "I hope you can find a good one!"],
        ],
        "options": [
            "He is in the art club.",
            "I don't like animals at all.",
            "Do you know how to choose （选择） a club?",
            "There are over twenty clubs in our school.",
            "But you can ask for help.",
            "Sam wants to be a doctor.",
            "So I join the pet club.",
        ],
        "questions": [
            ("C", "logic", ["ideas", "three"],
             "看空格后面：Peter 接下来要给出什么？",
             "先提出问题“怎么选社团”，后面才说 Here are my three ideas。一问一答，是逻辑关联。"),
            ("G", "logic", ["animals", "there"],
             "前面说他喜欢什么？后面的 There 是哪里？",
             "喜欢动物，所以（So）参加宠物社团；后面的 There 指的就是 the pet club。"),
            ("A", "pron", ["sam", "draw", "his"],
             "这一空的前后都在说同一个人。",
             "He 指的是前面的 Sam：他画得好，所以在 art club，后面还说到 his pictures。"),
            ("E", "logic", ["difficult", "help"],
             "前面说社团看起来怎么样？后面说大家乐意做什么？",
             "前面说看起来很难，But 一转：可以找人帮忙。后面的 happy to help 和 ask for help 呼应。"),
            ("D", "noun", ["clubs", "one"],
             "这一段的第一句在说什么？",
             "前后都在说 clubs：学校有二十多个社团，希望你找到一个好的（one 就是 club）。"),
        ],
    },
]

_BLANK = re.compile(r"^\{(\d+)\}$")
_PUNCT = re.compile(r"[.,!?;:\"“”()（）]")


def blank_no(sentence: str) -> int | None:
    """gap 关里 "{n}" 这样的句子是第 n 个空;普通句子返回 None。"""
    m = _BLANK.match(sentence)
    return int(m.group(1)) if m else None


def words(sentence: str) -> set[str]:
    """一句话里能点的词:去标点、小写。前端第一步点词时用同样的规则。"""
    return {w for w in (_PUNCT.sub("", t).lower() for t in sentence.split(" ")) if w}


def max_wrong(total: int) -> int:
    """过关标准和三步闯关一致:不到 10 题的关最多错 1 个,10 题及以上最多错 2 个。"""
    return 2 if total >= 10 else 1


def _build() -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    stages: list[dict[str, Any]] = []
    stage_map: dict[str, dict[str, Any]] = {}
    question_map: dict[str, dict[str, Any]] = {}
    for idx, meta in enumerate(_STAGES):
        sid = meta["id"]
        questions = []
        for i, row in enumerate(meta["questions"]):
            if meta["kind"] == "read":
                stem, options, answer, skill, evidence, hint, why = row
                links: list[str] = []
            else:
                answer, skill, links, hint, why = row
                stem, options, evidence = "", [], []
            q = {
                "id": f"{sid}-{i}",
                "stage_id": sid,
                "stem": stem,
                "options": options,
                "answer": answer,
                "skill": skill,
                "evidence": evidence,
                "links": links,
                "hint": hint,
                "why": why,
            }
            questions.append(q)
            question_map[q["id"]] = q
        stage = {
            "id": sid,
            "index": idx,
            "group": meta["group"],
            "name": meta["name"],
            "kind": meta["kind"],
            "title": meta.get("title"),
            "paragraphs": meta["paragraphs"],
            "options": meta.get("options", []),
            "max_wrong": max_wrong(len(questions)),
            "questions": questions,
        }
        stages.append(stage)
        stage_map[sid] = stage
    return stages, stage_map, question_map


STAGES, STAGE_MAP, QUESTIONS = _build()


def bank() -> dict[str, Any]:
    """GET /api/reading/bank 的完整内容。"""
    return {
        "skills": SKILLS,
        "groups": [{"name": n, "desc": d} for n, d in GROUPS],
        "stages": STAGES,
        # 讲解卡片:点"线索"和考点标签时弹出来。内容在 glossary.py。
        "glossary": glossary.READING,
    }


def is_correct(question_id: str, choice: str) -> bool:
    """选项字母不分大小写。"""
    return str(choice).strip().upper() == QUESTIONS[question_id]["answer"]


def next_stage_id(stage_id: str) -> str | None:
    idx = STAGE_MAP[stage_id]["index"]
    return STAGES[idx + 1]["id"] if idx + 1 < len(STAGES) else None
