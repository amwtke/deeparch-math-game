"""在服务器上管账号的小工具。

    uv run python -m backend.manage users            列出所有账号
    uv run python -m backend.manage adopt <名字>     把以前单玩家的存档 (data/game.db) 交给这个账号,
                                                     账号没有就新建。原来的 game.db 不动。
                                                     要在这个账号登录游戏之前做 (登录过就有存档了,不覆盖)
    uv run python -m backend.manage passwd <名字>    改密码 (忘了密码只能这样改),改完所有设备要重新登录

密码会问两遍;也可以放在环境变量 MATH_GAME_PASSWORD 里。不要把密码写进代码或者脚本里提交。
"""
from __future__ import annotations

import getpass
import os
import sqlite3
import sys

from fastapi import HTTPException

from . import auth, db


def _ask_password() -> str:
    password = os.environ.get("MATH_GAME_PASSWORD")
    if password is None:
        password = getpass.getpass("密码: ")
        if getpass.getpass("再输一次: ") != password:
            sys.exit("两次不一样")
    try:
        return auth.check_password(password)
    except HTTPException:
        sys.exit(f"密码要 {auth.PASSWORD_MIN}–{auth.PASSWORD_MAX} 位")


def _clean(name: str) -> str:
    try:
        return auth.clean_username(name)
    except HTTPException:
        sys.exit(f"名字要 {auth.NAME_MIN}–{auth.NAME_MAX} 位,只能用汉字、字母、数字、下划线")


def users() -> None:
    for u in db.list_users():
        saved = "有存档" if db.player_db_path(u["id"]).exists() else "还没玩过"
        print(f'{u["id"]:>4}  {u["username"]}  {u["created_at"]}  {saved}')


def adopt(name: str) -> None:
    name = _clean(name)
    source = db.DATA_DIR / db.LEGACY_DB
    if not source.exists():  # 先看有没有老存档,没有就别白建一个账号
        sys.exit(f"没找到老存档: {source}")
    user = db.get_user(auth.name_key(name))
    if user is not None and db.player_db_path(user["id"]).exists():
        sys.exit(f"{name} 已经有存档了 (登录过游戏就会有),不覆盖: {db.player_db_path(user['id'])}")
    if user is None:
        user_id = db.create_user(name, auth.name_key(name), auth.hash_password(_ask_password()),
                                 max_users=10 ** 9)
        print(f"新建了账号 {name}")
    else:
        user_id = user["id"]
    try:
        target = db.adopt_legacy_db(user_id)
    except FileNotFoundError as e:
        sys.exit(f"没找到老存档: {e}")
    except FileExistsError as e:
        sys.exit(f"{name} 已经有存档了,不覆盖: {e}")
    except sqlite3.DatabaseError as e:
        sys.exit(f"老存档读不了 ({e})。账号 {name} 留着,换一个好的 {source.name} 再跑一次")
    print(f"老存档已经复制给 {name}: {target}")


def passwd(name: str) -> None:
    user = db.get_user(auth.name_key(name))
    if user is None:
        sys.exit(f"没有这个账号: {name}")
    db.set_password(user["id"], auth.hash_password(_ask_password()))
    print(f"{user['username']} 的密码改好了")


def main(argv: list[str]) -> None:
    commands = {"users": users, "adopt": adopt, "passwd": passwd}
    if not argv or argv[0] not in commands or len(argv) != (1 if argv[0] == "users" else 2):
        sys.exit(__doc__)
    db.init_accounts()
    commands[argv[0]](*argv[1:])


if __name__ == "__main__":
    main(sys.argv[1:])
