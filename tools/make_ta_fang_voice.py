"""给塔防 (ta-fang) 的英语句子录音。平时玩游戏用不到,只有改了句子或加了新题才要跑。

用 Kokoro (Apache-2.0,本地离线合成) 读出填好答案的整句,存成 mp3。
先从 https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
下载 kokoro-v1.0.onnx 和 voices-v1.0.bin 到同一个文件夹,并装好 ffmpeg,然后在仓库根目录运行:

    uv run --with kokoro-onnx --with soundfile python -m tools.make_ta_fang_voice <模型文件夹>

只会重录句子变了的题;加 --all 全部重录。
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from backend import ta_fang

OUT = Path(__file__).parent.parent / "frontend/games/ta-fang/voice"
VOICE = "af_heart"  # 美式女声
SPEED = 0.85        # 比正常说话慢一点,孩子听得清


def main() -> None:
    import soundfile
    from kokoro_onnx import Kokoro

    models = Path(sys.argv[1])
    index = OUT / "sentences.json"
    old = json.loads(index.read_text("utf-8")) if index.exists() and "--all" not in sys.argv else {}
    new = ta_fang.spoken_sentences()
    kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
    OUT.mkdir(parents=True, exist_ok=True)
    for item_id, text in new.items():
        mp3 = OUT / f"{item_id}.mp3"
        if old.get(item_id) == text and mp3.exists():
            continue
        samples, rate = kokoro.create(text, voice=VOICE, speed=SPEED, lang="en-us")
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / "a.wav"
            soundfile.write(wav, samples, rate)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-af",
                            "loudnorm=I=-16:TP=-1.5", "-ar", "24000", "-ac", "1", "-b:a", "48k",
                            str(mp3)], check=True)
        print(item_id, text)
    for mp3 in OUT.glob("*.mp3"):
        if mp3.stem not in new:
            mp3.unlink()
    index.write_text(json.dumps(new, ensure_ascii=False, indent=1) + "\n", "utf-8")


if __name__ == "__main__":
    main()
