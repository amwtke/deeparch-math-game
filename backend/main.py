"""FastAPI 应用入口。挂载静态文件 + API 路由。"""
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.responses import FileResponse, RedirectResponse

from . import db
from .api import router as api_router
from .auth import optional_user, router as auth_router
from .static_no_cache import FontStaticFiles, NoCacheStaticFiles

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """启动时建好账号表。每个玩家自己的存档第一次用到时才建。"""
    db.init_accounts()
    print("✓ 数据目录:", db.DATA_DIR)
    yield


app = FastAPI(
    title="凑十大冒险",
    description="一年级进位加法游戏后端",
    version="0.1.0",
    lifespan=lifespan,
)

class _NobodyYet:
    """每个请求开头先记成"没有玩家",等 require_user 认出人来再设。

    同一条连接上接着来的请求可能沿用上一个请求的上下文,不清掉的话,
    一个忘了挂 require_user 的接口会读到上一个人的存档,而不是报错。
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        db.use_player(None)
        await self.app(scope, receive, send)


app.add_middleware(_NobodyYet)

# 前端和接口同源,不开 CORS:别的网站不能替登录的孩子发请求
app.include_router(auth_router)
app.include_router(api_router)


# 显式路由 / 和 /dashboard,确保返回 HTML 文件。
# 和静态资源一样不让浏览器缓存:否则加了新游戏后,平板拿到新的 games-manifest.js
# 却还用着旧的 index.html (里面没有新游戏的 <script>),点进去就是"模块不存在"。
_NO_STORE = {"Cache-Control": "no-store"}


def _page(name: str, user: dict | None):
    """要登录才能看的页面。没登录就去登录页。"""
    if user is None:
        return RedirectResponse("/login", status_code=303)
    return FileResponse(FRONTEND_DIR / name, headers=_NO_STORE)


@app.get("/")
def index(user: dict | None = Depends(optional_user)):
    return _page("index.html", user)


@app.get("/dashboard")
def dashboard(user: dict | None = Depends(optional_user)):
    return _page("dashboard.html", user)


@app.get("/login")
def login_page(user: dict | None = Depends(optional_user)):
    if user is not None:
        return RedirectResponse("/", status_code=303)
    return FileResponse(FRONTEND_DIR / "login.html", headers=_NO_STORE)


# 静态资源 (CSS / JS / 游戏)。挂在最后,/css/* /js/* /games/* 走这里。
# NoCacheStaticFiles 加 Cache-Control: no-store,避免移动端缓存老 JS。
app.mount("/css", NoCacheStaticFiles(directory=FRONTEND_DIR / "css"), name="css")
app.mount("/js", NoCacheStaticFiles(directory=FRONTEND_DIR / "js"), name="js")
app.mount("/games", NoCacheStaticFiles(directory=FRONTEND_DIR / "games"), name="games")
# 字体不会变,让浏览器缓存
app.mount("/fonts", FontStaticFiles(directory=FRONTEND_DIR / "fonts"), name="fonts")
