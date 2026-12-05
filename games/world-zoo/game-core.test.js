const test = require('node:test');
const assert = require('node:assert/strict');
const { pointerCell, tracePointerPath } = require('./game-core.js');

for (const width of [278, 344, 500]) {
  const geometry = { left: 21, top: 170, width, height: width, gap: 5 };
  const size = (width - 20) / 5;
  const pitch = size + 5;
  const cell = (row, col) => ({ row, col });
  const point = (row, col) => ({ x: geometry.left + size / 2 + col * pitch, y: geometry.top + size / 2 + row * pitch });
  const trace = (path, from, to) => tracePointerPath(path, from, to, geometry);

  test(`${width}px: fast swipe includes crossed letters and can undo them`, () => {
    const path = trace([cell(0, 0)], point(0, 0), point(0, 4));
    assert.deepEqual(path, [0, 1, 2, 3, 4].map(col => cell(0, col)));
    assert.deepEqual(trace(path, point(0, 4), point(0, 0)), [cell(0, 0)]);
  });
  test(`${width}px: gaps accept starts but boundary jitter does not add a letter`, () => {
    const edge = point(0, 0);
    edge.x += pitch / 2;
    assert.ok(pointerCell(edge, geometry));
    assert.deepEqual(trace([cell(0, 0)], point(0, 0), { ...edge, x: edge.x + 1 }), [cell(0, 0)]);
  });
  test(`${width}px: rounded turn connects, diagonal shortcut does not`, () => {
    const nearCorner = { ...point(0, 1), x: point(0, 1).x - size * 0.2 };
    let path = trace([cell(0, 0)], point(0, 0), nearCorner);
    path = trace(path, nearCorner, point(1, 1));
    assert.deepEqual(path, [cell(0, 0), cell(0, 1), cell(1, 1)]);
    assert.deepEqual(trace([cell(0, 0)], point(0, 0), point(1, 1)), [cell(0, 0)]);
  });
  test(`${width}px: reentry from outside does not bridge untouched cells`, () => {
    const outside = { x: geometry.left - 20, y: geometry.top - 20 };
    assert.equal(pointerCell(outside, geometry), null);
    assert.deepEqual(trace([cell(0, 0)], outside, point(0, 4)), [cell(0, 0)]);
  });
  test(`${width}px: loops cannot reuse earlier letters`, () => {
    const path = [cell(0, 0), cell(0, 1), cell(1, 1), cell(1, 0)];
    assert.deepEqual(trace(path, point(1, 0), point(0, 0)), path);
  });
}
