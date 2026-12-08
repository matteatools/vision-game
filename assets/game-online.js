/* Recovery UI for game-owned online sessions; never retries a mutation. */
(function (root, factory) {
    const createRecovery = factory();
    if (typeof module === 'object' && module.exports) { module.exports = { createRecovery }; return; }
    const script = document.currentScript;
    let panel, previousFocus;
    const title = new URL(script.dataset.title, document.baseURI).href;
    const sessionKeys = (script.dataset.sessionKeys || '').split(',').filter(Boolean);
    const recovery = createRecovery({
        online: () => navigator.onLine,
        changed: render,
        leave() {
            if (script.dataset.game === 'kemono-karate-online') {
                const pending = GameStorage.session.readJSON('kemono-karate:pending-room', null);
                const room = new URL(location.href).searchParams.get('room') || pending?.id;
                if (/^\d{4}$/.test(room || '')) GameStorage.session.removeItem('kemono-karate:' + room);
            }
            for (const key of sessionKeys) GameStorage.session.removeItem(key);
            if (script.dataset.game === 'classroom-werewolf') GameStorage.local.removeItem('kj-room-resume-v1');
            location.replace(title);
        },
        reload: () => location.reload()
    });
    function render(state) {
        if (!state.visible) {
            if (panel?.open) { panel.close(); previousFocus?.focus?.(); }
            return;
        }
        if (!document.body) { document.addEventListener('DOMContentLoaded', () => render(recovery.state), { once: true }); return; }
        if (!panel) {
            const style = document.createElement('style');
            style.textContent = '#game-online-recovery{box-sizing:border-box;max-width:480px;width:calc(100% - 32px);max-height:90dvh;overflow:auto;border:3px solid #24646b;border-radius:20px;padding:24px;background:#fffdf4;color:#173b40;font:18px/1.7 sans-serif;text-align:center}#game-online-recovery::backdrop{background:#162e3ccc}#game-online-recovery h2{font:700 24px/1.5 sans-serif;color:inherit;margin:0 0 16px}#game-online-recovery p{font:inherit;color:inherit}#game-online-recovery button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;margin:6px;padding:10px 18px;border:2px solid #24646b;border-radius:12px;background:#fff;color:#174c53;font:700 17px/1.5 sans-serif;cursor:pointer;animation:none!important;transition:none!important;opacity:1!important;transform:none!important}#game-online-recovery button:focus-visible{outline:3px solid #d47800;outline-offset:3px}#game-online-recovery button:disabled{opacity:.6!important}';
            document.head.append(style);
            panel = document.createElement('dialog'); panel.id = 'game-online-recovery';
            panel.setAttribute('aria-labelledby', 'game-online-heading');
            panel.innerHTML = '<h2 id="game-online-heading">つうしんを かくにん中</h2><p data-message role="status" aria-live="polite"></p><p>たいせんの じかんは すすみます。</p><button data-retry>せつぞくを ためす</button><button data-exit>タイトルへ もどる</button>';
            panel.querySelector('[data-retry]').onclick = () => recovery.retry();
            panel.querySelector('[data-exit]').onclick = () => recovery.exit();
            panel.addEventListener('keydown', event => event.stopPropagation());
            panel.oncancel = event => { event.preventDefault(); };
            document.body.append(panel);
        }
        panel.querySelector('[data-message]').textContent = state.error || (state.pending ? '送信の かくにんに 時間が かかっています。つながるまで 待ってね。' : 'つながり直しています。電波や Wi-Fiを かくにんしてね。');
        panel.querySelector('[data-retry]').disabled = state.retrying || state.exiting;
        panel.querySelector('[data-exit]').disabled = state.exiting;
        if (!panel.open) { previousFocus = document.activeElement; panel.showModal(); }
    }
    root.GameOnline = recovery;
    for (const type of ['keydown','pointerdown','click']) document.addEventListener(type, event => {
        if (recovery.state.visible && !panel?.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    addEventListener('offline', () => recovery.offline());
    addEventListener('online', () => recovery.retry());
    // BFCache must not restore a document whose session was deliberately abandoned.
    addEventListener('pageshow', event => { if (event.persisted && recovery.state.exiting) location.replace(title); });
})(globalThis, function () {
    return function createRecovery(options = {}) {
        const schedule = options.setTimeout || setTimeout, cancel = options.clearTimeout || clearTimeout;
        const jobs = new Set();
        let active = false, connected = null, disconnected = false, slow = false, error = '', exiting = false, retrying = false;
        let transport, probe, retryTimer, connectionTimer, generation = 0;
        const state = () => ({ active, connected, pending: jobs.size, exiting, retrying, error,
            visible: active && (disconnected || !!error || slow) });
        const emit = () => { if (connected && !disconnected && !jobs.size) slow = false; options.changed?.(state()); };
        const stopped = () => Object.assign(new Error('部屋を退出しました。'), { code: 'game/session-ended' });
        async function track(operation) {
            if (exiting) throw stopped();
            const job = { slow: false };
            const aborted = new Promise((_, reject) => { job.abort = reject; });
            jobs.add(job);
            job.timer = schedule(() => { slow = true; emit(); }, options.timeout ?? 10000);
            try { return await Promise.race([Promise.resolve().then(() => { if (exiting) throw stopped(); return operation(); }), aborted]); }
            finally { cancel(job.timer); jobs.delete(job); emit(); }
        }
        async function synchronize(epoch) {
            try {
                if (probe) {
                    const snapshot = await track(probe);
                    if (snapshot?.val && snapshot.val() === null) throw Object.assign(new Error('Room ended'), { status: 404 });
                }
                if (epoch === generation && connected && !exiting) { disconnected = false; error = ''; emit(); }
            } catch (e) { if (epoch === generation && !exiting) fail(e); }
        }
        function connection(value) {
            connected = !!value; const epoch = ++generation;
            cancel(connectionTimer);
            if (connected) { synchronize(epoch); }
            else if (active) connectionTimer = schedule(() => { disconnected = true; emit(); }, 1200);
        }
        function fail(reason) {
            error = /permission|denied|not.found|expired/i.test(reason?.code || '') || [401,403,404,410].includes(reason?.status)
                ? '部屋に つながりません。タイトルへ もどって、入り直してね。'
                : '通信を かくにんしています。つながらないときは、タイトルへ もどれます。';
            emit();
        }
        function retry() {
            if (!active || exiting || retrying || !state().visible) return;
            retrying = true; emit();
            // Reopen the same transport. Pending SDK writes retain their identities.
            // Never call the original create/join/answer operation again here.
            if (transport?.reconnect) {
                try { transport.reconnect(); } catch (e) { fail(e); }
                retryTimer = schedule(() => { retrying = false; emit(); }, 1500);
            } else options.reload?.();
        }
        function exit() {
            if (exiting) return;
            exiting = true; generation++;
            cancel(connectionTimer); cancel(retryTimer);
            for (const job of jobs) job.abort(stopped());
            // Leave onDisconnect registered: the server must still mark us absent.
            try { transport?.disconnect?.(); } catch {}
            emit(); options.leave?.();
        }
        return {
            track, connection, retry, exit, fail,
            begin() { if (exiting) throw stopped(); active = true; error = ''; if (options.online?.() === false) disconnected = true; else if (connected === false) connection(false); emit(); },
            end() { active = false; probe = undefined; disconnected = slow = false; error = ''; generation++; cancel(connectionTimer); emit(); },
            attach(value) { transport = value; },
            watchRoom(read) { probe = read; },
            offline() { if (active) { connected = false; generation++; disconnected = true; emit(); } },
            get state() { return state(); }
        };
    };
});
