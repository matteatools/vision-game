const test = require('node:test');
const assert = require('node:assert/strict');
const { createStorage } = require('../../assets/game-storage.js');

function nativeStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return { values, getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test('existing progress and other games remain intact; successful saves survive a new adapter', () => {
    const native = nativeStorage({ progress: '{"cleared":3}', otherGame: '12' });
    const storage = createStorage(() => native);
    assert.deepEqual(storage.readJSON('progress', {}), { cleared: 3 });
    assert.equal(storage.setItem('progress', '{"cleared":4}'), true);
    assert.equal(createStorage(() => native).readJSON('progress', {}).cleared, 4);
    assert.equal(native.values.get('otherGame'), '12');
});

test('blocked storage property and methods retain progress in memory without throwing', () => {
    for (const getNative of [() => { throw Error('SecurityError'); }, () => ({
        getItem() { throw Error('SecurityError'); }, setItem() { throw Error('QuotaExceededError'); },
        removeItem() { throw Error('SecurityError'); }
    })]) {
        let notices = 0;
        const storage = createStorage(getNative, () => notices++);
        assert.equal(storage.getItem('score'), null);
        assert.equal(storage.setItem('score', 9), false);
        assert.equal(storage.readNumber('score'), 9);
        storage.removeItem('score');
        assert.equal(storage.getItem('score'), null);
        assert.equal(storage.available, false);
        assert.ok(notices > 0);
    }
});

test('quota failure preserves previous disk data and newest in-memory result', () => {
    const native = nativeStorage({ score: '4', otherGame: '27' });
    const storage = createStorage(() => native);
    assert.equal(storage.readNumber('score'), 4);
    native.setItem = () => { throw Error('QuotaExceededError'); };
    storage.setItem('score', '12');
    assert.equal(storage.readNumber('score'), 12);
    assert.equal(native.values.get('score'), '4');
    assert.equal(native.values.get('otherGame'), '27');
});

test('reads still see updates from another tab when no failed write is pending', () => {
    const native = nativeStorage({ score: '2' });
    const storage = createStorage(() => native);
    storage.readNumber('score');
    native.values.set('score', '8');
    assert.equal(storage.readNumber('score'), 8);
    native.getItem = () => { throw Error('SecurityError'); };
    assert.equal(storage.readNumber('score'), 8);
});

test('bad JSON and incorrect shapes use defaults without deleting the original', () => {
    for (const raw of ['{', 'null', '12', '"text"', '{"0":5}']) {
        const native = nativeStorage({ collection: raw });
        const storage = createStorage(() => native);
        assert.deepEqual(storage.readJSON('collection', [], Array.isArray), []);
        assert.equal(native.values.get('collection'), raw);
    }
});

test('invalid, negative and infinite scores cannot poison future comparisons', () => {
    for (const raw of ['NaN', 'Infinity', '-3', '{}', '12px', '']) {
        assert.equal(createStorage(() => nativeStorage({ score: raw })).readNumber('score'), 0);
    }
    assert.equal(createStorage(() => nativeStorage({ time: '12.75' })).readNumber('time'), 12.75);
});

test('malformed room records never trigger an automatic online resume', () => {
    for (const value of [{}, { code: '1234' }, { code: '1234', token: 'abcd1234', seat: 9 }, { code: 1234, token: 'abcd1234', seat: 0 }]) {
        assert.equal(createStorage(() => nativeStorage({ room: JSON.stringify(value) })).readRoomSession('room'), null);
    }
    const valid = { code: '0123', token: 'abcd1234', seat: 5 };
    const storage = createStorage(() => nativeStorage({ room: JSON.stringify(valid) }));
    assert.equal(storage.readRoomSession('room'), null);
    assert.deepEqual(storage.readRoomSession('room', 6), valid);
});
