const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClock } = require('../../assets/game-lifecycle.js');
function setup() {
    let time = 0, id = 0;
    const queue = new Map();
    const native = {
        now: () => time, dateNow: () => 1700000000000 + time,
        setTimeout(fn, delay) { queue.set(++id, { fn, at: time + delay }); return id; },
        clearTimeout(id) { queue.delete(id); },
        requestAnimationFrame(fn) { return native.setTimeout(() => fn(time), 16); },
        cancelAnimationFrame(id) { native.clearTimeout(id); }
    };
    return { clock: createClock(native), advance(ms) {
        const end = time + ms;
        while (true) {
            const next = [...queue].sort((a,b) => a[1].at - b[1].at)[0];
            if (!next || next[1].at > end) break;
            time = next[1].at; queue.delete(next[0]); next[1].fn();
        }
        time = end;
    }, native };
}
test('a partly elapsed transition keeps its remaining delay across a long interruption', () => {
    const { clock, advance } = setup(); let fired = 0;
    clock.setTimeout(() => fired++, 1000); advance(400); clock.pause(); advance(60000);
    assert.equal(fired, 0); assert.equal(clock.now(), 400);
    assert.equal(clock.dateNow(), 1700000000400);
    clock.resume(); advance(599); assert.equal(fired, 0); advance(1); assert.equal(fired, 1);
});
test('intervals resume once without catching up missed ticks or creating duplicate loops', () => {
    const { clock, advance } = setup(); let ticks = 0;
    clock.setInterval(() => ticks++, 100); advance(150); clock.pause(); clock.pause(); advance(10000);
    clock.resume(); clock.resume(); advance(49); assert.equal(ticks, 1);
    advance(1); assert.equal(ticks, 2); advance(300); assert.equal(ticks, 5);
});
test('animation timestamps and performance time remain in the same time domain', () => {
    const { clock, advance } = setup(); let frame;
    clock.requestAnimationFrame(timestamp => { frame = timestamp; });
    advance(5); clock.pause(); advance(20000); clock.resume(); advance(16);
    assert.equal(frame, 21); assert.equal(clock.now(), frame);
});
test('callbacks scheduled or cancelled while paused behave normally after resume', () => {
    const { clock, advance } = setup(); const calls = [];
    clock.pause(); const id = clock.setTimeout(() => calls.push('cancelled'), 0);
    clock.clearTimeout(id); clock.setTimeout(value => calls.push(value), 20, 'saved');
    advance(1000); assert.deepEqual(calls, []); clock.resume(); advance(20); assert.deepEqual(calls, ['saved']);
});
test('multiple interruptions exclude only the interrupted time, leaving native time untouched', () => {
    const { clock, advance, native } = setup(); advance(10); clock.pause(); advance(100); clock.resume();
    advance(20); clock.pause(); advance(300); clock.resume(); advance(30);
    assert.equal(clock.now(), 60); assert.equal(native.now(), 460);
    assert.equal(clock.dateNow(), 1700000000060);
});
test('an interval can cancel itself and timeouts can schedule subsequent transitions', () => {
    const { clock, advance } = setup(); let calls = 0;
    const id = clock.setInterval(() => { calls++; clock.clearInterval(id); clock.setTimeout(() => calls++, 30); }, 10);
    advance(100); assert.equal(calls, 2);
});
test('wall-clock changes cannot advance a paused game or jump its elapsed time', () => {
    const { clock, advance, native } = setup(); advance(200); clock.pause();
    native.dateNow = () => 1800000000000;
    assert.equal(clock.dateNow(), 1700000000200);
    advance(50000); clock.resume(); advance(100);
    assert.equal(clock.dateNow(), 1700000000300);
    assert.equal(native.dateNow(), 1800000000000);
});
test('timer callbacks keep the browser timer receiver and supplied arguments', () => {
    const { clock, advance } = setup(); let receiver, args;
    clock.setTimeout(function (...values) { receiver = this; args = values; }, 10, 'a', 2);
    advance(10); assert.equal(receiver, globalThis); assert.deepEqual(args, ['a', 2]);
});
