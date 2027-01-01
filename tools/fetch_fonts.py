"""把游戏用的网络字体下载到 frontend/fonts/,并生成 frontend/fonts/fonts.css。

为什么: 以前字体是从 fonts.googleapis.com 现拿的,在国内经常拿不到或者很慢。
放在自己的服务器上,不联网 (只在家里局域网) 也能用。

用法 (要能连上 Google Fonts;字体已经在仓库里,只有换字体时才要重跑):

    uv run python tools/fetch_fonts.py

中文字体 (ZCOOL KuaiLe) 是切成一百来个小文件的,浏览器只拿页面上用到的那几个。
四种字体都是 SIL Open Font License,可以自己放。
"""
from __future__ import annotations

import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent.parent / "frontend"
CSS_URL = ("https://fonts.googleapis.com/css2?family=Press+Start+2P&family=ZCOOL+KuaiLe"
           "&family=VT323&family=Inter:wght@400;500;600&display=swap")
# 装成新浏览器,Google 才给 woff2 和切好的小文件
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")
CJK = {"ZCOOL KuaiLe"}              # 这些字体所有小文件都要
LATIN = {"latin", "latin-ext"}      # 别的字体只要拉丁字母,不要西里尔、希腊、越南文

# 中文字体切出来的小文件前面没有 /* 名字 */ 这一行,所以它是可有可无的
BLOCK = re.compile(r"(?:/\* (?P<subset>[^*]+?) \*/\s*)?@font-face\s*\{(?P<body>[^}]+)\}")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def main() -> None:
    css = fetch(CSS_URL).decode()
    out, files = [], 0
    for m in BLOCK.finditer(css):
        subset, body = m["subset"] or "中文", m["body"]
        family = re.search(r"font-family:\s*'([^']+)'", body)[1]
        if family not in CJK and subset not in LATIN:
            continue
        url = re.search(r"url\((https://[^)]+\.woff2)\)", body)[1]
        folder = family.lower().replace(" ", "-")
        target = ROOT / "fonts" / folder / url.rsplit("/", 1)[1]
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(fetch(url))
            files += 1
        local = f"/fonts/{folder}/{target.name}"
        out.append(f"/* {family} · {subset} */\n@font-face {{{body.replace(url, local)}}}\n")
    if not out:
        raise SystemExit("Google Fonts 返回的样式认不出来,格式可能变了")
    (ROOT / "fonts" / "fonts.css").write_text(
        "/* 自己服务器上的字体。tools/fetch_fonts.py 生成的,别手改 */\n\n" + "\n".join(out))
    print(f"{len(out)} 段 @font-face,新下载 {files} 个文件")


if __name__ == "__main__":
    main()
