"""海底钓鱼 (diao-yu) 的图鉴里有哪些鱼。

鱼的名字和画都在 frontend/games/diao-yu/art.js 的 FISH 里,这里只列 key,
用来挡住写错的名字。加新鱼两边都要加,tests/test_diao_yu_api.py 会检查。
"""
# 鱼竿引来的鱼:要哪根鱼竿、升到几级才钓得到。远古的都要 2 级以上 (家长要求的:越厉害的鱼要越高级的鱼竿)
ROD_FISH: dict[str, tuple[str, int]] = {
    "blob": ("bubble", 1), "penguin": ("ice", 1), "lava": ("fire", 1), "bunny": ("rainbow", 1),
    "volt": ("thunder", 1), "starry": ("galaxy", 1), "golden": ("dragon", 1),
    # 远古的
    "ammonite": ("bubble", 2), "trilobite": ("ice", 2), "anomalo": ("fire", 2), "ichthyo": ("rainbow", 3),
    "helico": ("thunder", 3), "plesio": ("galaxy", 3), "dunk": ("dragon", 2), "megalo": ("dragon", 3), "mosa": ("dragon", 3),
}
FISH_KINDS = (
    "clown", "tang", "parrot", "puffer", "turtle", "sail", "shark", "ray", "angler",
    "jelly", "angel", "flying", "sunfish", "squid", "lion", "hammer", "eel", "crab",
    "seahorse", "octopus", "whale", "dolphin", "narwhal", "orca",  # 稀有
    *ROD_FISH,
    "silver",  # 鱼群里的小银鱼
)

# ---------- 宝石和鱼竿商城 ----------
# 钓上来的鱼给几颗宝石:普通的鱼 1 颗,稀有的 5 颗,鱼竿引来的 1 级竿 3 颗、2 级和 3 级竿 5 颗。鱼群里的小银鱼不给 (点得太快了)。
RARE_KINDS = ("seahorse", "octopus", "whale", "dolphin", "narwhal", "orca")
GEMS, RARE_GEMS = 1, 5
ROD_GEMS = {1: 3, 2: 5, 3: 5}


def gems_for(kind: str, count: int = 1) -> int:
    if kind == "silver":
        return 0
    if kind in ROD_FISH:
        return ROD_GEMS[ROD_FISH[kind][1]] * count
    return (RARE_GEMS if kind in RARE_KINDS else GEMS) * count


# 鱼竿:用什么买 (coins 平台金币 / gems 宝石)、多少钱、收线快多少倍。想调价格就改这里,前端从接口拿。
# 孩子玩得多的一天大约能赚 1400 金币、七八十颗宝石;顶级的两根 (星空竿、神龙竿) 要攒好几天才买得起 (家长要求的)。
# 名字、颜色、特效在 frontend/games/diao-yu/rods.js 的 RODS 里,加新鱼竿两边都要加。
STARTER_ROD = "wood"  # 一开始就有,没有特效,也不能升级
RODS: dict[str, dict] = {
    "wood":    {"pay": "coins", "price": 0,    "speed": 1.0},
    "bubble":  {"pay": "coins", "price": 500,  "speed": 1.05},
    "ice":     {"pay": "gems",  "price": 50,   "speed": 1.1},
    "fire":    {"pay": "coins", "price": 1500, "speed": 1.1},
    "rainbow": {"pay": "gems",  "price": 120,  "speed": 1.15},
    "thunder": {"pay": "coins", "price": 3500, "speed": 1.2},
    "galaxy":  {"pay": "coins", "price": 8000, "speed": 1.25},
    "dragon":  {"pay": "gems",  "price": 300,  "speed": 1.3},
}
MAX_LEVEL = 3
UPGRADE_GEMS = {2: 15, 3: 30}  # 升到 2 级、3 级各要几颗宝石
LEVEL_SPEED = 0.1              # 每升一级,收线再快一点
