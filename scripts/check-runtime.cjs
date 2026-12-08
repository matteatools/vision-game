const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const games = JSON.parse(fs.readFileSync(path.join(root, 'data/games.json'), 'utf8')).filter(game => game.published);
for (const game of games) {
    const file = path.join(root, 'games', game.slug, 'index.html');
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /<script[^>]+game-boot\.js\?v=[^>]+data-ready-selector=/, game.slug + ': recovery controller');
    assert.match(html, /<script[^>]+game-storage\.js\?v=[^>]+data-game-critical/, game.slug + ': storage dependency');
    assert.match(html, /<script[^>]+game-lifecycle\.js\?v=[^>]+data-game-critical/, game.slug + ': interruption support');
    assert.match(html, /id="game-boot"[^>]+data-state="loading"/, game.slug + ': static recovery shell');
    assert.match(html, /data-boot-retry href=""/, game.slug + ': retry preserves URL parameters');
    assert.match(html, /data-boot-home href="\.\.\/\.\.\/index\.html#games"/, game.slug + ': same-site return');
    for (const match of html.matchAll(/<(?:script|link)\b[^>]*data-game-critical[^>]*>/g)) {
        const value = /(?:src|href)="([^"]+)"/.exec(match[0])?.[1];
        if (!value || /^https?:/.test(value)) continue;
        const target = path.resolve(path.dirname(file), value.split(/[?#]/)[0]);
        assert.ok(target.startsWith(root + path.sep) && fs.existsSync(target), `${game.slug}: missing dependency ${value}`);
    }
}
console.log(`Runtime wiring check passed: ${games.length} published games.`);
const onlinePages = ['magic-gems/index.html','post-office/index.html','pyoko-harvest/index.html',
    'color-ghosts/index.html','total-ten/index.html','classroom-werewolf/index.html',
    'anzan-hero/online/index.html','kemono-karate/online/index.html','kemono-karate/online/dojo.html'];
for (const entry of onlinePages) {
    const file = path.join(root,'games',entry), html = fs.readFileSync(file,'utf8');
    assert.match(html, /<script[^>]+game-online\.js\?v=[^>]+data-title=[^>]+data-game-critical/, entry + ': online recovery');
    assert.match(html, /game-storage\.js/, entry + ': session storage adapter');
    const base = /<base[^>]+href="([^"]+)"/.exec(html)?.[1] || './';
    const directory = path.resolve(path.dirname(file),base);
    const title = /data-title="([^"]+)"/.exec(html)[1];
    assert.ok(fs.existsSync(path.resolve(directory,title)),entry + ': recovery title destination');
}
console.log(`Online recovery wiring check passed: ${onlinePages.length} entry pages.`);
