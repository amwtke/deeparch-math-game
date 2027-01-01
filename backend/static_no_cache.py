"""Static file server that always sets Cache-Control: no-store.

Why: mobile Chrome aggressively caches /js/*.js, so incremental fixes
don't reach the kid's device until a manual cache clear. This makes
every fetch revalidate.
"""
from __future__ import annotations

from starlette.staticfiles import StaticFiles


class NoCacheStaticFiles(StaticFiles):
    """StaticFiles + Cache-Control: no-store on every response."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-store, must-revalidate"
        return response


class FontStaticFiles(StaticFiles):
    """字体文件名是内容算出来的,不会变,让浏览器一直存着;fonts.css 每次问一下有没有变。"""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        forever = path.endswith(".woff2") and response.status_code == 200
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable" if forever else "no-cache"
        return response
