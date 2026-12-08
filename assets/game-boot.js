(() => {
    const config = document.currentScript;
    const selector = config.dataset.readySelector;
    const loaded = new WeakSet();
    let failed = false;
    let ready = false;
    let domReady = false;
    let storageFailed = false;
    let noticeDismissed = false;
    let frame = 0;
    let observer;
    let timer;
    let detached = null;
    let hydrationComplete = !config.hasAttribute("data-wait-for-ready");
    const panel = () => document.getElementById("game-boot") || detached?.panel;
    function restorePanel() {
        if (!detached) return;
        document.body.append(detached.style, detached.panel);
        detached = null;
    }
    // The diagnosis game's renderer hydrates the whole document. Keep the
    // recovery shell out of its SSR tree until its first effect has completed.
    window.GameBoot = {
        prepareHydration() {
            if (hydrationComplete || !panel()) return;
            detached = { panel: panel(), style: document.getElementById("game-boot-style") };
            detached.panel.remove();
            detached.style.remove();
            while (document.body.firstChild && (document.body.firstChild.nodeType === Node.COMMENT_NODE ||
                (document.body.firstChild.nodeType === Node.TEXT_NODE && !document.body.firstChild.textContent.trim()))) {
                document.body.firstChild.remove();
            }
            for (const node of [...document.head.childNodes]) {
                if (node.nodeType === Node.TEXT_NODE && !node.textContent.trim()) node.remove();
            }
        },
        ready() { hydrationComplete = true; restorePanel(); scheduleCheck(); }
    };

    function showFailure() {
        if (ready) return;
        failed = true;
        clearTimeout(timer);
        restorePanel();
        const element = panel();
        if (!element) return;
        element.hidden = false;
        element.dataset.state = "error";
        element.querySelector("[data-boot-message]").textContent = "ゲームを よみこめませんでした。もういちど ためしてね。";
    }

    function storageNotice() {
        if (!storageFailed || !ready || noticeDismissed || document.getElementById("game-storage-notice")) return;
        const notice = document.createElement("aside");
        notice.id = "game-storage-notice";
        notice.setAttribute("role", "status");
        notice.style.cssText = "position:fixed;z-index:2147483646;bottom:max(12px,env(safe-area-inset-bottom));left:12px;right:12px;max-width:520px;margin:auto;padding:12px 16px;border:2px solid #8b6500;border-radius:14px;background:#fff8dd;color:#302500;font:15px/1.6 sans-serif;box-shadow:0 3px 15px #0003;box-sizing:border-box";
        const text = document.createElement("p");
        text.style.cssText = "margin:0;color:inherit;font:inherit";
        text.textContent = "きろくを ほぞんできません。このまま あそべますが、がめんを とじると きろくは のこりません。";
        const close = document.createElement("button");
        close.type = "button";
        close.textContent = "わかった";
        close.style.cssText = "min-height:44px;margin-top:8px;padding:8px 20px;border:1px solid #8b6500;border-radius:8px;background:white;color:#302500;font:bold 15px sans-serif;cursor:pointer";
        close.onclick = () => { noticeDismissed = true; notice.remove(); };
        notice.append(text, close);
        document.body.append(notice);
    }

    function checkReady() {
        frame = 0;
        if (!domReady || ready || failed || !hydrationComplete || !panel()) return;
        const dependencies = [...document.querySelectorAll("script[data-game-critical][src],link[data-game-critical]")];
        if (dependencies.some(element => !loaded.has(element))) return;
        const visibleControl = [...document.querySelectorAll(selector)].some(target =>
            target.getBoundingClientRect().height > 0 && getComputedStyle(target).visibility !== "hidden");
        if (!visibleControl) return;
        // A rendered start control plus completed dependencies, never a timeout, signals readiness.
        ready = true;
        clearTimeout(timer);
        observer?.disconnect();
        panel().dataset.state = "ready";
        panel().hidden = true;
        storageNotice();
        window.dispatchEvent(new Event("game-ready"));
    }

    function scheduleCheck() {
        if (!frame && !ready && !failed) frame = requestAnimationFrame(checkReady);
    }

    document.addEventListener("load", event => {
        if (event.target?.matches?.("[data-game-critical]")) {
            loaded.add(event.target);
            scheduleCheck();
        }
    }, true);
    window.addEventListener("error", event => {
        if (event.target?.matches?.("[data-game-critical]")) showFailure();
        else if (event instanceof ErrorEvent && event.filename && new URL(event.filename, location.href).origin === location.origin) showFailure();
    }, true);
    window.addEventListener("unhandledrejection", () => { if (!ready) showFailure(); });
    window.addEventListener("game-storage-unavailable", () => { storageFailed = true; storageNotice(); });

    document.addEventListener("DOMContentLoaded", () => {
        domReady = true;
        // A <base> element must not send Retry to a different page or lose its room query.
        panel()?.querySelector('[data-boot-retry]')?.setAttribute('href', location.href);
        storageFailed ||= Object.values(window.GameStorage ?? {}).some(storage => !storage.available);
        if (failed) { showFailure(); return; }
        observer = new MutationObserver(scheduleCheck);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
        scheduleCheck();
    });
    timer = setTimeout(() => {
        if (ready || failed || !panel()) return;
        panel().dataset.state = "slow";
        panel().querySelector("[data-boot-message]").textContent = "よみこみに じかんが かかっています。まつか、もういちど ためしてね。";
    }, 10000);
})();
