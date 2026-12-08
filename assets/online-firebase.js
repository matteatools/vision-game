// Application boundary only. Firebase's own timers and write queue stay intact.
import * as database from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js';
export const { ref, child, serverTimestamp, increment } = database;
const recovery = () => globalThis.GameOnline;
const tracked = fn => (...args) => recovery() ? recovery().track(() => fn(...args)) : fn(...args);
export const get = tracked(database.get), set = tracked(database.set), update = tracked(database.update);
export const runTransaction = tracked(database.runTransaction);
const attached = new WeakSet();
export function getDatabase(...args) {
    const db = database.getDatabase(...args);
    if (recovery() && !attached.has(db)) {
        attached.add(db);
        recovery().attach({
            reconnect() { database.goOffline(db); database.goOnline(db); },
            disconnect() { database.goOffline(db); }
        });
        database.onValue(database.ref(db, '.info/connected'), snap => recovery().connection(snap.val()));
    }
    return db;
}
export function onDisconnect(...args) {
    const handle = database.onDisconnect(...args);
    return Object.fromEntries(['set','update','remove','cancel'].map(name => [name, tracked(handle[name].bind(handle))]));
}
export function onValue(reference, callback, onError, ...rest) {
    return database.onValue(reference, snapshot => {
        if (recovery()?.state.exiting) return;
        Promise.resolve().then(() => callback(snapshot)).catch(error => recovery()?.fail(error));
    }, error => { recovery()?.fail(error); onError?.(error); }, ...rest);
}
