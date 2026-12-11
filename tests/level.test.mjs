// 关卡生成的单元测试：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { BALL_RADIUS, TUNING, createBall, createWorld, stepBall, obstacleDistance, spherePenetration } from '../src/physics.js';
import { BOXES, ROOM, collidersFor, createLevel, mulberry32, roomColliders, treeTiers } from '../src/level.js';

const DT = 1 / 240;
const IDLE = { x: 0, z: 0, jumpHeld: false, jumpPressed: false };
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

test('原始场景的长方体布局保持不变', () => {
  assert.equal(BOXES.length, 20);
  assert.ok(BOXES.every((b) => b.h <= 2.4), '原始障碍都在最大跳跃高度以内');
  assert.equal(createWorld(BOXES).bound.type, 'circle');
});

test('同一个种子得到同一份布局，不同种子不同', () => {
  const a = createLevel(7);
  const b = createLevel(7);
  const c = createLevel(8);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.props, c.props);
});

test('每份布局里既有圣诞树也有礼物盒', () => {
  for (const seed of SEEDS) {
    const { props } = createLevel(seed);
    const trees = props.filter((p) => p.kind === 'tree').length;
    const gifts = props.filter((p) => p.kind !== 'tree').length;
    assert.ok(trees >= 8, `种子 ${seed} 只有 ${trees} 棵树`);
    assert.ok(gifts >= 8, `种子 ${seed} 只有 ${gifts} 个礼物盒`);
    assert.ok(trees + gifts >= 30, `种子 ${seed} 道具太少：${trees + gifts}`);
  }
});

test('圣诞树的碰撞体：花盆落地，叶子一层比一层小，顶层到树冠顶', () => {
  for (const seed of SEEDS) {
    for (const p of createLevel(seed).props.filter((q) => q.kind === 'tree')) {
      const shape = treeTiers(p);
      const cols = collidersFor(p);
      assert.equal(cols.length, shape.tiers.length + 1);
      assert.equal(cols[0].y0, 0);
      assert.ok(cols[0].r < cols[1].r, '花盆比最底层叶子细');
      for (let i = 2; i < cols.length; i++) {
        assert.ok(cols[i].r < cols[i - 1].r, `种子 ${seed}：第 ${i} 层应当更细`);
        assert.ok(cols[i].y0 >= cols[i - 1].y0);
        assert.ok(cols[i].y1 > cols[i].y0);
      }
      const top = shape.tiers[shape.tiers.length - 1];
      assert.ok(Math.abs(top.y + top.h - p.H) < 1e-9, '树冠顶 = H');
      assert.ok(p.H > p.R * 2.2 && p.H < p.R * 3.6, `树的比例 ${p.H / p.R}`);
    }
  }
});

test('礼物盒的碰撞体和外形一致', () => {
  for (const seed of SEEDS) {
    for (const p of createLevel(seed).props) {
      const cols = collidersFor(p);
      assert.ok(cols.length >= 1);
      if (p.kind === 'gift') {
        assert.equal(cols.length, 1);
        assert.deepEqual(
          { ...cols[0], type: 'box' },
          { type: 'box', x: p.x, z: p.z, w: p.w, h: p.h, d: p.d, yaw: p.yaw },
        );
        assert.ok(p.h <= 2.4, '礼物盒可以跳过去');
      } else if (p.kind === 'stack') {
        assert.equal(cols.length, 2);
        assert.equal(cols[1].y0, p.h1);
        assert.ok(p.h1 + p.h2 <= 2.4, '礼物堆可以跳过去');
      } else if (p.kind === 'round') {
        assert.equal(cols[0].type, 'cyl');
        assert.equal(cols[0].r, p.r);
        assert.ok(p.h <= 2.4);
      }
    }
  }
});

test('所有道具都在房间里，离开墙至少一个球的距离', () => {
  const lim = ROOM.half - BALL_RADIUS;
  for (const seed of SEEDS) {
    for (const c of createLevel(seed).colliders) {
      let ex;
      let ez;
      if (c.type === 'cyl') {
        ex = ez = c.r;
      } else {
        const cos = Math.abs(Math.cos(c.yaw));
        const sin = Math.abs(Math.sin(c.yaw));
        ex = (c.w / 2) * cos + (c.d / 2) * sin;
        ez = (c.w / 2) * sin + (c.d / 2) * cos;
      }
      assert.ok(Math.abs(c.x) + ex <= lim, `种子 ${seed}：${c.type} 太靠近 X 方向的墙`);
      assert.ok(Math.abs(c.z) + ez <= lim, `种子 ${seed}：${c.type} 太靠近 Z 方向的墙`);
    }
  }
});

test('出生点周围是空的', () => {
  for (const seed of SEEDS) {
    const world = createWorld(createLevel(seed).colliders, { type: 'square', size: ROOM.half });
    const d = obstacleDistance(world, 0, BALL_RADIUS, 0);
    assert.ok(d >= 4, `种子 ${seed}：出生点离障碍只有 ${d.toFixed(2)}`);
  }
});

test('房间装饰的碰撞体：壁炉贴墙、墙角树不贴墙、扶手椅在角落', () => {
  const cols = roomColliders();
  const fp = cols.find((c) => c.type === 'box' && c.z < -30);
  assert.ok(fp, '有壁炉');
  assert.ok(Math.abs(fp.z - fp.d / 2 + ROOM.half) < 1e-9, '壁炉背面贴着北墙');
  for (const t of ROOM.cornerTrees) {
    const gap = Math.min(ROOM.half - Math.abs(t.x), ROOM.half - Math.abs(t.z)) - t.R * 1.12;
    assert.ok(gap > 0 && gap < 2 * BALL_RADIUS, `墙角树离墙 ${gap.toFixed(2)}：猫钻不进去，也不会卡住`);
  }
  const chair = cols[cols.length - 1];
  assert.ok(chair.x < -ROOM.half + 6 && chair.z > ROOM.half - 6, '扶手椅在西南角');
});

test('随机乱跑：不会陷进任何障碍物，也不会跑出房间', () => {
  for (const seed of SEEDS.slice(0, 12)) {
    const level = createLevel(seed);
    const world = createWorld([...roomColliders(), ...level.colliders], { type: 'square', size: TUNING.roomHalf });
    const rnd = mulberry32(seed * 7919);
    const b = createBall();
    let input = IDLE;
    let worst = 0;
    let far = 0;
    for (let i = 0; i < 20 * 240; i++) {
      if (i % 120 === 0) {
        const a = rnd() * Math.PI * 2;
        input = { x: Math.cos(a), z: Math.sin(a), jumpHeld: rnd() < 0.5, jumpPressed: rnd() < 0.5, boost: rnd() < 0.5 };
      }
      stepBall(b, input, DT, world, []);
      input.jumpPressed = false;
      worst = Math.max(worst, spherePenetration(world, b.pos.x, b.pos.y, b.pos.z));
      far = Math.max(far, Math.abs(b.pos.x), Math.abs(b.pos.z));
      assert.ok(b.pos.y >= BALL_RADIUS - 1e-9, `种子 ${seed} 第 ${i} 步：掉到地面以下 y=${b.pos.y}`);
    }
    assert.ok(worst < 0.05, `种子 ${seed}：最深穿透 ${worst.toFixed(4)}`);
    assert.ok(far <= TUNING.roomHalf + 1e-6, `种子 ${seed}：跑出房间 ${far}`);
  }
});
