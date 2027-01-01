"""账号、登录、这次请求是谁。

- 密码用 scrypt 算过再存 (标准库 hashlib,不用装别的)。
- 登录后发一个随机 cookie (sid),库里只存它的 SHA-256。
- /api 下面除了 /api/auth/* 都要登录:api.py 的 router 挂了 require_user,
  它会告诉 db.py 这次读写谁的存档。
- 没有找回密码。忘了就在服务器上跑 `python -m backend.manage passwd <名字>`。

环境变量:
  MATH_GAME_INVITE     设了以后,注册要填对这个邀请码 (不设就谁都能注册)
  MATH_GAME_MAX_USERS  最多多少个账号,默认 500
  MATH_GAME_ICP        备案号,写在登录页最下面 (放到国内公网上必须有)
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import threading
import time
import unicodedata
from collections import deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from . import db
from .models import Account, AuthConfig, LoginRequest, PasswordChangeRequest, RegisterRequest

COOKIE = "sid"
SESSION_SECONDS = 180 * 24 * 3600  # 登录一次管半年,孩子的平板不用老是输密码

NAME_MIN, NAME_MAX = 2, 12
PASSWORD_MIN, PASSWORD_MAX = 6, 64


# ---- 密码 ----

_SCRYPT = dict(n=2 ** 14, r=8, p=1)


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, dklen=32, **_SCRYPT)
    return "scrypt${n}${r}${p}${salt}${digest}".format(**_SCRYPT, salt=_b64(salt), digest=_b64(digest))


def verify_password(password: str, stored: str) -> bool:
    try:
        kind, n, r, p, salt, digest = stored.split("$")
        if kind != "scrypt":
            return False
        want = base64.b64decode(digest)
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt),
                             dklen=len(want), n=int(n), r=int(r), p=int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got, want)


# 名字不存在时也照样算一遍,不让人从快慢上看出名字有没有注册过
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


# ---- 名字和密码的规矩 ----

def clean_username(raw: str) -> str:
    """去掉两头空格,全角字母变半角。不合规矩抛 400 bad_username。"""
    name = unicodedata.normalize("NFKC", raw).strip()
    ok = NAME_MIN <= len(name) <= NAME_MAX and all(ch.isalnum() or ch == "_" for ch in name)
    if not ok:
        raise HTTPException(400, "bad_username")
    return name


def name_key(name: str) -> str:
    """Tom 和 tom 算同一个名字。"""
    return unicodedata.normalize("NFKC", name).strip().casefold()


def check_password(password: str) -> str:
    if not PASSWORD_MIN <= len(password) <= PASSWORD_MAX:
        raise HTTPException(400, "bad_password")
    return password


# ---- 限速:挡住猜密码和刷账号 ----
# 记在内存里,所以服务器只能开一个进程 (SQLite 本来也是)。

class Limiter:
    """同一个 key 在 window 秒里最多 limit 次。"""

    def __init__(self, limit: int, window: int):
        self.limit, self.window = limit, window
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str, now: float) -> deque[float]:
        hits = self._hits.setdefault(key, deque())
        while hits and now - hits[0] >= self.window:
            hits.popleft()
        return hits

    def blocked(self, key: str) -> bool:
        with self._lock:
            return len(self._recent(key, time.monotonic())) >= self.limit

    def hit(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._hits) > 10000:  # 不让它一直长
                self._hits = {k: q for k, q in self._hits.items() if q and now - q[-1] < self.window}
            self._recent(key, now).append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


LOGIN_BY_IP = Limiter(20, 5 * 60)        # 一个地址 5 分钟最多输错 20 次
LOGIN_BY_NAME = Limiter(10, 15 * 60)     # 一个名字 15 分钟最多输错 10 次 (换地址猜也挡得住)
REGISTER_BY_IP = Limiter(5, 60 * 60)     # 一个地址 1 小时注册 5 个
# 一个地址 10 分钟最多注册失败 20 次:挡住猜邀请码、拿注册来试哪些名字有人用
REGISTER_FAILS_BY_IP = Limiter(20, 10 * 60)
# 改密码时旧密码输错,按账号单独算:别人在登录页乱试这个名字,锁不住已经登录的人改密码
PASSWORD_BY_USER = Limiter(10, 15 * 60)
LIMITERS = (LOGIN_BY_IP, LOGIN_BY_NAME, REGISTER_BY_IP, REGISTER_FAILS_BY_IP, PASSWORD_BY_USER)


def _ip(request: Request) -> str:
    # 前面有 nginx 时,uvicorn 要带 --proxy-headers 启动,这里拿到的才是真的地址
    return request.client.host if request.client else "?"


def _throttle(*checks: tuple[Limiter, str]) -> None:
    if any(limiter.blocked(key) for limiter, key in checks):
        raise HTTPException(429, "too_many_tries")


# ---- 登录记录 ----

def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _start_session(request: Request, response: Response, user_id: int, password_hash: str) -> None:
    """password_hash 是刚才验过的那个:验完到这里之间密码被改了,就不算登录成功。"""
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    if not db.add_session(_token_hash(token), user_id, password_hash,
                          now=now, expires_at=now + SESSION_SECONDS):
        raise HTTPException(401, "wrong_login")
    response.set_cookie(
        COOKIE, token, max_age=SESSION_SECONDS, path="/", httponly=True, samesite="lax",
        secure=request.url.scheme == "https",  # 家里局域网是 http,公网走 https
    )


async def optional_user(request: Request) -> dict | None:
    """这次请求是谁发的:{id, username, password_hash},没登录是 None。"""
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    return await run_in_threadpool(db.get_session_user, _token_hash(token), now=int(time.time()))


async def require_user(user: dict | None = Depends(optional_user)) -> dict:
    """要登录才能用的接口挂这个。顺便告诉 db.py 读写谁的存档。

    必须是 async:这样 use_player 设的值才会带进后面跑接口的线程里。
    """
    if user is None:
        raise HTTPException(401, "not_logged_in")
    db.use_player(user["id"])
    return user


# ---- 接口 ----

router = APIRouter(prefix="/api/auth")


def _invite() -> str:
    return os.environ.get("MATH_GAME_INVITE", "")


def _invite_key(code: str) -> bytes:
    """邀请码不分大小写、全角半角:家长在手机上输,常被自动改成大写。"""
    return unicodedata.normalize("NFKC", code).strip().casefold().encode()


def _max_users() -> int:
    return int(os.environ.get("MATH_GAME_MAX_USERS", "500"))


@router.get("/config", response_model=AuthConfig)
def get_config() -> AuthConfig:
    return AuthConfig(invite_required=bool(_invite()), icp=os.environ.get("MATH_GAME_ICP", ""))


@router.post("/register", response_model=Account)
def register(payload: RegisterRequest, request: Request, response: Response) -> Account:
    """注册完直接算登录了。"""
    ip = _ip(request)
    _throttle((REGISTER_BY_IP, ip), (REGISTER_FAILS_BY_IP, ip))
    username = clean_username(payload.username)
    password = check_password(payload.password)
    invite = _invite()
    if invite and not hmac.compare_digest(_invite_key(payload.invite_code), _invite_key(invite)):
        REGISTER_FAILS_BY_IP.hit(ip)
        raise HTTPException(403, "bad_invite")
    try:
        if db.get_user(name_key(username)):  # 先查重名再算密码 (算密码很费 CPU)
            raise db.UserError("name_taken")
        password_hash = hash_password(password)
        user_id = db.create_user(username, name_key(username), password_hash, max_users=_max_users())
    except db.UserError as e:
        REGISTER_FAILS_BY_IP.hit(ip)
        raise HTTPException(400, e.reason)
    REGISTER_BY_IP.hit(ip)
    _start_session(request, response, user_id, password_hash)
    return Account(username=username)


@router.post("/login", response_model=Account)
def login(payload: LoginRequest, request: Request, response: Response) -> Account:
    key = name_key(payload.username)
    tries = ((LOGIN_BY_IP, _ip(request)), (LOGIN_BY_NAME, key))
    _throttle(*tries)
    user = db.get_user(key)
    if not verify_password(payload.password, user["password_hash"] if user else _DUMMY_HASH) or not user:
        for limiter, k in tries:
            limiter.hit(k)
        raise HTTPException(401, "wrong_login")  # 不说是名字错还是密码错
    _start_session(request, response, user["id"], user["password_hash"])
    return Account(username=user["username"])


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    token = request.cookies.get(COOKIE)
    if token:
        db.delete_session(_token_hash(token))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me", response_model=Account)
def me(user: dict = Depends(require_user)) -> Account:
    return Account(username=user["username"])


@router.post("/password", response_model=Account)
def change_password(payload: PasswordChangeRequest, request: Request,
                    user: dict = Depends(require_user)) -> Account:
    """改密码。这台设备接着用,别的设备要重新登录。"""
    tries = (PASSWORD_BY_USER, str(user["id"]))
    _throttle(tries)
    if not verify_password(payload.old_password, user["password_hash"]):
        PASSWORD_BY_USER.hit(tries[1])
        raise HTTPException(400, "wrong_password")
    new = check_password(payload.new_password)
    db.set_password(user["id"], hash_password(new),
                    keep_session=_token_hash(request.cookies.get(COOKIE, "")))
    return Account(username=user["username"])
