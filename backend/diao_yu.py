"""海底钓鱼 (diao-yu) 的图鉴里有哪些鱼。

鱼的名字和画都在 frontend/games/diao-yu/art.js 的 FISH 里,这里只列 key,
用来挡住写错的名字。加新鱼两边都要加,tests/test_diao_yu_api.py 会检查。
"""
FISH_KINDS = (
    "clown", "tang", "parrot", "puffer", "turtle", "sail", "shark", "ray", "angler",
    "jelly", "angel", "flying", "sunfish", "squid", "lion", "hammer", "eel", "crab",
    "seahorse", "octopus", "whale", "dolphin", "narwhal", "orca",  # 稀有
    "silver",  # 鱼群里的小银鱼
)
