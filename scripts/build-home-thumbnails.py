"""Build compact quick-picker images from the published games' title images.

Requires Pillow. Run before build-site.ps1 when adding games or changing titles.
"""

import json
import re
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "assets" / "home" / "quick"


def main() -> None:
    games = json.loads((ROOT / "data" / "games.json").read_text(encoding="utf-8"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    count = source_bytes = thumbnail_bytes = 0

    for game in games:
        if not game.get("published"):
            continue
        slug = game["slug"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(f"Invalid game slug: {slug}")
        source = (ROOT / re.split(r"[?#]", game["titleImage"], maxsplit=1)[0]).resolve()
        if not source.is_relative_to(ROOT):
            raise ValueError(f"Title image is outside the repository: {source}")

        with Image.open(source) as image:
            thumbnail = ImageOps.contain(image.convert("RGB"), (320, 200), Image.Resampling.LANCZOS)
            encoded = BytesIO()
            thumbnail.save(encoded, "WEBP", quality=74, method=6)
        content = encoded.getvalue()
        target = OUTPUT / f"{slug}.webp"
        if not target.exists() or target.read_bytes() != content:
            target.write_bytes(content)
        count += 1
        source_bytes += source.stat().st_size
        thumbnail_bytes += len(content)

    print(f"Built {count} quick-picker images: {source_bytes:,} -> {thumbnail_bytes:,} bytes.")


if __name__ == "__main__":
    main()
