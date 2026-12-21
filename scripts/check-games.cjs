/* Browser regression checks. Results go outside the publishing repository. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const arg = name => process.argv.find(value => value.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
const output = path.resolve(arg('output') || path.join(root, '../vision-game-work/logs/game-checks', new Date().toISOString().replace(/[:.]/g, '-')));
if (output === root || output.startsWith(root + path.sep)) throw Error('Keep check output outside the publishing repository.');
fs.mkdirSync(output, { recursive: true });
const selected = arg('games')?.split(',');
const extrasOnly = process.argv.includes('--extras-only');
const games = JSON.parse(fs.readFileSync(path.join(root, 'data/games.json'), 'utf8')).filter(game => game.published && (!selected || selected.includes(game.slug)));
const modes = (arg('modes') || 'normal,landscape,desktop,denied,quota,bad-json,bad-shape,missing-script,resume').split(',');
const results = [];
const startIds = {
    'pyoko-harvest': 'practice-button', 'number-bubbles': 'practice-button', 'chameleon-catch': 'practice-button',
    'yarn-path': 'practice-button', 'color-ghosts': 'practice-button', 'most-candy': 'practice-button',
    'light-window': 'practice-button', 'star-walk': 'practice-button', 'post-office': 'practice-button',
    'world-zoo': 'practiceButton', 'kemono-karate': 'practiceBtn', 'warikiri-code': 'practice-start-button',
    'anzan-hero': 'titlePractice', 'pan-socks': 'practice-button', 'agent': 'practice'
};
function failureURL(game, base) {
    const html = fs.readFileSync(path.join(root, 'games', game.slug, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\b[^>]*data-game-critical[^>]*>/g)]
        .map(match => /src="([^"]+)"/.exec(match[0])?.[1]).filter(Boolean)
        .filter(value => !value.includes('/assets/game-storage.js'));
    const dynamic = /<script id="_R_">import\("([^"]+)"/.exec(html)?.[1];
    const main = dynamic || scripts.find(value => /(?:^|\/)(?:app|game|script|index-[^/]+)\.js(?:\?|$)/.test(value)) || scripts[0];
    return main ? new URL(main, base + game.href).pathname : '/vision-game/assets/game-storage.js';
}
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
    try {
        const url = new URL(req.url, 'http://localhost');
        if (!url.pathname.startsWith('/vision-game/')) throw Error('Not found');
        let file = path.resolve(root, decodeURIComponent(url.pathname.slice('/vision-game/'.length)));
        if (file !== root && !file.startsWith(root + path.sep)) throw Error('Invalid path');
        if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
        const data = fs.readFileSync(file);
        const headers = { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
        const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
        if (range) {
            const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
            if (start > end) { res.writeHead(416); res.end(); return; }
            res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${data.length}` });
            res.end(data.subarray(start, end + 1));
        } else {
            res.writeHead(200, { ...headers, 'Content-Length': data.length }); res.end(data);
        }
    } catch { res.writeHead(404); res.end('Not found'); }
});

function record(result) {
    results.push(result);
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
    if (!result.pass) console.error(JSON.stringify(result));
    else if (results.length % 20 === 0) console.log(`${results.length} scenarios checked`);
}
async function ready(page) {
    await page.waitForFunction(() => document.querySelector('#game-boot')?.dataset.state === 'ready', null, { timeout: 18000 });
    assert.equal(await page.locator('#game-boot').isVisible(), false);
    if (await page.locator('#game-storage-notice button').isVisible()) await page.locator('#game-storage-notice button').click();
}
async function inspect(page) {
    const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        broken: [...document.images].filter(image => image.complete && image.currentSrc && !image.naturalWidth).map(image => image.currentSrc)
    }));
    assert.deepEqual(state.broken, []);
    assert.equal(state.overflow, false, 'Horizontal overflow');
}
async function enterPractice(page, game) {
    const button = startIds[game.slug] ? page.locator('#' + startIds[game.slug])
        : game.slug === 'classroom-werewolf' ? page.getByRole('button', { name: /放課後/ })
        : game.slug === 'mentaru-shindan' ? page.getByRole('button', { name: 'しんだんをはじめる' })
        : game.slug === 'alien-search' ? page.getByRole('button', { name: /はる/ })
        : page.getByRole('button', { name: /れんしゅう/ });
    assert.equal(await button.count(), 1, 'Expected one game entry control');
    const before = await page.locator('body').innerText();
    await button.click();
    if (game.slug === 'robot-factory' && (await page.viewportSize()).width < 600) await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(previous => document.body.innerText !== previous, before);
    await page.waitForTimeout(200);
}

async function hidden(page, value) {
    await page.evaluate(value => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value ? 'hidden' : 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
    }, value);
}
async function gameplayText(page) {
    return page.evaluate(() => document.body.innerText.replace(document.querySelector('#game-resume-dialog')?.innerText || '', '').trim());
}
async function enterPlayableRound(page, game) {
    if (game.slug === 'magic-gems') await page.getByRole('button', { name: 'やってみる', exact: true }).click();
    if (game.slug === 'total-ten') await page.locator('#help-modal button[onclick="startPractice()"]:visible').click();
    if (game.slug === 'post-office') await page.getByRole('button', { name: /^れんしゅう\s*スタート$/ }).click();
    if (game.slug === 'waterworks') await page.locator('.game-screen [data-cell]').first().waitFor({ state: 'visible' });
    if (game.slug === 'tsurusennin-shodo') await page.getByRole('button', { name: /やってみよう/ }).click();
    if (game.slug === 'warikiri-code') await page.locator('#mission-go-button:visible,#mobile-pico-go-button:visible').click();
    if (game.slug === 'alien-search') await page.locator('.stage-list-item').first().click();
    if (game.slug === 'jiwa-fushigi') await page.locator('.practice-actions button').first().click();
    if (game.slug === 'agent') {
        await page.locator('#training-start').click();
        await page.locator('#training-pause').waitFor({ state: 'visible' });
    }
    if (game.slug === 'otsukai-quest') await page.locator('[data-action="depart"]').click();
    if (game.slug === 'kamesennin-cards') {
        await page.locator('[data-action="course"]').first().click();
        await page.locator('[data-action="mode"][data-value="auto"]').click();
        await page.locator('[data-action="begin"]').click();
    }
    await page.waitForTimeout(300);
    const state = await page.evaluate(() => ({ active: GameLifecycle.active, realtime: GameLifecycle.realtime,
        buttons: [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height > 0).map(b => b.textContent.trim()).slice(0, 15) }));
    assert.ok(state.active || state.realtime, 'Playable state: ' + JSON.stringify(state));
}
async function checkResume(page, game) {
    await enterPlayableRound(page, game);
    if (await page.evaluate(() => GameLifecycle.realtime)) {
        const before = await page.evaluate(() => GameLifecycle.clock.now());
        await hidden(page, true); await page.clock.fastForward(30000); await hidden(page, false);
        assert.equal(await page.locator('#game-resume-dialog[open]').count(), 0, 'Do not pause a shared match');
        assert.ok(await page.evaluate(before => GameLifecycle.clock.now() - before > 29000, before));
        return;
    }
    // Visibility, BFCache restoration, and rotation all require explicit continuation.
    for (const reason of ['visibility', 'pagehide', 'rotation']) {
        if (reason === 'visibility') await hidden(page, true);
        else if (reason === 'pagehide') await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
        else {
            const size = page.viewportSize();
            await page.setViewportSize({ width: size.height, height: size.width });
            await page.evaluate(() => window.dispatchEvent(new Event('orientationchange')));
        }
        await page.locator('#game-resume-dialog').waitFor({ state: 'visible' });
        const before = await gameplayText(page), time = await page.evaluate(() => GameLifecycle.clock.now());
        await page.clock.fastForward(120000);
        if (reason === 'visibility') await hidden(page, false);
        if (reason === 'pagehide') await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
        await page.clock.fastForward(15000);
        assert.equal(await page.evaluate(() => GameLifecycle.clock.now()), time, 'Game time stays frozen after returning');
        assert.equal(await gameplayText(page), before, 'Game content stays unchanged until Continue');
        assert.ok(await page.locator('[data-game-resume]').isVisible());
        assert.equal(await page.locator('[data-game-resume]').evaluate(button => getComputedStyle(button).opacity), '1', 'Continue must not be hidden by the game animation');
        await inspect(page);
        if (game.slug === 'chameleon-catch' && reason === 'visibility') await page.screenshot({ path: path.join(output, 'resume-mobile.png') });
        await page.locator('[data-game-resume]').click();
        assert.equal(await page.locator('#game-resume-dialog').isVisible(), false);
        await page.clock.runFor(100);
        const elapsed = await page.evaluate(time => GameLifecycle.clock.now() - time, time);
        assert.ok(elapsed >= 100 && elapsed < 1500, `Resume excludes background time: ${elapsed}`);
    }
}

(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/vision-game/`;
    const edge = process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (edge && fs.existsSync(edge) ? edge : undefined);
    const browser = await chromium.launch({ headless: true, executablePath });
    const jobs = extrasOnly ? [] : games.flatMap(game => modes.map(mode => ({ game, mode })));
    let next = 0;
    async function worker() {
        while (next < jobs.length) {
            const { game, mode } = jobs[next++];
            const viewport = mode === 'desktop' ? { width: 1366, height: 900 } : mode === 'landscape' ? { width: 844, height: 390 } : { width: 390, height: 844 };
            const context = await browser.newContext({ viewport, isMobile: mode !== 'desktop', hasTouch: mode !== 'desktop', serviceWorkers: 'block' });
            const page = await context.newPage();
            if (mode === 'resume') await page.clock.install();
            page.setDefaultTimeout(10000);
            const errors = [], missing = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('response', response => { if (response.url().startsWith(base) && response.status() >= 400) missing.push(response.url()); });
            let block = mode === 'missing-script';
            const failurePath = failureURL(game, base);
            await context.route('**/*', route => {
                const request = route.request(), url = new URL(request.url());
                if (/googletagmanager|google-analytics/.test(url.hostname) || !['GET', 'HEAD'].includes(request.method()) || /firebaseio\.com|firebasedatabase\.app/.test(url.hostname)) return route.abort();
                if (block && url.pathname === failurePath) return route.abort();
                return route.continue();
            });
            await context.routeWebSocket('**/*', socket => socket.close());
            await context.addInitScript(mode => {
                if (mode === 'denied') {
                    for (const key of ['localStorage', 'sessionStorage']) Object.defineProperty(window, key, { get() { throw new DOMException('Check: storage denied', 'SecurityError'); } });
                } else if (mode === 'quota') {
                    Storage.prototype.setItem = () => { throw new DOMException('Check: quota full', 'QuotaExceededError'); };
                } else if (mode === 'bad-json' || mode === 'bad-shape') {
                    Storage.prototype.getItem = () => mode === 'bad-json' ? '{broken' : '{"clearedPuzzleIds":42,"bestMoves":null,"cleared":null}';
                }
            }, mode);
            try {
                await page.goto(base + game.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
                if (block) {
                    await page.waitForFunction(() => ['error', 'slow'].includes(document.querySelector('#game-boot')?.dataset.state), null, { timeout: 15000 });
                    assert.ok(await page.locator('[data-boot-retry]').isVisible());
                    const home = new URL(await page.locator('[data-boot-home]').getAttribute('href'), page.url());
                    assert.equal(home.href, base + 'index.html#games');
                    if (game.slug === 'robot-factory') await page.screenshot({ path: path.join(output, 'recovery-screen.png') });
                    block = false; errors.length = 0;
                    await page.locator('[data-boot-retry]').click();
                    await ready(page);
                } else {
                    await ready(page);
                    await inspect(page);
                }
                if (mode === 'normal') {
                    await page.waitForFunction(() => [...document.querySelectorAll('a,button')].some(element =>
                        /^ゲームパークへ\s*もどる$/.test(element.textContent.trim()) && element.getBoundingClientRect().height > 0));
                    const candidates = await page.locator('a,button').filter({ hasText: /^\s*ゲームパークへ\s*もどる\s*$/ }).all();
                    let home;
                    for (const candidate of candidates) if (await candidate.isVisible()) { home = candidate; break; }
                    assert.ok(home, 'Visible game park return control');
                    await home.click();
                    await page.waitForURL(base + 'index.html#games');
                    await page.waitForFunction(() => document.querySelector('#catalog-status')?.dataset.state === 'ready');
                    await page.goBack({ waitUntil: 'domcontentloaded' });
                    await ready(page);
                }
                // Every storage mode must still reach the game's practice/start flow.
                await enterPractice(page, game);
                if (mode === 'resume') await checkResume(page, game);
                assert.deepEqual(errors, [], 'JavaScript errors');
                assert.deepEqual(missing, [], 'Missing local files');
                record({ game: game.slug, mode, pass: true });
            } catch (error) {
                await page.screenshot({ path: path.join(output, `${game.slug}-${mode}.png`) }).catch(() => {});
                record({ game: game.slug, mode, pass: false, error: error.stack, errors, missing });
            } finally { await context.close(); }
        }
    }
    async function extraCheck(name, run) {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
        const page = await context.newPage(), errors = [];
        page.setDefaultTimeout(15000);
        page.on('pageerror', error => errors.push(error.message));
        await context.route('**/*', route => {
            const request = route.request();
            if (/googletagmanager|google-analytics|firebaseio\.com|firebasedatabase\.app/.test(request.url()) || !['GET', 'HEAD'].includes(request.method())) return route.abort();
            return route.continue();
        });
        await context.routeWebSocket('**/*', socket => socket.close());
        try { await run(page, context, errors); record({ game: 'shared', mode: name, pass: true }); }
        catch (error) {
            await page.screenshot({ path: path.join(output, `${name}.png`) }).catch(() => {});
            record({ game: 'shared', mode: name, pass: false, error: error.stack, errors });
        } finally { await context.close(); }
    }
    try {
        await Promise.all([worker(), worker()]);
        const includes = slug => !selected || selected.includes(slug);
        if (modes.includes('resume')) {
            for (const [slug, selector, lobby] of [
                ['magic-gems', '#gems-online', '#duel-room'], ['post-office', '#post-online', '#duel-room'],
                ['pyoko-harvest', '#online-button', '#harvest-room'], ['color-ghosts', '#coop-button', '#coop-room'],
                ['total-ten', 'button[onclick*="slimeMatch.openRoom"]', '#slime-room']
            ]) {
                if (!includes(slug)) continue;
                await extraCheck('online-waiting-' + slug, async (page, context, errors) => {
                    await page.goto(base + `games/${slug}/`); await ready(page);
                    await page.locator(selector).click(); await page.locator(lobby).waitFor({state:'visible'});
                    await hidden(page, true);
                    assert.equal(await page.evaluate(() => GameLifecycle.suspended || GameLifecycle.clock.paused), false);
                    await hidden(page, false);
                    assert.equal(await page.locator('#game-resume-dialog[open]').count(), 0);
                    assert.deepEqual(errors, []);
                });
            }
            if (includes('anzan-hero')) await extraCheck('online-clock-and-base-links', async (page, context, errors) => {
                await page.clock.install();
                const url = base + 'games/anzan-hero/online/?check=resume';
                await page.goto(url); await ready(page);
                assert.equal(await page.locator('[data-boot-retry]').evaluate(a => a.href), url);
                assert.equal(await page.locator('[data-boot-home]').evaluate(a => a.href), base + 'index.html#games');
                await hidden(page, true);
                assert.equal(await page.evaluate(() => GameLifecycle.clock.paused), false);
                await hidden(page, false);
                assert.equal(await page.locator('#game-resume-dialog[open]').count(), 0);
                assert.deepEqual(errors, []);
            });
            if (includes('chameleon-catch')) await extraCheck('resume-countdown-and-audio', async (page, context, errors) => {
                await page.clock.install();
                await page.goto(base + 'games/chameleon-catch/'); await ready(page);
                // Title pages recover without adding a pause dialog.
                await hidden(page, true); await page.clock.fastForward(30000); await hidden(page, false);
                assert.equal(await page.locator('#game-resume-dialog[open]').count(), 0);
                await page.locator('#start-button').click();
                await page.waitForFunction(() => !document.querySelector('#chameleon-wrap').hidden);
                await page.evaluate(async () => {
                    const bytes = new Uint8Array(844), data = new DataView(bytes.buffer);
                    const text = (offset, value) => [...value].forEach((c, i) => bytes[offset + i] = c.charCodeAt(0));
                    text(0,'RIFF'); data.setUint32(4,836,true); text(8,'WAVEfmt '); data.setUint32(16,16,true);
                    data.setUint16(20,1,true); data.setUint16(22,1,true); data.setUint32(24,8000,true);
                    data.setUint32(28,8000,true); data.setUint16(32,1,true); data.setUint16(34,8,true);
                    text(36,'data'); data.setUint32(40,800,true); bytes.fill(128,44);
                    window.checkAudio = new GameLifecycle.Audio(URL.createObjectURL(new Blob([bytes], {type:'audio/wav'})));
                    checkAudio.loop = true; await checkAudio.play();
                    window.checkAudioContext = new GameLifecycle.AudioContext(); await checkAudioContext.resume();
                });
                const time = await page.locator('#time-count').innerText();
                await hidden(page, true);
                await page.waitForFunction(() => checkAudio.paused && checkAudioContext.state === 'suspended');
                await page.clock.fastForward(120000); await hidden(page, false);
                assert.equal(await page.locator('#time-count').innerText(), time);
                assert.equal(await page.locator('#screen-result').isVisible(), false);
                await page.locator('[data-game-resume]').click();
                await page.waitForFunction(() => !checkAudio.paused && checkAudioContext.state === 'running');
                await page.clock.fastForward(61000);
                await page.locator('#screen-result').waitFor({ state: 'visible' });
                await page.evaluate(async () => { checkAudio.pause(); await checkAudioContext.close(); });
                assert.deepEqual(errors, []);
            });
            for (const slug of ['pan-socks', 'warikiri-code', 'total-ten', 'kamesennin-cards']) {
                if (!includes(slug)) continue;
                await extraCheck('manual-pause-' + slug, async (page, context, errors) => {
                    await page.clock.install(); await page.goto(base + `games/${slug}/`); await ready(page);
                    const game = { slug }; await enterPractice(page, game); await enterPlayableRound(page, game);
                    await page.locator(slug === 'kamesennin-cards' ? '[data-action="pause"]' : '#pause-button').click();
                    const before = await gameplayText(page);
                    await hidden(page, true); await page.clock.fastForward(90000); await hidden(page, false);
                    assert.equal(await page.locator('#game-resume-dialog[open]').count(), 0, 'Preserve the existing manual pause');
                    assert.equal(await gameplayText(page), before);
                    assert.deepEqual(errors, []);
                });
            }
            if (includes('pan-socks')) await extraCheck('cancel-drag-on-interruption', async (page, context, errors) => {
                await page.goto(base + 'games/pan-socks/'); await ready(page);
                await enterPractice(page, { slug:'pan-socks' });
                const card = page.locator('.sock').first(), bounds = await card.boundingBox();
                await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2); await page.mouse.down();
                await page.mouse.move(bounds.x + bounds.width / 2 + 25, bounds.y + bounds.height / 2 + 25);
                assert.ok(await page.locator('.sock.dragging').count());
                await hidden(page, true); await hidden(page, false); await page.mouse.up();
                assert.equal(await page.locator('.sock.dragging').count(), 0);
                await page.locator('[data-game-resume]').click();
                assert.deepEqual(errors, []);
            });
            if (!selected) for (const [href, selector] of [
                ['pyoko-harvest/classic.html', 'button[onclick="startGame(4)"]'],
                ['number-bubbles/classic.html', '#start-classic-btn'],
                ['total-ten/classic.html', 'button[onclick="startGame()"]'],
                ['anzan-hero/flash-training/index.html', '#start']
            ]) await extraCheck('resume-' + href.replaceAll('/', '-'), async (page, context, errors) => {
                await page.clock.install(); await page.goto(base + 'games/' + href); await ready(page);
                await page.locator(selector).click();
                await checkResume(page, { slug: href.includes('classic') ? href.split('/')[0] + '-classic' : 'anzan-hero-flash-training' });
                assert.deepEqual(errors, []);
            });
        }
        if (!extrasOnly && games.some(game => game.slug === 'chameleon-catch')) {
            for (const mode of ['normal', 'quota', 'denied'].filter(mode => modes.includes(mode))) {
                await extraCheck(`result-${mode}`, async (page, context, errors) => {
                    const source = fs.readFileSync(path.join(root, 'games/chameleon-catch/index.html'), 'utf8');
                    const key = /const BEST_KEY = "([^"]+)"/.exec(source)[1];
                    await context.addInitScript(({ mode, key }) => {
                        if (!localStorage.getItem('__game_check_seed')) {
                            localStorage.setItem(key, '0');
                            localStorage.setItem('__game_check_seed', 'unrelated-record');
                        }
                        if (mode === 'quota') Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
                        if (mode === 'denied') Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });
                    }, { mode, key });
                    await page.clock.install();
                    await page.goto(base + 'games/chameleon-catch/', { waitUntil: 'domcontentloaded' });
                    await ready(page);
                    await page.locator('#start-button').click();
                    await page.waitForFunction(() => !document.querySelector('#chameleon-wrap').hidden);
                    const angle = await page.locator('#chameleon-inner').evaluate(element => Number(/rotate\((\d+)deg\)/.exec(element.style.transform)[1]));
                    const direction = { 0: 'Right', 90: 'Down', 180: 'Left', 270: 'Up' }[angle];
                    await page.locator(`[data-dir="${direction}"]`).click();
                    assert.equal(await page.locator('#caught-count').innerText(), '1');
                    await page.clock.fastForward(61000);
                    await page.locator('#screen-result').waitFor({ state: 'visible' });
                    assert.equal(await page.locator('#result-caught').innerText(), '1');
                    assert.equal(await page.evaluate(key => GameStorage.local.getItem(key), key), '1');
                    if (mode === 'quota') await page.screenshot({ path: path.join(output, 'storage-notice.png') });
                    if (mode !== 'denied') {
                        assert.equal(await page.evaluate(key => localStorage.getItem(key), key), mode === 'normal' ? '1' : '0');
                        assert.equal(await page.evaluate(() => localStorage.getItem('__game_check_seed')), 'unrelated-record');
                    }
                    assert.deepEqual(errors, []);
                    await page.reload({ waitUntil: 'domcontentloaded' });
                    await ready(page);
                    assert.equal(await page.locator('#title-best').innerText(), mode === 'normal' ? '1' : '0');
                });
            }
        }
        if (!extrasOnly && modes.includes('missing-script') && games.some(game => game.slug === 'robot-factory')) {
            await extraCheck('support-script-missing', async (page, context) => {
                await context.route('**/assets/game-boot.js*', route => route.abort());
                await page.goto(base + 'games/robot-factory/', { waitUntil: 'domcontentloaded' });
                assert.ok(await page.locator('[data-boot-retry]').isVisible());
                await page.locator('[data-boot-home]').click();
                await page.waitForURL(base + 'index.html#games');
            });
            await extraCheck('slow-script-recovers', async (page, context, errors) => {
                let release;
                const pending = new Promise(resolve => { release = resolve; });
                const failurePath = failureURL(games.find(game => game.slug === 'robot-factory'), base);
                await context.route('**/*', async route => {
                    if (new URL(route.request().url()).pathname === failurePath) { await pending; return route.continue(); }
                    return route.fallback();
                });
                try {
                    await page.goto(base + 'games/robot-factory/', { waitUntil: 'commit' });
                    await page.waitForFunction(() => document.querySelector('#game-boot')?.dataset.state === 'slow', null, { timeout: 15000 });
                    assert.ok(await page.locator('[data-boot-home]').isVisible());
                    release();
                    await ready(page);
                    assert.deepEqual(errors, []);
                } finally { release(); }
            });
        }
        if (!extrasOnly && modes.includes('missing-script') && includes('classroom-werewolf')) {
            await extraCheck('classroom-choices-script-missing', async (page, context, errors) => {
                let blocked = true;
                await context.route('**/games/classroom-werewolf/solo-choices.js*', route => blocked ? route.abort() : route.continue());
                await page.goto(base + 'games/classroom-werewolf/', { waitUntil: 'domcontentloaded' });
                await page.waitForFunction(() => document.querySelector('#game-boot')?.dataset.state === 'error');
                assert.ok(await page.locator('[data-boot-home]').isVisible());
                assert.ok(await page.locator('[data-boot-retry]').isVisible());
                blocked = false; errors.length = 0;
                await page.locator('[data-boot-retry]').click();
                await ready(page);
                await enterPractice(page, games.find(game => game.slug === 'classroom-werewolf'));
                assert.deepEqual(errors, [], 'Retry must restore both the choices component and the game');
            });
        }
        if (!selected && modes.includes('normal')) {
            for (const href of ['pyoko-harvest/classic.html', 'number-bubbles/classic.html', 'total-ten/classic.html', 'anzan-hero/flash-training/index.html', 'anzan-hero/online/index.html']) {
                await extraCheck('extra-' + href.replaceAll('/', '-'), async (page, context, errors) => {
                    await page.goto(base + 'games/' + href, { waitUntil: 'domcontentloaded' });
                    await ready(page);
                    assert.deepEqual(errors, []);
                });
            }
        }
    }
    finally { await browser.close(); }
    const failures = results.filter(result => !result.pass);
    console.log(`Game checks: ${results.length - failures.length}/${results.length} passed. Results: ${output}`);
    if (failures.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
