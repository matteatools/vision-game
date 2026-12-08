(function (root, factory) {
    const createStorage = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = { createStorage };
        return;
    }
    const notify = () => root.dispatchEvent(new Event("game-storage-unavailable"));
    root.GameStorage = {
        local: createStorage(() => root.localStorage, notify),
        session: createStorage(() => root.sessionStorage, notify)
    };
})(typeof window === "undefined" ? globalThis : window, () => {
    // Keep the browser's Storage API intact, including storage used by sign-in SDKs.
    return function createStorage(getNative, onFailure = () => {}) {
        const pending = new Map();
        const lastRead = new Map();
        let available = true;
        function failed() {
            available = false;
            onFailure();
        }
        const storage = {
            get available() { return available; },
            getItem(key) {
                key = String(key);
                if (pending.has(key)) return pending.get(key);
                try {
                    const value = getNative().getItem(key);
                    lastRead.set(key, value);
                    return value;
                } catch {
                    failed();
                    return lastRead.get(key) ?? null;
                }
            },
            setItem(key, value) {
                key = String(key);
                value = String(value);
                lastRead.set(key, value);
                try {
                    getNative().setItem(key, value);
                    pending.delete(key);
                    return true;
                } catch {
                    pending.set(key, value);
                    failed();
                    return false;
                }
            },
            removeItem(key) {
                key = String(key);
                lastRead.delete(key);
                try {
                    getNative().removeItem(key);
                    pending.delete(key);
                    return true;
                } catch {
                    pending.set(key, null);
                    failed();
                    return false;
                }
            },
            readJSON(key, fallback, validate = () => true) {
                const raw = storage.getItem(key);
                if (raw === null) return fallback;
                try {
                    const value = JSON.parse(raw);
                    return validate(value) ? value : fallback;
                } catch {
                    return fallback;
                }
            },
            readNumber(key, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER) {
                const raw = storage.getItem(key);
                if (raw === null || raw.trim() === "") return fallback;
                const value = Number(raw);
                return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
            },
            readRoomSession(key, seats = 2) {
                return storage.readJSON(key, null, value => value &&
                    typeof value.code === "string" && /^\d{4}$/.test(value.code) &&
                    typeof value.token === "string" && value.token.length >= 8 && value.token.length <= 256 &&
                    Number.isInteger(value.seat) && value.seat >= 0 && value.seat < seats);
            }
        };
        return storage;
    };
});
