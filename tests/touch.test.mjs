// 触控操作的单元测试：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { STICK, LOOK_SPEED, stickVector, isRolling, localDelta } from '../src/touch.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('摇杆：没推、或者只推了一点（死区里）都算没动', () => {
  assert.deepEqual(stickVector(0, 0), { x: 0, y: 0, k: 0 });
  const v = stickVector(STICK.radius * 0.1, 0);
  assert.equal(v.x, 0);
  assert.equal(v.y, 0);
  assert.ok(near(v.k, 0.1), '比例照常记下来（滚不滚要用）');
});

test('摇杆：推得越远越快，推到头是 1，再往外推也不会超过 1', () => {
  const half = stickVector(STICK.radius * 0.58, 0);
  const full = stickVector(STICK.radius, 0);
  const over = stickVector(STICK.radius * 3, 0);
  assert.ok(half.x > 0 && half.x < 1);
  assert.ok(near(full.x, 1));
  assert.ok(near(over.x, 1));
  assert.ok(near(Math.hypot(half.x, half.y), half.x), '方向不变');
  // 死区刚过一点点时几乎为 0，不会一下跳到很大
  assert.ok(stickVector(STICK.radius * (STICK.dead + 0.01), 0).x < 0.05);
});

test('摇杆：屏幕上方是"前"、右方是"右"，方向和手指一致', () => {
  const up = stickVector(0, -STICK.radius);
  assert.ok(near(up.x, 0) && near(up.y, 1));
  const right = stickVector(STICK.radius, 0);
  assert.ok(near(right.x, 1) && near(right.y, 0));
  const diag = stickVector(STICK.radius, STICK.radius); // 右下
  assert.ok(diag.x > 0 && diag.y < 0);
  assert.ok(near(diag.x, -diag.y), '斜着推时两个分量一样大');
});

test('摇杆：半径为 0 或输入不是数字时不炸', () => {
  assert.deepEqual(stickVector(10, 10, 0), { x: 0, y: 0, k: 0 });
  assert.deepEqual(stickVector(Number.NaN, 0), { x: 0, y: 0, k: 0 });
});

test('滚：推到外圈才开始滚，往回松到内圈才停（回差）', () => {
  assert.equal(isRolling(0.5), false);
  assert.equal(isRolling(STICK.rollOn), true);
  assert.equal(isRolling(0.85, false), false, '没在滚时，85% 还不够');
  assert.equal(isRolling(0.85, true), true, '已经在滚了，85% 还算在滚');
  assert.equal(isRolling(STICK.rollOff - 0.01, true), false, '松回内圈才停');
});

test('竖屏时界面转了 90°：屏幕位移换成界面自己的位移', () => {
  assert.deepEqual(localDelta(3, -4, false), { x: 3, y: -4 });
  // 界面顺时针转了 90°：屏幕"向下"是界面的"向右"，屏幕"向右"是界面的"向上"
  assert.deepEqual(localDelta(3, -4, true), { x: -4, y: -3 });
  assert.deepEqual(localDelta(0, 10, true), { x: 10, y: 0 });
  assert.deepEqual(localDelta(10, 0, true), { x: 0, y: -10 });
});

test('滑动转视角的灵敏度是有限的小数', () => {
  assert.ok(LOOK_SPEED > 0.002 && LOOK_SPEED < 0.01);
});
