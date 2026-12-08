/* Game-owned time and media. Native browser/SDK clocks are never replaced. */
(function (root, factory) {
    const createClock = factory();
    if (typeof module === "object" && module.exports) { module.exports = { createClock }; return; }
    const clock = createClock({
        now: () => performance.now(), dateNow: () => Date.now(),
        setTimeout: (...args) => window.setTimeout(...args), clearTimeout: id => window.clearTimeout(id),
        requestAnimationFrame: fn => window.requestAnimationFrame(fn), cancelAnimationFrame: id => window.cancelAnimationFrame(id)
    });
    const media = new Set(), trackedMedia = new WeakSet(), contexts = new Set(), playing = new Set(), runningContexts = new Set();
    const pointers = new Map(), keys = new Map(), animations = new Set();
    const slug = document.currentScript.dataset.game;
    const selectors = {
        'magic-gems': '#root .game-status-bar,#root .practice-status-bar', 'pyoko-harvest': '#screen-game', 'number-bubbles': '#screen-game',
        'chameleon-catch': '#screen-game', 'yarn-path': '#screen-game', 'color-ghosts': '#screen-game',
        'most-candy': '#screen-game', 'light-window': '#screen-game', 'total-ten': '#game-screen', 'star-walk': '#screen-play',
        'jiwa-fushigi': '.game-shell:not(.phase-success):not(.phase-timeout)', 'alien-search': '.game-page:not(:has(.complete-card))',
        'post-office': '#game-screen', 'waterworks': '.game-screen:not(:has(.result-overlay))',
        'robot-factory': '.game-shell:not(:has(.title-overlay,.rules-overlay,.collection-overlay,.gameover-overlay))',
        'world-zoo': 'body[data-view="game"],body[data-view="practice"]', 'kemono-karate': '#game.active',
        'warikiri-code': '#play-screen', 'mentaru-shindan': '.quiz', 'seirei-okuri': '.game-scene',
        'kamesennin-cards': '.page[data-mode]', 'tsurusennin-shodo': '#writing', 'anzan-hero': '#play:not(.hidden)',
        'pan-socks': '#play-screen', 'pyoko-harvest-classic': '#gridContainer', 'number-bubbles-classic': '#quit-btn',
        'total-ten-classic': '#game-screen', 'anzan-hero-flash-training': '#training-screen'
    };
    let settings = {
        isActive: () => Boolean(selectors[slug] && visible(selectors[slug])),
        isRealtime: () => slug === 'classroom-werewolf' || slug.endsWith('-online') || visible('.duel-hud') || Boolean(document.querySelector('#duel-room[open],#slime-room[open]')) || Boolean(window.slimeMatch?.active),
        isPaused: () => visible('#pause-dialog[open],#pause-overlay,.pause-layer,#pause-sign.show,#menu[open]')
    }, suspended = false, needsResume = false, dialog, oldFocus;
    const visible = selector => [...document.querySelectorAll(selector)].some(el => el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== "hidden");
    const active = () => document.querySelector('#game-boot')?.dataset.state === 'ready' && Boolean(settings.isActive?.());
    const realtime = () => Boolean(settings.isRealtime?.());
    const nativePaused = () => Boolean(settings.isPaused?.());

    function trackAudio(audio) {
        if (trackedMedia.has(audio)) return audio;
        trackedMedia.add(audio);
        media.add(audio);
        const play = audio.play.bind(audio);
        audio.play = (...args) => {
            media.add(audio);
            if (suspended) { playing.add(audio); return Promise.resolve(); }
            return play(...args);
        };
        audio.addEventListener('ended', () => { media.delete(audio); playing.delete(audio); });
        audio.addEventListener('pause', () => { if (!suspended) media.delete(audio); });
        return audio;
    }
    function Audio(...args) { return trackAudio(new window.Audio(...args)); }
    const NativeContext = window.AudioContext || window.webkitAudioContext;
    function AudioContext(...args) {
        const context = new NativeContext(...args), resume = context.resume.bind(context);
        contexts.add(context);
        context.addEventListener('statechange', () => { if (context.state === 'closed') { contexts.delete(context); runningContexts.delete(context); } });
        context.resume = () => {
            if (suspended) { runningContexts.add(context); return Promise.resolve(); }
            return resume();
        };
        if (suspended) { runningContexts.add(context); context.suspend().catch(() => {}); }
        return context;
    }
    function stopMedia() {
        document.querySelectorAll('audio,video').forEach(trackAudio);
        for (const audio of media) if (!audio.paused && !audio.ended) { playing.add(audio); audio.pause(); }
        for (const context of contexts) if (context.state === 'running') { runningContexts.add(context); context.suspend().catch(() => {}); }
        // Spoken instructions must not continue after the page has been left.
        window.speechSynthesis?.cancel();
    }
    function cancelInput() {
        for (const [id, saved] of pointers) {
            saved.target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id, pointerType: saved.type }));
            for (let node = saved.target; node instanceof Element; node = node.parentElement) {
                if (node.hasPointerCapture?.(id)) node.releasePointerCapture(id);
            }
        }
        pointers.clear();
        for (const [key, target] of keys) target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
        keys.clear();
        settings.cancelInput?.();
        window.dispatchEvent(new Event('game-input-cancel'));
    }
    function ensureDialog() {
        if (dialog) return;
        const style = document.createElement('style');
        style.textContent = `html[data-game-suspended] *,html[data-game-suspended] *::before,html[data-game-suspended] *::after{animation-play-state:paused!important}
        #game-resume-dialog,#game-resume-dialog *{animation:none!important;transition:none!important;opacity:1!important}
        #game-resume-dialog{box-sizing:border-box;width:min(420px,calc(100% - 32px));max-height:calc(100dvh - 32px);overflow:auto;margin:auto;padding:24px;border:3px solid #24646b;border-radius:20px;background:#f3faf6;color:#173b40;text-align:center;font:18px/1.7 sans-serif}
        #game-resume-dialog::backdrop{background:#123b40aa}#game-resume-dialog h2{margin:0 0 12px;font:bold 25px/1.4 sans-serif;color:inherit}#game-resume-dialog p{margin:0 0 18px;font:inherit;color:inherit}
        #game-resume-dialog button{display:block;min-height:48px;width:100%;border:2px solid #24646b;border-radius:12px;padding:10px 18px;background:#24646b;color:#fff;font:bold 20px/1.5 sans-serif;cursor:pointer}#game-resume-dialog button:focus-visible{outline:3px solid #d47800;outline-offset:4px}`;
        dialog = document.createElement('dialog');
        dialog.id = 'game-resume-dialog';
        dialog.setAttribute('aria-labelledby', 'game-resume-heading');
        dialog.innerHTML = '<h2 id="game-resume-heading">ひとやすみ</h2><p>じゅんびが できたら<br>つづきから あそぼう。</p><button type="button" data-game-resume>つづける</button>';
        dialog.querySelector('button').onclick = resume;
        dialog.addEventListener('cancel', event => event.preventDefault());
        document.head.append(style); document.body.append(dialog);
    }
    function suspend() {
        if (suspended || realtime()) return;
        const playingGame = active();
        needsResume = playingGame && !realtime() && !nativePaused();
        oldFocus = document.activeElement;
        cancelInput();
        suspended = true;
        stopMedia();
        if (!realtime()) {
            clock.pause();
            document.documentElement.dataset.gameSuspended = '';
            for (const animation of document.getAnimations()) if (animation.playState === 'running') { animations.add(animation); animation.pause(); }
        }
        if (needsResume) { ensureDialog(); if (!dialog.open) dialog.showModal(); }
        window.dispatchEvent(new Event('game-suspended'));
    }
    function resume() {
        if (!suspended || document.hidden) return;
        suspended = false; needsResume = false;
        if (dialog?.open) dialog.close();
        delete document.documentElement.dataset.gameSuspended;
        for (const animation of animations) if (animation.playState === 'paused') animation.play();
        animations.clear(); clock.resume();
        // This runs in the resume button's user gesture, which also unlocks mobile audio.
        for (const context of runningContexts) if (context.state !== 'closed') context.resume().catch(() => {});
        runningContexts.clear();
        for (const audio of playing) if (!audio.ended && !nativePaused()) audio.play().catch(() => {});
        playing.clear();
        settings.onResume?.();
        if (oldFocus?.isConnected && oldFocus !== document.body) oldFocus.focus({ preventScroll: true });
        window.dispatchEvent(new Event('game-resumed'));
    }
    function restore() { if (!document.hidden && suspended && !needsResume) resume(); }
    root.GameLifecycle = { clock, Audio, AudioContext: NativeContext ? AudioContext : undefined, trackAudio, visible,
        configure(value) { settings = { ...settings, ...value }; }, pause: suspend,
        get active() { return active(); }, get realtime() { return realtime(); },
        get suspended() { return suspended; }
    };
    document.addEventListener('pointerdown', event => pointers.set(event.pointerId, { target: event.target, type: event.pointerType }), true);
    for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, event => pointers.delete(event.pointerId), true);
    document.addEventListener('keydown', event => keys.set(event.key, event.target), true);
    document.addEventListener('keyup', event => keys.delete(event.key), true);
    // Capture prevents taps/keys from reaching a game beneath the modal.
    for (const name of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup', 'touchstart', 'touchend']) {
        window.addEventListener(name, event => {
            if (suspended && needsResume && !dialog?.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
        }, { capture: true, passive: false });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); else restore(); });
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', restore);
    const rotate = () => { if (active()) suspend(); };
    window.addEventListener('orientationchange', rotate);
    window.screen.orientation?.addEventListener('change', rotate);
    document.addEventListener('play', event => { if (event.target instanceof HTMLMediaElement) { trackAudio(event.target); if (suspended) { playing.add(event.target); event.target.pause(); } } }, true);
})(typeof window === 'undefined' ? globalThis : window, () => function createClock(native) {
    const tasks = new Map();
    const epoch = native.dateNow() - native.now();
    let next = 0, offset = 0, stoppedAt = null;
    const now = () => (stoppedAt ?? native.now()) - offset;
    function disarm(task) {
        if (task.nativeId === null) return;
        (task.frame ? native.cancelAnimationFrame : native.clearTimeout)(task.nativeId);
        task.nativeId = null;
    }
    function arm(task) {
        if (stoppedAt !== null) return;
        const run = () => {
            task.nativeId = null;
            if (!tasks.has(task.id)) return;
            if (task.interval) { task.due = now() + task.delay; arm(task); }
            else tasks.delete(task.id);
            task.callback.apply(globalThis, task.frame ? [now()] : task.args);
        };
        task.nativeId = task.frame ? native.requestAnimationFrame(run) : native.setTimeout(run, Math.max(0, task.due - now()));
    }
    function schedule(callback, delay, args, interval, frame) {
        if (typeof callback !== 'function') throw new TypeError('Game clock callbacks must be functions.');
        delay = Math.max(interval ? 1 : 0, Number(delay) || 0);
        const task = { id: --next, callback, delay, args, interval, frame, due: now() + delay, nativeId: null };
        tasks.set(task.id, task); arm(task); return task.id;
    }
    function clear(id) { const task = tasks.get(id); if (task) { disarm(task); tasks.delete(id); } }
    return {
        now, dateNow: () => epoch + now(),
        setTimeout: (fn, delay, ...args) => schedule(fn, delay, args, false, false), clearTimeout: clear,
        setInterval: (fn, delay, ...args) => schedule(fn, delay, args, true, false), clearInterval: clear,
        requestAnimationFrame: fn => schedule(fn, 0, [], false, true), cancelAnimationFrame: clear,
        pause() { if (stoppedAt !== null) return; stoppedAt = native.now(); tasks.forEach(disarm); },
        resume() { if (stoppedAt === null) return; offset += native.now() - stoppedAt; stoppedAt = null; tasks.forEach(arm); },
        get paused() { return stoppedAt !== null; }
    };
});
