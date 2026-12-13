const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'assets/game-analytics.js'), 'utf8');
const published = JSON.parse(fs.readFileSync(path.join(root, 'data/games.json'), 'utf8').replace(/^\ufeff/, ''))
  .filter(game => game.published);

function simulate(href, slug, referrer = '') {
  const context = { location: new URL(href), URL, loaded: [], frames: [], observer: null, playable: false };
  context.window = context;
  context.requestAnimationFrame = callback => context.frames.push(callback);
  context.GameLifecycle = { get active() { return context.playable; } };
  context.MutationObserver = class {
    constructor(callback) { this.callback = callback; context.observer = this; }
    observe() { this.connected = true; }
    disconnect() { this.connected = false; }
  };
  context.document = {
    currentScript: { dataset: { game: slug } }, title: 'Fixed game title',
    referrer, readyState: 'complete', body: {},
    createElement: () => ({}), head: { append: script => context.loaded.push(script) }
  };
  context.events = () => JSON.parse(JSON.stringify(Array.from(context.dataLayer || [], x => Array.from(x)).filter(x => x[0] === 'event')));
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

test('Each published game has one common non-critical loader and no duplicate Google tag', () => {
  for (const game of published) {
    const html = fs.readFileSync(path.join(root, game.href, 'index.html'), 'utf8');
    const tags = html.match(/<script[^>]+game-analytics\.js[^>]*>/g) || [];
    assert.equal(tags.length, 1, game.slug);
    assert.ok(tags[0].includes('data-game="' + game.slug + '"'));
    assert.match(tags[0], /\bdefer\b/);
    assert.doesNotMatch(tags[0], /data-game-critical/);
    assert.doesNotMatch(html, /www\.googletagmanager\.com\/gtag\/js/);
  }
});

test('Report one page view and one first play; the URL never includes the query or hash', () => {
  const base = 'https://matteatools.github.io/vision-game/games/total-ten/';
  const c = simulate(base + 'index.html?room=1234&name=secret#secret', 'total-ten',
    'https://matteatools.github.io/vision-game/guide/total-ten/?name=secret');
  assert.equal(c.loaded.length, 1);
  assert.equal(c.loaded[0].referrerPolicy, 'no-referrer');
  assert.deepEqual(c.events().map(e => e[1]), ['page_view']);
  c.frames.shift()();
  assert.equal(c.events().length, 1);
  c.playable = true;
  c.observer.callback();
  c.frames.shift()();
  assert.equal(c.observer.connected, false);
  c.GameParkAnalytics.start();
  vm.runInContext(source, c);
  assert.equal(c.loaded.length, 1);
  const events = c.events();
  assert.deepEqual(events.map(e => e[1]), ['page_view', 'game_start']);
  for (const event of events) {
    assert.equal(event[2].page_location, base);
    assert.equal(event[2].page_referrer, 'https://matteatools.github.io/vision-game/guide/total-ten/');
    assert.equal(event[2].game_id, 'total-ten');
    assert.doesNotMatch(JSON.stringify(event), /secret|1234/);
  }
  const config = c.dataLayer.find(x => x[0] === 'config')[2];
  assert.equal(config.allow_google_signals, false);
  assert.equal(config.allow_ad_personalization_signals, false);
  assert.equal(config.send_page_view, false);
});

test('No collection in development, alternate modes or unrelated URLs', () => {
  for (const url of [
    'http://localhost:3000/vision-game/games/agent/',
    'https://preview.example/vision-game/games/agent/',
    'https://matteatools.github.io/vision-game/games/agent/online/',
    'https://matteatools.github.io/vision-game/guide/agent/'
  ]) {
    const c = simulate(url, 'agent');
    assert.equal(c.loaded.length, 0, url);
    assert.equal(c.events().length, 0, url);
  }
});
