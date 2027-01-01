"""账号、登录、每人各自的存档。

这里用 site 这个 fixture:真的要登录。别的测试文件用 client,当作已经登录了。
"""
from __future__ import annotations

import sqlite3

import pytest

from backend import auth, db, manage

GOOD = {"a": 8, "b": 5, "user_answer": 13, "elapsed_ms": 3000, "used_hint": False, "current_combo": 0}


def _register(device, name="小明", password="abc12345", **extra):
    return device.post("/api/auth/register", json={"username": name, "password": password, **extra})


def _login(device, name="小明", password="abc12345"):
    return device.post("/api/auth/login", json={"username": name, "password": password})


# ---- 没登录什么都碰不到 ----

def test_pages_send_you_to_login(site):
    device = site()
    for page in ("/", "/dashboard"):
        r = device.get(page)
        assert r.status_code == 303 and r.headers["location"] == "/login"
    assert device.get("/login").status_code == 200


# 不登录也能碰的接口就这几个。加新接口时不用改这里,除非它真的不需要登录
OPEN_TO_ALL = {
    ("GET", "/api/auth/config"), ("POST", "/api/auth/register"),
    ("POST", "/api/auth/login"), ("POST", "/api/auth/logout"),
    ("GET", "/login"),
}
SENDS_TO_LOGIN = {("GET", "/"), ("GET", "/dashboard")}


def test_every_endpoint_needs_login(site):
    """看整个 app 而不是只看 api.py:哪天在别处加了接口忘了挂 require_user,这里会红。"""
    from fastapi.routing import APIRoute
    from backend.main import app
    device = site()
    checked = 0
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue  # 静态文件
        for method in route.methods:
            if (method, route.path) in OPEN_TO_ALL:
                continue
            r = device.request(method, route.path, json={})
            want = 303 if (method, route.path) in SENDS_TO_LOGIN else 401
            assert r.status_code == want, (method, route.path)
            checked += 1
    assert checked > 25
    assert not (db.DATA_DIR / "players").exists()  # 没登录的人不会让服务器建出存档


def test_each_request_starts_with_no_player(site):
    """上一个请求是谁,不会留给下一个请求。"""
    import anyio
    from backend.main import _NobodyYet
    seen = []

    async def inner(scope, receive, send):
        seen.append(db._player.get())

    async def run():
        db.use_player(42)  # 假装同一条连接上刚处理过 42 号的请求
        await _NobodyYet(inner)({"type": "http"}, None, None)

    anyio.run(run)
    assert seen == [None]


def test_login_page_sends_you_home_when_logged_in(site):
    device = site()
    _register(device)
    r = device.get("/login")
    assert r.status_code == 303 and r.headers["location"] == "/"
    assert "/games/diao-yu/game.js" in device.get("/").text


# ---- 注册 ----

def test_register_logs_you_in(site):
    device = site()
    r = _register(device)
    assert r.status_code == 200 and r.json() == {"username": "小明"}
    assert device.get("/api/auth/me").json() == {"username": "小明"}
    assert device.get("/api/state").json()["total_coins"] == 0


def test_cookie_is_secure_over_https(site):
    from fastapi.testclient import TestClient
    from backend.main import app
    https = TestClient(app, base_url="https://testserver", follow_redirects=False)
    assert "secure" in _register(https).headers["set-cookie"].lower()
    assert "secure" not in _register(site(), name="小红").headers["set-cookie"].lower()  # 家里局域网是 http


def test_cookie_is_httponly_and_password_is_not_stored(site):
    device = site()
    r = _register(device, password="secret-pw-1")
    cookie = r.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    token = device.cookies[auth.COOKIE]
    raw = (db.DATA_DIR / "accounts.db").read_bytes()
    assert b"secret-pw-1" not in raw and token.encode() not in raw


@pytest.mark.parametrize("name", ["a", "x" * 13, "有 空格", "a/b", "../etc", "<b>", ""])
def test_bad_usernames(site, name):
    r = _register(site(), name=name)
    assert r.status_code == 400 and r.json()["detail"] == "bad_username"


@pytest.mark.parametrize("password", ["12345", "x" * 65])
def test_bad_passwords(site, password):
    r = _register(site(), password=password)
    assert r.status_code == 400 and r.json()["detail"] == "bad_password"


def test_same_name_in_other_case_is_taken(site):
    _register(site(), name="Tom")
    r = _register(site(), name="tom")
    assert r.status_code == 400 and r.json()["detail"] == "name_taken"
    assert _login(site(), name="TOM").status_code == 200


def test_invite_code(site, monkeypatch):
    monkeypatch.setenv("MATH_GAME_INVITE", "芝麻开门")
    device = site()
    assert device.get("/api/auth/config").json()["invite_required"] is True
    assert _register(device).json()["detail"] == "bad_invite"
    assert _register(device, invite_code="错的").status_code == 403
    assert _register(device, invite_code="芝麻开门").status_code == 200


def test_invite_code_ignores_case_and_spaces(site, monkeypatch):
    monkeypatch.setenv("MATH_GAME_INVITE", "Ab12cd")
    assert _register(site(), invite_code=" AB12CD ").status_code == 200
    assert _register(site(), name="小红", invite_code="ａｂ１２ｃｄ").status_code == 200  # 全角
    assert _register(site(), name="小刚", invite_code="ab12c").status_code == 403


def test_login_needs_no_invite_code(site, monkeypatch):
    _register(site())
    monkeypatch.setenv("MATH_GAME_INVITE", "芝麻开门")   # 后来才开的邀请码,老账号照常登录
    assert _login(site()).status_code == 200


def test_guessing_the_invite_code_gets_blocked(site, monkeypatch):
    monkeypatch.setenv("MATH_GAME_INVITE", "芝麻开门")
    device = site()
    for _ in range(auth.REGISTER_FAILS_BY_IP.limit):
        assert _register(device, invite_code="瞎猜").status_code == 403
    assert _register(device, invite_code="瞎猜").status_code == 429
    assert _register(device, invite_code="芝麻开门").status_code == 429  # 这会儿对的也要等一等


def test_probing_for_taken_names_gets_blocked(site, monkeypatch):
    _register(site())
    hashed = []
    monkeypatch.setattr(auth, "hash_password", lambda pw: hashed.append(pw) or "x")
    for _ in range(auth.REGISTER_FAILS_BY_IP.limit):
        assert _register(site()).json()["detail"] == "name_taken"
    assert _register(site()).status_code == 429
    assert hashed == []  # 名字有人用了就不去算密码,省得被人拿来耗 CPU


def test_no_invite_needed_by_default(site):
    assert site().get("/api/auth/config").json() == {"invite_required": False, "icp": ""}


def test_icp_number_for_the_login_page(site, monkeypatch):
    monkeypatch.setenv("MATH_GAME_ICP", "京ICP备00000000号")
    assert site().get("/api/auth/config").json()["icp"] == "京ICP备00000000号"


def test_account_limit(site, monkeypatch):
    monkeypatch.setenv("MATH_GAME_MAX_USERS", "2")
    assert _register(site(), name="one").status_code == 200
    assert _register(site(), name="two").status_code == 200
    assert _register(site(), name="three").json()["detail"] == "full"


def test_register_is_rate_limited(site):
    for i in range(auth.REGISTER_BY_IP.limit):
        assert _register(site(), name=f"kid{i}").status_code == 200
    r = _register(site(), name="onemore")
    assert r.status_code == 429 and r.json()["detail"] == "too_many_tries"


# ---- 登录、退出 ----

def test_login_and_logout(site):
    _register(site())
    device = site()
    assert _login(device).status_code == 200
    assert device.get("/api/state").status_code == 200
    assert device.post("/api/auth/logout").status_code == 200
    assert device.get("/api/state").status_code == 401


def test_logout_kills_the_cookie_on_the_server(site):
    device = site()
    _register(device)
    token = device.cookies[auth.COOKIE]
    device.post("/api/auth/logout")
    thief = site()
    thief.cookies.set(auth.COOKIE, token)
    assert thief.get("/api/state").status_code == 401


def test_wrong_password_and_unknown_name_look_the_same(site):
    _register(site())
    wrong = _login(site(), password="not-it-123")
    unknown = _login(site(), name="没这个人")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "wrong_login"}


def test_made_up_cookie_does_not_work(site):
    device = site()
    device.cookies.set(auth.COOKIE, "made-up")
    assert device.get("/api/state").status_code == 401


def test_expired_session(site, monkeypatch):
    device = site()
    _register(device)
    cookie = {"cookie": f"sid={device.cookies['sid']}"}
    fresh = site()  # 自己带 cookie:浏览器到期会不发,这里要测的是服务器不认
    assert fresh.get("/api/state", headers=cookie).status_code == 200
    later = auth.time.time() + auth.SESSION_SECONDS + 1
    monkeypatch.setattr(auth.time, "time", lambda: later)
    assert fresh.get("/api/state", headers=cookie).status_code == 401


def test_old_logins_are_dropped_when_there_are_too_many(site, monkeypatch):
    monkeypatch.setattr(db, "MAX_SESSIONS_PER_USER", 3)
    first = site()
    _register(first)
    devices = [site() for _ in range(3)]
    for d in devices:
        assert _login(d).status_code == 200
    assert first.get("/api/state").status_code == 401       # 最早的那台被挤掉
    assert all(d.get("/api/state").status_code == 200 for d in devices)


def test_login_does_not_count_if_password_changed_meanwhile(site):
    """验完旧密码、还没记下登录的那一瞬间密码被改了:这次登录不算。"""
    _register(site())
    user = db.get_user(auth.name_key("小明"))
    db.set_password(user["id"], auth.hash_password("new-pw-123"))
    assert db.add_session("t" * 64, user["id"], user["password_hash"], now=0, expires_at=10 ** 10) is False
    assert db.get_session_user("t" * 64, now=1) is None


def test_guessing_passwords_gets_blocked_but_good_logins_do_not(site):
    _register(site())
    for _ in range(30):  # 正常登录多少次都行
        assert _login(site()).status_code == 200
    for _ in range(auth.LOGIN_BY_NAME.limit):
        assert _login(site(), password="guess-123").status_code == 401
    assert _login(site(), password="guess-123").status_code == 429
    assert _login(site()).status_code == 429  # 这会儿对的也要等一等


# ---- 改密码 ----

def test_change_password(site):
    tablet, phone = site(), site()
    _register(tablet)
    _login(phone)
    bad = tablet.post("/api/auth/password", json={"old_password": "nope-123", "new_password": "new-pw-123"})
    assert bad.status_code == 400 and bad.json()["detail"] == "wrong_password"
    short = tablet.post("/api/auth/password", json={"old_password": "abc12345", "new_password": "1"})
    assert short.json()["detail"] == "bad_password"
    ok = tablet.post("/api/auth/password", json={"old_password": "abc12345", "new_password": "new-pw-123"})
    assert ok.status_code == 200
    assert tablet.get("/api/state").status_code == 200   # 这台接着用
    assert phone.get("/api/state").status_code == 401    # 别的设备要重新登录
    assert _login(site()).status_code == 401
    assert _login(site(), password="new-pw-123").status_code == 200


def test_strangers_cannot_lock_you_out_of_changing_password(site):
    tablet = site()
    _register(tablet)
    for _ in range(auth.LOGIN_BY_NAME.limit):     # 别人在登录页乱试这个名字
        _login(site(), password="guess-123")
    assert _login(site()).status_code == 429
    ok = tablet.post("/api/auth/password", json={"old_password": "abc12345", "new_password": "new-pw-123"})
    assert ok.status_code == 200                  # 已经登录的这台照样能改


def test_guessing_the_old_password_gets_blocked(site):
    tablet = site()
    _register(tablet)
    wrong = {"old_password": "guess-123", "new_password": "new-pw-123"}
    for _ in range(auth.PASSWORD_BY_USER.limit):
        assert tablet.post("/api/auth/password", json=wrong).status_code == 400
    assert tablet.post("/api/auth/password", json=wrong).status_code == 429
    assert _login(site()).status_code == 200      # 登录不受连累


# ---- 每人各自的存档 ----

def test_players_do_not_share_progress(site):
    ming, hong = site(), site()
    _register(ming, name="小明")
    _register(hong, name="小红")
    for _ in range(3):
        assert ming.post("/api/answer", json=GOOD).json()["correct"] is True
    ming.post("/api/diao-yu/catch", json={"kind": "clown", "count": 1})

    assert ming.get("/api/state").json()["total_correct"] == 3
    assert ming.get("/api/stats").json()["total_questions"] == 3
    assert ming.get("/api/diao-yu/album").json()["caught"] == {"clown": 1}

    state = hong.get("/api/state").json()
    assert state["total_coins"] == 0 and state["total_correct"] == 0 and state["today_done"] == 0
    assert hong.get("/api/stats").json()["total_questions"] == 0
    assert hong.get("/api/diao-yu/album").json()["caught"] == {}


def test_reset_only_clears_your_own(site):
    ming, hong = site(), site()
    _register(ming, name="小明")
    _register(hong, name="小红")
    ming.post("/api/answer", json=GOOD)
    hong.post("/api/answer", json=GOOD)
    hong.post("/api/reset")
    assert hong.get("/api/state").json()["total_correct"] == 0
    assert ming.get("/api/state").json()["total_correct"] == 1


def test_same_account_on_two_devices_shares_progress(site):
    tablet, phone = site(), site()
    _register(tablet)
    _login(phone)
    tablet.post("/api/answer", json=GOOD)
    assert phone.get("/api/state").json()["total_correct"] == 1


def test_no_player_means_error_not_someone_elses_save(site):
    db.use_player(None)
    with pytest.raises(RuntimeError):
        db.get_player_state()


# ---- 管理工具 ----

def _old_single_player_db(coins=777):
    path = db.DATA_DIR / db.LEGACY_DB
    conn = sqlite3.connect(path)
    conn.executescript(f"""
        CREATE TABLE player_state (id INTEGER PRIMARY KEY, total_coins INTEGER DEFAULT 0,
            total_correct INTEGER DEFAULT 0, total_answered INTEGER DEFAULT 0,
            best_combo INTEGER DEFAULT 0, badges TEXT DEFAULT '{{}}');
        INSERT INTO player_state (id, total_coins) VALUES (1, {coins});
    """)
    conn.commit()
    conn.close()
    return path


def test_adopt_gives_the_old_save_to_an_account(site, monkeypatch, capsys):
    old = _old_single_player_db()
    before = old.read_bytes()
    monkeypatch.setenv("MATH_GAME_PASSWORD", "family-pw-1")
    manage.main(["adopt", "暖暖"])

    device = site()
    assert _login(device, name="暖暖", password="family-pw-1").status_code == 200
    state = device.get("/api/state").json()
    assert state["total_coins"] == 777
    assert state["owned_cosmetics"] == []      # 老库缺的字段补上了
    assert old.read_bytes() == before          # 原来的文件没动

    other = site()
    _register(other, name="别人")
    assert other.get("/api/state").json()["total_coins"] == 0

    with pytest.raises(SystemExit):            # 再来一次不会覆盖
        manage.main(["adopt", "暖暖"])
    assert device.get("/api/state").json()["total_coins"] == 777


def test_adopt_without_old_save(site, monkeypatch):
    monkeypatch.setenv("MATH_GAME_PASSWORD", "family-pw-1")
    with pytest.raises(SystemExit):
        manage.main(["adopt", "暖暖"])
    assert db.list_users() == []               # 没有老存档就不白建账号


def test_adopt_broken_old_save_leaves_nothing_behind(site, monkeypatch):
    (db.DATA_DIR / db.LEGACY_DB).write_bytes(b"this is not a database" * 100)
    monkeypatch.setenv("MATH_GAME_PASSWORD", "family-pw-1")
    with pytest.raises(SystemExit):
        manage.main(["adopt", "暖暖"])
    assert not list((db.DATA_DIR / "players").glob("*"))   # 没留下半个存档

    (db.DATA_DIR / db.LEGACY_DB).unlink()
    _old_single_player_db()
    manage.main(["adopt", "暖暖"])               # 换成好的再跑就行
    device = site()
    assert _login(device, name="暖暖", password="family-pw-1").status_code == 200
    assert device.get("/api/state").json()["total_coins"] == 777


def test_adopt_refuses_once_the_account_has_played(site, monkeypatch):
    _old_single_player_db()
    device = site()
    _register(device, name="暖暖")
    device.get("/api/state")                     # 登录过游戏,已经有一份空存档
    with pytest.raises(SystemExit):
        manage.main(["adopt", "暖暖"])
    assert device.get("/api/state").json()["total_coins"] == 0


def test_adopted_save_is_already_upgraded(site, monkeypatch):
    """复制过来的老存档当场补好字段,不靠服务器下次启动。"""
    _old_single_player_db()
    monkeypatch.setenv("MATH_GAME_PASSWORD", "family-pw-1")
    manage.main(["adopt", "暖暖"])
    user = db.get_user(auth.name_key("暖暖"))
    with sqlite3.connect(db.player_db_path(user["id"])) as conn:
        cols = {row[1] for row in conn.execute("PRAGMA table_info(player_state)")}
    assert {"owned_cosmetics", "gems", "equipped_rod"} <= cols


def test_passwd_resets_a_forgotten_password(site, monkeypatch, capsys):
    device = site()
    _register(device)
    monkeypatch.setenv("MATH_GAME_PASSWORD", "reset-pw-1")
    manage.main(["passwd", "小明"])
    assert device.get("/api/state").status_code == 401   # 所有设备都要重新登录
    assert _login(site(), password="reset-pw-1").status_code == 200
    manage.main(["users"])
    assert "小明" in capsys.readouterr().out


# ---- 放到公网上 ----

def test_frontend_loads_nothing_from_other_sites():
    """字体、脚本都要在自己服务器上:国内拿不到 Google Fonts 和国外 CDN,家里断网时也要能玩。"""
    import re
    from pathlib import Path
    allowed = ("http://www.w3.org/", "https://beian.miit.gov.cn/")  # SVG 的命名空间、备案号的链接
    root = Path(__file__).parent.parent / "frontend"
    for path in root.rglob("*"):
        if path.suffix not in (".html", ".css", ".js", ".mjs", ".svg", ".json") or "vendor" in path.parts:
            continue
        text = path.read_text(encoding="utf-8")
        for url in re.findall(r"https?://[^\s'\")]+", text):
            assert url.startswith(allowed), f"{path.relative_to(root)} 引用了外面的网址 {url}"
        # 不写 http: 直接 // 开头的也算 (src="//cdn.example.com/a.js"、url(//fonts.example.com/..))
        for url in re.findall(r"""(?:["'(=]\s*)(//[a-z0-9-]+\.[a-z][^\s'")]*)""", text, flags=re.I):
            raise AssertionError(f"{path.relative_to(root)} 引用了外面的网址 {url}")
