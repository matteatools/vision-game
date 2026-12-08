/* Home overview and search regressions; artifacts stay outside the publishing tree. */
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const arg = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const output = path.resolve(arg('output') || path.join(root, '../vision-game-work/logs/catalog-checks', new Date().toISOString().replace(/[:.]/g, '-')));
if (output === root || output.startsWith(root + path.sep)) throw Error('Keep output outside the publishing repository.');
fs.mkdirSync(output, { recursive: true });
const games = JSON.parse(fs.readFileSync(path.join(root, 'data/games.json'), 'utf8')).filter(game => game.published);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
    try {
        const url = new URL(req.url, 'http://localhost');
        if (!url.pathname.startsWith('/vision-game/')) throw Error();
        let file = path.resolve(root, decodeURIComponent(url.pathname.slice('/vision-game/'.length)));
        if (file !== root && !file.startsWith(root + path.sep)) throw Error();
        if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
        res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
        res.end(fs.readFileSync(file));
    } catch { res.writeHead(404); res.end(); }
});
const results = [];
async function main() {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`, base = origin + '/vision-game/';
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    const cases = [
        ['phone', 390, 844], ['tablet', 820, 1180], ['landscape', 1180, 820], ['desktop', 1366, 900], ['small-phone', 320, 568],
        ['return-state', 390, 844], ['legacy-return', 390, 844], ['storage-denied', 390, 844], ['load-failure', 390, 844], ['image-fallback', 390, 844]
    ];
    try { for (const [name, width, height] of cases) {
        const context = await browser.newContext({ viewport: { width, height }, isMobile: name !== 'desktop', hasTouch: name !== 'desktop', serviceWorkers: 'block' });
        const page = await context.newPage(); page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        await context.routeWebSocket('**/*', socket => socket.close());
        try {
            if (name === 'legacy-return') await context.addInitScript(() => sessionStorage.setItem('game-park-return:/vision-game/', JSON.stringify({ layoutVersion: 2, view: 'all', filter: 'all', group: 'all', query: '', scrollY: 9000, savedAt: Date.now() })));
            if (name === 'storage-denied') await context.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Check: denied', 'SecurityError'); } }));
            let blocked = name === 'load-failure';
            if (blocked) await context.route('**/games.generated.js*', route => blocked ? route.abort() : route.continue());
            if (name === 'image-fallback') await context.route(`**/home/quick/${games[0].slug}.webp*`, route => route.abort());
            await page.goto(base + 'index.html#games', { waitUntil: 'domcontentloaded' });
            if (blocked) {
                await page.waitForFunction(() => document.querySelector('#catalog-status')?.dataset.state === 'error');
                assert.equal(await page.locator('#catalog-content').isVisible(), false);
                blocked = false; await page.locator('#catalog-retry').click();
            }
            await page.waitForFunction(() => document.querySelector('#catalog-status')?.dataset.state === 'ready');
            assert.equal(await page.locator('.quick-game:visible').count(), games.length);
            assert.equal(await page.locator('.game-card').count(), 0, 'Do not build detailed results before an explicit search');
            assert.equal(await page.locator('#game-grid').isVisible(), false);
            assert.equal(await page.locator('#catalog-empty').isVisible(), false, 'No matches is different from not searching yet');
            assert.equal(await page.locator('[data-catalog-view][aria-pressed="true"]').count(), 0);
            for (const img of await page.locator('.quick-visual img').all()) {
                await img.scrollIntoViewIfNeeded(); await img.evaluate(node => node.decode());
                assert.ok(await img.evaluate(node => node.naturalWidth > 0));
            }
            if (name === 'image-fallback') assert.equal(await page.locator('.quick-visual img').first().getAttribute('src'), games[0].titleImage);
            await page.locator('#games').evaluate(node => node.scrollIntoView({ behavior: 'instant' }));
            const layout = await page.evaluate(() => {
                const grid = document.querySelector('#quick-grid').getBoundingClientRect();
                return { overviewBottom: grid.bottom, searchTop: document.querySelector('.catalog-tools').getBoundingClientRect().top,
                    overflow: document.documentElement.scrollWidth > innerWidth,
                    minimumTouchSize: Math.min(...[...document.querySelectorAll('.quick-game')].map(node => Math.min(node.getBoundingClientRect().width, node.getBoundingClientRect().height))) };
            });
            assert.ok(layout.overviewBottom < layout.searchTop, 'The overview must precede search');
            assert.equal(layout.overflow, false);
            assert.ok(layout.minimumTouchSize >= 44, 'Keep image links usable by touch');
            if (['phone', 'tablet', 'landscape', 'desktop'].includes(name)) {
                assert.ok(layout.overviewBottom <= height, 'The 26-game overview should fit these representative screens');
                await page.screenshot({ path: path.join(output, name + '.png') });
            }
            await page.locator('.quick-game').first().focus(); await page.keyboard.press('Enter');
            await page.locator('#game-dialog').waitFor();
            assert.equal(await page.locator('#dialog-play').getAttribute('href'), games[0].href);
            await page.locator('#dialog-close').click(); await page.waitForFunction(() => !document.querySelector('#game-dialog').open);
            assert.equal(await page.locator('#game-grid').isVisible(), false, 'Opening the overview must not activate detailed results');
            await page.locator('#game-search').fill(games[0].title);
            assert.ok(await page.locator(`#game-grid [data-slug="${games[0].slug}"]`).isVisible());
            assert.equal(await page.locator('.quick-game:visible').count(), games.length, 'Search must not filter the overview');
            await page.locator('#game-search').fill('');
            assert.equal(await page.locator('#game-grid').isVisible(), false, 'Clearing a query returns to the empty result state');
            await page.locator('#game-group-filter').selectOption(games[0].group);
            assert.equal(await page.locator('.game-card:visible').count(), games.filter(game => game.group === games[0].group).length);
            if (name === 'return-state') {
                const href = new URL(games[0].href, base).href;
                await context.route(href, route => route.fulfill({ contentType: 'text/html', body: '<p>Local navigation fixture</p>' }));
                await page.locator(`#game-grid [data-open-game="${games[0].slug}"]`).click();
                await page.locator('#dialog-play').click(); await page.waitForURL(href);
                await page.goto(base + 'index.html#games');
                await page.waitForFunction(() => document.querySelector('#catalog-status')?.dataset.state === 'ready');
                assert.equal(await page.locator('#game-group-filter').inputValue(), games[0].group);
                assert.equal(await page.locator('.game-card:visible').count(), games.filter(game => game.group === games[0].group).length);
            }
            await page.locator('#catalog-reset').click();
            assert.equal(await page.locator('#game-grid').isVisible(), false);
            await page.locator('[data-catalog-view="new"]').click();
            assert.equal(await page.locator('#filter-context').textContent(), 'さいきんふえたゲームです。');
            assert.equal(await page.locator('.game-card:visible').count(), Number(await page.locator('[data-catalog-view="new"] .view-count').textContent()));
            await page.locator('[data-catalog-view="online"]').click();
            assert.equal(await page.locator('.game-card:visible').count(), games.filter(game => game.onlineOrder).length);
            await page.locator('[data-catalog-view="all"]').click();
            assert.equal(await page.locator('.game-card:visible').count(), games.length, 'All results require an explicit choice');
            if (name === 'return-state') {
                await page.reload();
                await page.waitForFunction(() => document.querySelector('#catalog-status')?.dataset.state === 'ready');
                assert.equal(await page.locator('.game-card:visible').count(), games.length, 'Keep an explicitly chosen full list when reloading');
                await page.locator('#catalog-reset').click();
                await page.locator('.quick-game').first().click();
                await page.locator('#dialog-play').click();
                await page.waitForURL(new URL(games[0].href, base).href);
                await page.goto(base + 'index.html#games');
                await page.waitForFunction(() => document.querySelector('#catalog-status')?.dataset.state === 'ready');
                assert.equal(await page.locator('#game-grid').isVisible(), false, 'Returning from the overview must preserve the empty result state');
            }
            await page.locator('#game-search').fill('no-result-0123456789');
            assert.equal(await page.locator('.game-card:visible').count(), 0);
            assert.equal(await page.locator('#catalog-empty').isVisible(), true);
            await page.locator('#catalog-empty [data-reset-catalog]').click();
            assert.equal(await page.locator('#game-grid').isVisible(), false);
            assert.deepEqual(errors, []);
            results.push({ name, pass: true, layout });
        } catch (error) {
            results.push({ name, pass: false, error: String(error), errors });
            await page.screenshot({ path: path.join(output, name + '-failed.png') }).catch(() => {});
        } finally {
            await context.close();
            fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
        }
        console.log(JSON.stringify(results.at(-1)));
    } } finally { await browser.close(); server.close(); }
    const failed = results.filter(result => !result.pass);
    console.log(`Catalog checks: ${results.length - failed.length}/${results.length} passed.`);
    if (failed.length) process.exitCode = 1;
}
main().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
