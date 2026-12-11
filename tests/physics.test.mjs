// 物理模块的单元测试：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { BALL_RADIUS, TUNING, createBall, createWorld, stepBall, castCameraRay } from '../src/physics.js';

const DT = 1 / 240;
const IDLE = { x: 0, z: 0, jumpHeld: false, jumpPressed: false };

function run(ball, world, seconds, inputFn = () => IDLE, onStep) {
  const events = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const input = inputFn(i * DT, ball);
    const stepEvents = [];
    stepBall(ball, input, DT, world, stepEvents);
    events.push(...stepEvents);
    if (onStep) onStep(ball, stepEvents);
  }
  return events;
}

function ballAt(x, y, z, vx = 0, vy = 0, vz = 0) {
  const b = createBall();
  b.pos.set(x, y, z);
  b.vel.set(vx, vy, vz);
  return b;
}

const EMPTY = createWorld([]);
// 一堵沿 X 方向的长墙：位于 z = -10，厚 1，高 1.2
const WALL = createWorld([{ x: 0, z: -10, w: 20, h: 1.2, d: 1, yaw: 0 }]);
// 旋转 45° 的方柱：中心 (6, 0)
const PILLAR = createWorld([{ x: 6, z: 0, w: 2, h: 2, d: 2, yaw: Math.PI / 4 }]);

test('静止时稳稳停在地面上', () => {
  const b = createBall();
  run(b, EMPTY, 1);
  assert.ok(Math.abs(b.pos.y - BALL_RADIUS) < 1e-6);
  assert.equal(b.grounded, true);
  assert.ok(b.vel.length() < 1e-6);
});

test('按一次方向键：加速到走路速度后保持恒定，不会冲到最高速度', () => {
  const b = createBall();
  // 场地开大一点，别中途撞到边界
  const FAR = createWorld([], { type: 'circle', size: TUNING.boundRadius + 200 });
  run(b, FAR, 3, () => ({ x: 0, z: -1, jumpHeld: false, jumpPressed: false }));
  const speed = Math.hypot(b.vel.x, b.vel.z);
  assert.ok(Math.abs(speed - TUNING.walkSpeed) < 1e-6, `走路速度 ${speed}`);
  assert.ok(TUNING.walkSpeed < TUNING.maxSpeed, '走路速度低于滚动最高速度');
  const z1 = b.pos.z;
  run(b, FAR, 1, () => ({ x: 0, z: -1, jumpHeld: false, jumpPressed: false }));
  assert.ok(Math.abs(z1 - b.pos.z - TUNING.walkSpeed) < 1e-6, `匀速：1 秒走了 ${z1 - b.pos.z}`);
});

test('再按一次方向键（boost）：用更快的加速度冲到最高速度并维持；无输入时停下', () => {
  const b = createBall();
  const FAR = createWorld([], { type: 'circle', size: TUNING.boundRadius + 200 });
  run(b, FAR, TUNING.walkSpeed / TUNING.accel + 0.1, () => ({ x: 0, z: -1, jumpHeld: false, jumpPressed: false }));
  assert.ok(Math.abs(Math.hypot(b.vel.x, b.vel.z) - TUNING.walkSpeed) < 1e-6);
  const boost = { x: 0, z: -1, jumpHeld: false, jumpPressed: false, boost: true };
  run(b, FAR, (TUNING.maxSpeed - TUNING.walkSpeed) / TUNING.rollAccel + 0.2, () => boost);
  assert.ok(Math.abs(Math.hypot(b.vel.x, b.vel.z) - TUNING.maxSpeed) < 1e-6);
  assert.ok(TUNING.rollAccel > TUNING.accel * 2, '滚起来之后提速明显更快');
  const z1 = b.pos.z;
  run(b, FAR, 1, () => boost);
  assert.ok(Math.abs(z1 - b.pos.z - TUNING.maxSpeed) < 1e-6, `维持最高速度：1 秒走了 ${z1 - b.pos.z}`);
  assert.ok(b.pos.z < -5);
  run(b, FAR, 1);
  assert.ok(Math.hypot(b.vel.x, b.vel.z) < 1e-6);
});

test('滚完再按住方向键（不再按第二次）：按减速度降回走路速度', () => {
  const b = ballAt(0, BALL_RADIUS, 0, 0, 0, -TUNING.maxSpeed);
  const FAR = createWorld([], { type: 'circle', size: TUNING.boundRadius + 200 });
  run(b, FAR, (TUNING.maxSpeed - TUNING.walkSpeed) / TUNING.friction + 0.1, () => ({ x: 0, z: -1, jumpHeld: false, jumpPressed: false }));
  const speed = Math.hypot(b.vel.x, b.vel.z);
  assert.ok(Math.abs(speed - TUNING.walkSpeed) < 1e-6, `速度 ${speed}`);
});

test('往回按方向键：按减速度刹车到停下，而不是慢慢掉头', () => {
  const b = ballAt(0, BALL_RADIUS, 0, 0, 0, TUNING.maxSpeed);
  const FAR = createWorld([], { type: 'circle', size: TUNING.boundRadius + 200 });
  run(b, FAR, TUNING.maxSpeed / TUNING.friction, () => ({ x: 0, z: -1, jumpHeld: false, jumpPressed: false, boost: true }));
  assert.ok(b.vel.z <= 1e-6, `应当已经刹住：vz ${b.vel.z}`);
});

test('轻点空格是小跳，按住空格跳得更高', () => {
  const apex = (hold) => {
    const b = createBall();
    let top = 0;
    let first = true;
    run(b, EMPTY, 1.5, () => {
      const input = { x: 0, z: 0, jumpHeld: hold, jumpPressed: first };
      first = false;
      return input;
    }, (ball) => { top = Math.max(top, ball.pos.y - BALL_RADIUS); });
    return top;
  };
  const tap = apex(false);
  const held = apex(true);
  assert.ok(tap > 0.5 && tap < 1.2, `tap apex ${tap}`);
  assert.ok(held > 2.8 && held < 3.4, `held apex ${held}`);
  assert.ok(held > tap * 2.5);
});

test('一直按住空格会连续起跳', () => {
  const b = createBall();
  const events = run(b, EMPTY, 3, () => ({ x: 0, z: 0, jumpHeld: true, jumpPressed: false }));
  assert.ok(events.filter((e) => e.type === 'jump').length >= 3);
});

test('按住空格时落地不回弹，立刻进入下一跳', () => {
  const count = (hold) => {
    const b = createBall();
    let first = true;
    let rebounds = 0; // 落地后速度仍向上的次数
    const events = run(b, EMPTY, 2, () => {
      const input = { x: 0, z: 0, jumpHeld: hold, jumpPressed: !hold && first };
      first = false;
      return input;
    }, (ball, evs) => {
      if (evs.some((e) => e.type === 'land') && ball.vel.y > 0.5) rebounds++;
    });
    return { rebounds, jumps: events.filter((e) => e.type === 'jump').length };
  };
  const held = count(true);
  const free = count(false);
  assert.equal(held.rebounds, 0);
  assert.ok(held.jumps >= 3, `jumps ${held.jumps}`); // 一次约 0.93 秒，2 秒内应连跳 3 次
  assert.equal(free.jumps, 1);
  assert.ok(free.rebounds >= 1, '不按空格时落地照常小幅回弹');
});

test('正撞墙：反弹速度与撞击速度成正比，撞得越快弹得越远', () => {
  const hit = (speed) => {
    const b = ballAt(0, BALL_RADIUS, -9.45, 0, 0, -speed);
    let out = null;
    run(b, WALL, 2, () => IDLE, (ball, evs) => {
      const e = evs.find((x) => x.type === 'bounce');
      if (e && !out) out = { speed: e.speed, vz: ball.vel.z };
    });
    return { ...out, z: b.pos.z };
  };
  const slow = hit(4);
  const fast = hit(TUNING.maxSpeed);
  assert.ok(slow && fast);
  assert.ok(Math.abs(slow.vz - slow.speed * TUNING.wallRestitution) < 1e-9);
  assert.ok(Math.abs(fast.vz - fast.speed * TUNING.wallRestitution) < 1e-9);
  assert.ok(fast.speed > slow.speed * 2);
  assert.ok(fast.z - slow.z > 1.0, `fast z ${fast.z}, slow z ${slow.z}`);
});

test('斜撞墙：按法线镜像反弹，切向速度不变', () => {
  const b = ballAt(0, BALL_RADIUS, -9.45, 6, 0, -8);
  let seen = null;
  run(b, WALL, 0.2, () => IDLE, (ball, evs) => {
    const e = evs.find((x) => x.type === 'bounce');
    if (e && !seen) seen = { vx: ball.vel.x, vz: ball.vel.z, speed: e.speed };
  });
  assert.ok(seen);
  assert.ok(Math.abs(seen.vx - 6) < 0.3, `切向 ${seen.vx}`);
  assert.ok(Math.abs(seen.vz - seen.speed * TUNING.wallRestitution) < 1e-9);
  assert.ok(seen.vz > 0);
});

test('撞旋转 45° 的方柱：反弹方向由接触面法线决定', () => {
  // 方柱的一个斜面法线为 (-0.707, 0, 0.707)；球沿 +X、以 z=1 撞向该面中部
  const b = ballAt(4.172, BALL_RADIUS, 1.0, 9, 0, 0);
  let seen = null;
  run(b, PILLAR, 0.1, () => IDLE, (ball, evs) => {
    const e = evs.find((x) => x.type === 'bounce');
    if (e && !seen) seen = { vx: ball.vel.x, vz: ball.vel.z, nx: e.nx, nz: e.nz };
  });
  assert.ok(seen);
  assert.ok(Math.abs(seen.nx + Math.SQRT1_2) < 0.02 && Math.abs(seen.nz - Math.SQRT1_2) < 0.02, `法线 ${seen.nx},${seen.nz}`);
  // 法向分量反向并按恢复系数缩放，切向分量不变（碰撞前同一步里已经扣掉了一点摩擦）
  const vnIn = 9 * seen.nx;
  const vnOut = seen.vx * seen.nx + seen.vz * seen.nz;
  assert.ok(Math.abs(vnOut + TUNING.wallRestitution * vnIn) < 0.35, `vn ${vnIn} -> ${vnOut}`);
  const tx = -seen.nz;
  const tz = seen.nx;
  const vtIn = 9 * tx;
  const vtOut = seen.vx * tx + seen.vz * tz;
  assert.ok(Math.abs(vtOut - vtIn) < 0.35, `vt ${vtIn} -> ${vtOut}`);
  assert.ok(seen.vz > 7, `应当沿斜面弹开，vz ${seen.vz}`);
});

test('慢速贴墙不反弹，只沿墙滑行', () => {
  // 起点刚好贴着墙面，法向速度 2 < 阈值 3
  const b = ballAt(0, BALL_RADIUS, -9.5, 3, 0, -2);
  const events = run(b, WALL, 1, () => ({ x: 0.3, z: -0.954, jumpHeld: false, jumpPressed: false }));
  assert.equal(events.filter((e) => e.type === 'bounce').length, 0);
  assert.ok(b.pos.z > -9.5 - 1e-6, `z ${b.pos.z}`);
  assert.ok(b.pos.x > 1.5, `应当沿墙滑动，x=${b.pos.x}`);
});

test('不跳会被墙挡住；原地起跳够不着墙顶，助跑之后起跳可以越过', () => {
  const blocked = ballAt(0, BALL_RADIUS, -4);
  run(blocked, WALL, 2, () => ({ x: 0, z: -1, jumpHeld: false, jumpPressed: false }));
  assert.ok(blocked.pos.z > -10, `blocked z ${blocked.pos.z}`);

  // 原地起跳：水平速度从 0 开始，空中也加不快，飞不到墙那边
  const standing = ballAt(0, BALL_RADIUS, -4);
  let pressed = false;
  run(standing, WALL, 1.2, () => {
    const input = { x: 0, z: -1, jumpHeld: true, jumpPressed: !pressed };
    pressed = true;
    return input;
  });
  assert.ok(standing.pos.z > -10, `原地起跳不该越过：z ${standing.pos.z}`);

  // 助跑到 z = -5（已经走到走路速度）再起跳
  const over = ballAt(0, BALL_RADIUS, 0);
  pressed = false;
  run(over, WALL, 2, () => {
    const go = over.pos.z < -5;
    const input = { x: 0, z: -1, jumpHeld: go, jumpPressed: go && !pressed };
    if (go) pressed = true;
    return input;
  });
  assert.ok(over.pos.z < -12, `over z ${over.pos.z}`);
});

test('可以落在长方体顶面上并站稳', () => {
  const b = ballAt(0, 6, -10);
  run(b, WALL, 2);
  assert.ok(Math.abs(b.pos.y - (1.2 + BALL_RADIUS)) < 1e-3, `y ${b.pos.y}`);
  assert.equal(b.grounded, true);
  assert.ok(Math.abs(b.pos.z + 10) < 0.3);
});

test('高速下落会按恢复系数小幅回弹，最终停住', () => {
  const b = ballAt(0, 8, 0);
  let lands = 0;
  let top = 0;
  const events = run(b, EMPTY, 3, () => IDLE, (ball, evs) => {
    if (evs.some((e) => e.type === 'land')) lands++;
    if (lands === 1) top = Math.max(top, ball.pos.y - BALL_RADIUS); // 第一次落地后的回弹高度
  });
  const landEvents = events.filter((e) => e.type === 'land');
  assert.ok(landEvents.length >= 1 && landEvents.length <= 3, `lands ${landEvents.length}`);
  assert.ok(landEvents[0].speed > 15);
  // 回弹高度 ≈ (e·v)² / 2g
  const expect = (TUNING.floorRestitution * landEvents[0].speed) ** 2 / (2 * TUNING.gravity);
  assert.ok(top > 0.5 * expect && top <= expect + 1e-6, `rebound ${top} vs ${expect}`);
  assert.equal(b.grounded, true);
  assert.ok(Math.abs(b.pos.y - BALL_RADIUS) < 1e-6);
});

test('撞到场地边界会弹回场内', () => {
  const b = ballAt(0, BALL_RADIUS, TUNING.boundRadius - 4);
  let maxR = 0;
  let inward = false;
  const events = run(b, EMPTY, 2, () => ({ x: 0, z: 1, jumpHeld: false, jumpPressed: false }), (ball) => {
    maxR = Math.max(maxR, Math.hypot(ball.pos.x, ball.pos.z));
    if (ball.vel.z < -1) inward = true;
  });
  assert.ok(maxR <= TUNING.boundRadius + 1e-6, `maxR ${maxR}`);
  assert.ok(events.filter((e) => e.type === 'bounce').length >= 1);
  assert.ok(inward, '反弹后应当朝场内运动');
});

test('贴着地面高速撞墙不会穿墙', () => {
  const b = ballAt(0, BALL_RADIUS, 0, 0, 0, -30);
  run(b, WALL, 1);
  assert.ok(b.pos.z >= -9.5 - 1e-6, `z ${b.pos.z}`);
});

test('Vector3 未被污染', () => {
  const b = createBall();
  run(b, PILLAR, 0.5, () => ({ x: 1, z: 0, jumpHeld: true, jumpPressed: true }));
  assert.ok(b.pos instanceof Vector3);
});

// —— 圆柱障碍（圣诞树）与方形房间 ——

// 一个半径 2、高 3 的竖直圆柱，位于原点
const TREE = createWorld([{ type: 'cyl', x: 0, z: 0, r: 2, y0: 0, y1: 3 }]);
// 方形房间：四面墙都在 ±roomHalf
const ROOM = createWorld([], { type: 'square', size: TUNING.roomHalf });

test('正撞圆柱：反弹速度与撞击速度成正比', () => {
  const b = ballAt(0, BALL_RADIUS, -2.9, 0, 0, 10);
  let seen = null;
  run(b, TREE, 0.2, () => IDLE, (ball, evs) => {
    const e = evs.find((x) => x.type === 'bounce');
    if (e && !seen) seen = { speed: e.speed, vz: ball.vel.z, nz: e.nz };
  });
  assert.ok(seen);
  assert.ok(Math.abs(seen.nz + 1) < 1e-6, `法线 nz ${seen.nz}`);
  // 从 −Z 一侧撞上去，弹回来时速度朝 −Z
  assert.ok(Math.abs(seen.vz + seen.speed * TUNING.wallRestitution) < 1e-9, `vz ${seen.vz}`);
  assert.ok(seen.vz < 0);
});

test('斜撞圆柱：反弹方向沿接触点的径向', () => {
  // 球沿 +X 加速，从 z = 1.5 处擦向圆柱
  const b = ballAt(-6, BALL_RADIUS, 1.5);
  let seen = null;
  run(b, TREE, 1, () => ({ x: 1, z: 0, jumpHeld: false, jumpPressed: false }), (ball, evs) => {
    const e = evs.find((x) => x.type === 'bounce');
    if (e && !seen) seen = { nx: e.nx, nz: e.nz, x: e.x, z: e.z };
  });
  assert.ok(seen);
  // 接触点应当落在圆柱面上
  assert.ok(Math.abs(Math.hypot(seen.x, seen.z) - 2) < 1e-6, `接触点 ${seen.x}, ${seen.z}`);
  assert.ok(seen.nx < -0.5, `应当被弹向 −X 方向，nx ${seen.nx}`);
  assert.ok(seen.nz > 0, `z = 1.5 一侧的法线朝 +Z，nz ${seen.nz}`);
});

test('可以落在圆柱顶面上并站稳', () => {
  const b = ballAt(0.5, 6, 0.3);
  run(b, TREE, 2);
  assert.ok(Math.abs(b.pos.y - (3 + BALL_RADIUS)) < 1e-3, `y ${b.pos.y}`);
  assert.equal(b.grounded, true);
});

test('高速撞圆柱不会穿过去', () => {
  const b = ballAt(0, BALL_RADIUS, -10, 0, 0, 30);
  run(b, TREE, 1);
  assert.ok(b.pos.z < 0, `z ${b.pos.z}`);
});

test('球心陷进落地的圆柱里时，会被横向推出来，而不是压到地面以下', () => {
  const b = ballAt(0.5, BALL_RADIUS, 0.2);
  let minY = Infinity;
  run(b, TREE, 0.1, () => IDLE, (ball) => {
    minY = Math.min(minY, ball.pos.y);
  });
  assert.ok(minY >= BALL_RADIUS - 1e-6, `minY ${minY}`);
  assert.ok(Math.hypot(b.pos.x, b.pos.z) >= 2 + BALL_RADIUS - 1e-6, `d ${Math.hypot(b.pos.x, b.pos.z)}`);
});

test('悬空的圆柱（树叶层）可以从下方顶到：把球往下压', () => {
  // 圆柱底面在 y = 2.5，球从正下方往上顶
  const canopy = createWorld([{ type: 'cyl', x: 0, z: 0, r: 2, y0: 2.5, y1: 4 }]);
  const b = ballAt(0, 2.2, 0, 0, 6, 0);
  let maxY = 0;
  run(b, canopy, 0.5, () => IDLE, (ball) => {
    maxY = Math.max(maxY, ball.pos.y);
  });
  assert.ok(maxY <= 2.5 - BALL_RADIUS + 1e-6, `maxY ${maxY}`);
});

test('方形房间：四面墙都出不去，撞墙会反弹', () => {
  // 从房间中心加速到撞墙所需的时间，再多跑 0.6 秒
  const seconds = Math.sqrt((2 * (TUNING.roomHalf - BALL_RADIUS)) / TUNING.accel) + 0.6;
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const b = createBall();
    let maxAbs = 0;
    let bounced = false;
    run(b, ROOM, seconds, () => ({ x, z, jumpHeld: false, jumpPressed: false, boost: true }), (ball, evs) => {
      maxAbs = Math.max(maxAbs, Math.abs(ball.pos.x), Math.abs(ball.pos.z));
      if (evs.some((e) => e.type === 'bounce')) bounced = true;
    });
    assert.ok(maxAbs <= TUNING.roomHalf + 1e-6, `方向 ${x},${z} 最远 ${maxAbs}`);
    assert.ok(bounced, `方向 ${x},${z} 应当撞墙反弹`);
  }
});

test('方形房间：贴着墙滑进角落不会卡住，也不会穿墙', () => {
  // 从离墙角很近的地方慢慢顶过去：法向速度低于反弹阈值，只会贴墙滑行
  const b = ballAt(32.95, BALL_RADIUS, 32.95);
  const events = run(b, ROOM, 2, () => ({ x: 0.7071, z: 0.7071, jumpHeld: false, jumpPressed: false }));
  const lim = TUNING.roomHalf - BALL_RADIUS;
  assert.ok(Math.abs(b.pos.x - lim) < 1e-6, `x ${b.pos.x}`);
  assert.ok(Math.abs(b.pos.z - lim) < 1e-6, `z ${b.pos.z}`);
  assert.ok(Math.abs(b.pos.y - BALL_RADIUS) < 1e-6, `y ${b.pos.y}`);
  assert.equal(events.filter((e) => e.type === 'bounce').length, 0);
});

test('相机射线：算出到长方体和圆柱的距离，没挡住时返回上限', () => {
  const world = createWorld([
    { type: 'box', x: 0, z: -10, w: 20, h: 1.2, d: 1, yaw: 0 },
    { type: 'cyl', x: 6, z: 0, r: 2, y0: 0, y1: 3 },
  ]);
  // 朝 −Z 射向长墙：墙面在 z = −9.5
  assert.ok(Math.abs(castCameraRay(world, 0, 1, 0, 0, 0, -1, 20) - 9.5) < 1e-9);
  // 朝 +X 射向圆柱：侧面在 x = 4
  assert.ok(Math.abs(castCameraRay(world, 0, 1, 0, 1, 0, 0, 20) - 4) < 1e-9);
  // 朝 +Z：没有东西挡住
  assert.equal(castCameraRay(world, 0, 1, 0, 0, 0, 1, 20), 20);
  // 从圆柱内部往上：穿过顶面
  assert.ok(Math.abs(castCameraRay(world, 6, 1, 0, 0, 1, 0, 20) - 2) < 1e-9);
  // 从圆柱上方斜着往下：先碰到顶面
  const d = Math.hypot(1, 1);
  assert.ok(Math.abs(castCameraRay(world, 5, 5, 0, 1 / d, -1 / d, 0, 20) - 2 * d) < 1e-9);
});
