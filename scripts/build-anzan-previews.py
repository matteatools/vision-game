"""Build small enemy-selection images; keep full-size battle artwork unchanged.

Run after adding or replacing anzan-hero's *-0.webp / *-awaken-1.webp artwork.
Requires Pillow, like build-home-thumbnails.py.
"""

from io import BytesIO
from pathlib import Path

from PIL import Image


def main():
    game = Path(__file__).resolve().parents[1] / "games" / "anzan-hero"
    output = game / "assets" / "enemy-previews"
    sources = sorted({*game.glob("*-0.webp"), *game.glob("*-awaken-1.webp")})
    if not sources:
        raise SystemExit("No enemy artwork found")
    output.mkdir(parents=True, exist_ok=True)
    total = 0
    for source in sources:
        with Image.open(source) as image:
            image.thumbnail((320, 320), Image.Resampling.LANCZOS)
            buffer = BytesIO()
            image.save(buffer, format="WEBP", quality=88, method=6)
        data = buffer.getvalue()
        target = output / source.name
        if not target.exists() or target.read_bytes() != data:
            target.write_bytes(data)
        total += len(data)
    print(f"Enemy previews: {len(sources)} images, {total:,} bytes")


if __name__ == "__main__":
    main()
