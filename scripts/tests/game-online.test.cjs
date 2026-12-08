const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRecovery } = require('../../assets/game-online.js');
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
const flush = async () => { for(let i=0;i<12;i++) await Promise.resolve(); };
function setup() {
    let now=0,id=0,left=0,reconnected=0,disconnected=0;
    const timers=new Map();
    const recovery=createRecovery({online:()=>true,leave:()=>left++,setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});
    recovery.attach({reconnect:()=>reconnected++,disconnect:()=>disconnected++});
    recovery.begin(); recovery.connection(true);
    return {recovery,counts:()=>({left,reconnected,disconnected}), advance(ms){now+=ms;for(const [id,t] of timers)if(t.at<=now){timers.delete(id);t.fn();}}};
}
test('a late acknowledgement does not resend a committed answer or unlock it at the deadline', async () => {
    const {recovery:r,advance,counts}=setup(), ack=deferred();let commits=0,completed=0;
    const answer=r.track(()=>{commits++;return ack.promise;}).then(()=>completed++);
    await flush();advance(10001);
    assert.equal(r.state.visible,true);assert.equal(completed,0);
    r.retry();r.retry();assert.equal(counts().reconnected,1);assert.equal(commits,1);
    ack.resolve();await answer;assert.equal(completed,1);assert.equal(r.state.visible,false);
});
test('online browser signal alone never dismisses recovery; the current room must be read', async () => {
    const {recovery:r}=setup(), read=deferred();r.watchRoom(()=>read.promise);r.offline();r.retry();
    assert.equal(r.state.visible,true);r.connection(true);await flush();assert.equal(r.state.visible,true);
    read.resolve({val:()=>({round:7})});await flush();assert.equal(r.state.visible,false);
});
test('late reads from an older connection cannot clear a newer disconnection', async () => {
    const {recovery:r,advance}=setup(), read=deferred();r.watchRoom(()=>read.promise);r.offline();r.connection(true);
    r.connection(false);advance(1500);read.resolve({val:()=>({})});await flush();assert.equal(r.state.visible,true);
});
test('exit interrupts a hung join immediately and blocks subsequent writes after its late completion', async () => {
    const {recovery:r,counts}=setup(), join=deferred();let next=0;
    const work=(async()=>{await r.track(()=>join.promise);await r.track(()=>next++);})();
    await flush();r.exit();r.exit();await assert.rejects(work,{code:'game/session-ended'});
    join.resolve();await flush();assert.equal(next,0);assert.deepEqual(counts(),{left:1,reconnected:0,disconnected:1});
    await assert.rejects(r.track(()=>next++),{code:'game/session-ended'});
});
test('expired or inaccessible room stays actionable after reconnection', async () => {
    const {recovery:r}=setup();r.watchRoom(async()=>({val:()=>null}));r.offline();r.connection(true);await flush();
    assert.equal(r.state.visible,true);assert.match(r.state.error,/入り直して/);
});
test('successful normal exit disarms later network changes on the solo title', async () => {
    const {recovery:r,advance}=setup();r.end();r.connection(false);r.offline();advance(20000);assert.equal(r.state.visible,false);
});
test('browser online event does not restart an already healthy session', async () => {
    const {recovery:r,counts}=setup();await flush();r.retry();assert.equal(counts().reconnected,0);
});
test('slow initialization keeps an exit available across consecutive initialization steps', async () => {
    let fire;
    const r=createRecovery({setTimeout:fn=>{fire=fn;},clearTimeout:()=>{}}), first=deferred(), second=deferred();
    r.begin();const initializing=(async()=>{await r.track(()=>first.promise);await r.track(()=>second.promise);})();
    await flush();fire();assert.equal(r.state.visible,true);first.resolve();await flush();assert.equal(r.state.visible,true);
    second.resolve();await initializing;r.connection(true);await flush();assert.equal(r.state.visible,false);
});
test('rejected operation is not silently resubmitted', async () => {
    const {recovery:r}=setup();let writes=0;
    await assert.rejects(r.track(()=>{writes++;throw Object.assign(Error('denied'),{code:'PERMISSION_DENIED'});}));
    r.retry();await flush();assert.equal(writes,1);assert.equal(r.state.pending,0);
});
