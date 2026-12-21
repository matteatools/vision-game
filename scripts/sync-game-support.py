"""Generate the small recovery shell on published game entry pages.

Also refresh local JS/CSS cache URLs when their content changes, including imports.
No images, screenshots, logs, or deployment are produced by this script.
"""
import hashlib
import html
import json
import os
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
EXTRAS = ["games/pyoko-harvest/classic.html", "games/number-bubbles/classic.html",
          "games/total-ten/classic.html", "games/anzan-hero/flash-training/index.html",
          "games/anzan-hero/online/index.html", "games/kemono-karate/online/index.html",
          "games/kemono-karate/online/dojo.html"]
ONLINE_KEYS = {"magic-gems": "puzzle-duel:gems", "post-office": "puzzle-duel:post",
               "pyoko-harvest": "pyoko-harvest:online", "color-ghosts": "",
               "total-ten": "", "classroom-werewolf": "",
               "anzan-hero-online": "anzan-coop-session", "kemono-karate-online": "kemono-karate:pending-room"}
OPTIONAL = {"online.js", "bgm.js", "title-park-link.js", "text-flow-fixes.js", "gameplay-fixes.js", "game-analytics.js"}


def read(path):
    return path.read_bytes().decode("utf-8-sig")


def write(path, text):
    data = text.encode("utf-8")
    if path.read_bytes() != data:
        path.write_bytes(data)


def shell(page, selector):
    base = re.search(r'<base\b[^>]*href=["\']([^"\']+)', read(page), re.I)
    base_dir = (page.parent / base[1]).resolve() if base else page.parent
    prefix = Path(os.path.relpath(ROOT, base_dir)).as_posix() + "/"
    retry = page.relative_to(base_dir).as_posix() if base else ''
    slug = page.relative_to(ROOT / "games").parts[0]
    if page.name == 'classic.html':
        slug += '-classic'
    elif page.parent.name == 'flash-training':
        slug += '-flash-training'
    elif page.parent.name == 'online':
        slug += '-online'
    lifecycle = f'<script src="{prefix}assets/game-lifecycle.js" data-game="{slug}" data-game-critical></script>\n'
    online = ''
    if slug in ONLINE_KEYS:
        title_dir = ROOT / 'games' / slug.removesuffix('-online')
        title = Path(os.path.relpath(title_dir / 'index.html', base_dir)).as_posix()
        online = f'<script src="{prefix}assets/game-online.js" data-game="{slug}" data-title="{title}" data-session-keys="{ONLINE_KEYS[slug]}" data-game-critical></script>\n'
    wait = ' data-wait-for-ready' if page.parent.name == 'mentaru-shindan' else ''
    head = (f'<!-- game-support-head -->\n'
            f'<script src="{prefix}assets/game-boot.js" data-ready-selector="{html.escape(selector, quote=True)}"{wait}></script>\n'
            f'<script src="{prefix}assets/game-storage.js" data-game-critical></script>\n'
            f'{lifecycle}{online}'
            '<!-- /game-support-head -->')
    panel = f'''<!-- game-support-panel -->
<style id="game-boot-style">#game-boot[hidden]{{display:none!important}}#game-boot a{{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 18px;border:2px solid #24646b;border-radius:12px;background:#fff;color:#174c53;text-decoration:none;font:bold 16px/1.5 sans-serif;box-sizing:border-box}}#game-boot a:focus-visible{{outline:3px solid #d47800;outline-offset:4px}}</style>
<section id="game-boot" data-state="loading" role="status" aria-live="polite" aria-label="ゲームの よみこみ" style="position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:#f3faf6;color:#173b40;font:16px/1.8 sans-serif;text-align:center;overflow:auto">
<div style="max-width:480px"><p data-boot-message style="font:inherit;color:inherit;margin:0 0 20px">ゲームを よみこんでいます。</p><nav aria-label="よみこめないとき" style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center"><a data-boot-retry href="{retry}">もういちど よみこむ</a><a data-boot-home href="{prefix}index.html#games">ゲームパークへ もどる</a></nav><noscript><p>あそぶには JavaScriptを ゆうこうにしてね。</p></noscript></div>
</section>
<!-- /game-support-panel -->'''
    return head, panel


def integrate(page, selector):
    text = read(page)
    head, panel = shell(page, selector)
    for name, block, tag in [("head", head, "head"), ("panel", panel, "body")]:
        pattern = rf'<!-- game-support-{name} -->[\s\S]*?<!-- /game-support-{name} -->'
        if name == 'head' and re.search(r'<base\b', text, re.I):
            text = re.sub(pattern + r'\s*', '', text)
            text = re.sub(r'<base\b[^>]*>\s*', lambda m: m[0].rstrip() + '\n' + block + '\n', text, count=1, flags=re.I)
        elif re.search(pattern, text):
            text = re.sub(pattern, lambda _: block, text)
        else:
            text = re.sub(rf'<{tag}\b[^>]*>', lambda m: m[0] + "\n" + block + "\n", text, count=1, flags=re.I)

    def critical(match):
        tag = match[0]
        url = re.search(r'(?:src|href)=["\']([^"\']+)', tag)
        if not url or url[1].startswith(("https:", "http:", "//")):
            return tag
        name = Path(urlsplit(url[1]).path).name
        needed = (tag.startswith("<script") and name not in OPTIONAL and name != "game-boot.js") or (tag.startswith("<link") and 'rel="stylesheet"' in tag)
        if needed and "data-game-critical" not in tag:
            return tag.rstrip('>/ ').replace('/ data-game-critical', ' data-game-critical') + " data-game-critical>"
        return tag

    text = re.sub(r'<(?:script|link)\b[^>]*>', critical, text)
    write(page, text)


def refresh_urls(paths):
    # Hash normalized dependency trees, so circular module imports stay stable.
    sources, edges = {}, {}
    quoted = re.compile(
        r'\brequire\s*\(\s*["\'][^"\']*["\']\s*\)|'
        r'(?<!\\)(["\'`])([^"\'`\\\s<>]+\.(?:js|css)(?:\?[^"\'`\\\s<>]*)?)\1'
    )
    def target_for(path, value):
        # CommonJS resolves filenames, so leave require() paths alone.
        if value is None:
            return None
        url = urlsplit(value)
        if url.scheme or url.netloc or not url.path or "${" in url.path:
            return None
        base = re.search(r'<base\b[^>]*href=["\']([^"\']+)', sources.get(path, ''), re.I) if path.suffix == '.html' else None
        parent = (path.parent / base[1]).resolve() if base else path.parent
        target = (parent / unquote(url.path)).resolve()
        if not target.is_relative_to(ROOT) or not target.is_file():
            return None
        # This document's CSS is also serialized in its hydration payload.
        if "mentaru-shindan" in path.parts and target.suffix == ".css":
            return None
        return target

    def version(value, digest=None):
        url = urlsplit(value)
        query = [part for part in url.query.split("&") if part and not part.startswith("v=")]
        if digest:
            query.append("v=" + digest)
        return url.path + ("?" + "&".join(query) if query else "") + ("#" + url.fragment if url.fragment else "")

    def visit(path):
        if path in sources:
            return
        sources[path] = read(path)
        edges[path] = set()
        for match in quoted.finditer(sources[path]):
            target = target_for(path, match[2])
            if target:
                edges[path].add(target)
                visit(target)
    for path in paths:
        visit(path)
    normalized = {path: quoted.sub(lambda m: m[1] + version(m[2]) + m[1] if target_for(path, m[2]) else m[0], text)
                  for path, text in sources.items()}
    def digest(path):
        seen = set()
        def collect(node):
            if node in seen:
                return
            seen.add(node)
            for dependency in edges[node]:
                collect(dependency)
        collect(path)
        value = hashlib.sha256()
        for node in sorted(seen):
            value.update(node.relative_to(ROOT).as_posix().encode())
            value.update(b"\0")
            value.update(normalized[node].encode("utf-8"))
        return value.hexdigest()[:12]
    hashes = {path: digest(path) for path in sources}
    for path, source in sources.items():
        def replace(match):
            target = target_for(path, match[2])
            return match[1] + version(match[2], hashes[target]) + match[1] if target else match[0]
        text = quoted.sub(replace, source)
        if text != source:
            write(path, text)


def main():
    games = json.loads(read(ROOT / "data/games.json"))
    entries = [ROOT / "games" / game["slug"] / "index.html" for game in games if game["published"]]
    entries += [ROOT / name for name in EXTRAS]
    for page in entries:
        # Root-rendered games need a rendered control; static games wait for all
        # critical scripts and DOMContentLoaded before their control counts.
        text = read(page)
        selector = "#root button" if 'id="root"' in text else "button"
        if page.parent.name == "anzan-hero":
            selector = "#titleStart"
        if page.parent.name == "robot-factory":
            selector = "#root .title-overlay button"
        if page.parent.name == "agent":
            selector = "#app #practice"
        if page.parent.name == "otsukai-quest":
            selector = "#app [data-action=practice]"
        integrate(page, selector)
    refresh_urls(entries)
    print(f"Game recovery shells and cache URLs: {len(entries)} pages")


if __name__ == "__main__":
    main()
