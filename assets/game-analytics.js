/* Published game traffic only. Keep this independent of the game runtime. */
(() => {
  const slug = document.currentScript?.dataset.game;
  if (!/^[a-z0-9-]+$/.test(slug || '') || window.GameParkAnalytics) return;
  const route = '/vision-game/games/' + slug + '/';
  if (location.origin !== 'https://matteatools.github.io' ||
      (location.pathname !== route && location.pathname !== route + 'index.html')) return;

  const measurementId = 'G-2R4RYVCT21';
  const pageLocation = location.origin + route;
  const pageTitle = document.title;
  let referrer = '';
  try {
    const url = new URL(document.referrer);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      referrer = url.origin === location.origin && /^\/vision-game\/(?:guide\/[a-z0-9-]+\/|(?:index\.html)?)$/.test(url.pathname)
        ? url.origin + url.pathname : url.origin + '/';
    }
  } catch { /* A direct link has no referrer. */ }

  const tag = (...args) => window.gtag(...args);
  const metadata = { page_location: pageLocation, page_referrer: referrer, page_title: pageTitle };
  let started = false;
  window.GameParkAnalytics = Object.freeze({
    start() {
      if (started) return;
      started = true;
      tag('event', 'game_start', { ...metadata, game_id: slug, send_to: measurementId });
    }
  });

  // All canonical game entries use this single loader. The homepage and guides
  // keep their own existing tags. Do not insert a second tag in a game entry.
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  tag('js', new Date());
  tag('config', measurementId, {
    ...metadata,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: false
  });
  tag('event', 'page_view', { ...metadata, game_id: slug, send_to: measurementId });
  const googleScript = document.createElement('script');
  googleScript.async = true;
  googleScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  googleScript.referrerPolicy = 'no-referrer';
  document.head.append(googleScript);

  // Gameplay detection is based on the real game state, never button labels.
  // Listen only until the first playable screen in this visit, so practice to
  // main-game transitions or a replay don't inflate the per-visit conversion.
  function hasPlayableScreen() {
    if (slug === 'agent')
      return document.querySelector('#app .training-game, #app .training-study, #app .training-recall');
    if (slug === 'classroom-werewolf')
      return document.querySelector('.solo-game,.play-grid');
    if (slug === 'peko-bento')
      return document.querySelector('#app #submit');
    return window.GameLifecycle?.active;
  }
  let frame = 0;
  const observer = new MutationObserver(schedule);
  function check() {
    frame = 0;
    if (!hasPlayableScreen()) return;
    observer.disconnect();
    window.GameParkAnalytics.start();
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(check); }
  const observe = () => {
    observer.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['class', 'hidden', 'style', 'data-state', 'data-view', 'data-mode'] });
    schedule();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observe, { once: true });
  else observe();
})();
