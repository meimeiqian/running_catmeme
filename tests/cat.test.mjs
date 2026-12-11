// 猫的走 / 滚切换、回正、收放四肢、挤压的单元测试：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Cat, CHARACTERS, ROLL_START, ROLL_STOP } from '../src/cat.js';
import { BALL_RADIUS, TUNING } from '../src/physics.js';

const DT = 1 / 60;

// 妙脆角耳朵的贴图用 canvas 画，Node 里没有 DOM：给一个只接受调用、不做事的假 canvas
const fakeCtx = new Proxy(
  {},
  {
    get: (_, key) => (key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : key === 'createPattern' ? () => ({}) : () => {}),
    set: () => true,
  },
);
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };

function makeCat(id) {
  return new Cat(new THREE.Texture(), id);
}

/** 以固定水平速度推进若干秒（默认落地），并把移动方向告诉猫。 */
function run(cat, seconds, state = {}) {
  const vx = state.vx || 0;
  const vz = state.vz || 0;
  if (Math.hypot(vx, vz) > 0.8) cat.setFacing(Math.atan2(vx, vz));
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) cat.update(DT, { vx: 0, vz: 0, grounded: true, time: i * DT, ...state });
}

const dirOf = (cat, x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(cat.root.quaternion);

/** 世界空间里的一点，经过形变后到了哪里（相对球心）。 */
function deformWorld(cat, x, y, z) {
  const p = new THREE.Vector3(x, y, z).applyQuaternion(cat.root.quaternion.clone().invert());
  return p.applyMatrix4(cat.deform.matrix).applyQuaternion(cat.root.quaternion);
}

/** 脚的最低点离球心有多远（按四肢当前的摆动角度算，再算上身体抬高）。 */
function footReach(cat, l) {
  const tip = new THREE.Vector3(0, -0.515 * l.pivot.scale.x, 0).applyQuaternion(l.pivot.quaternion).add(l.pivot.position);
  tip.y += cat.model.position.y;
  return tip.length();
}

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const sameQuat = (a, b) => ['x', 'y', 'z', 'w'].every((k) => near(a[k], b[k], 1e-12));

test('速度不超过开始滚的阈值时是走：保持直立、面朝移动方向、四肢摆动', () => {
  const cat = makeCat();
  let swing = 0;
  for (let i = 0; i < 18; i++) {
    run(cat, DT, { vx: 0.6 * ROLL_START, vz: -0.8 * ROLL_START }); // 速度正好在阈值上
    swing = Math.max(swing, Math.abs(cat.limbs[0].pivot.rotation.x));
  }
  assert.equal(cat.rolling, false);
  const up = dirOf(cat, 0, 1, 0);
  const fwd = dirOf(cat, 0, 0, 1);
  assert.ok(up.y > 0.99, `up.y ${up.y}`); // 只有一点前倾
  assert.ok(fwd.x * 0.6 + fwd.z * -0.8 > 0.99, `面朝移动方向：${fwd.x}, ${fwd.z}`);
  assert.ok(near(cat.limbs[0].pivot.scale.x, 1), '四肢没有收起');
  assert.ok(swing > 0.3, `四肢应当摆动，${swing}`);
});

test('速度超过阈值时整只猫像球一样滚：转过的角度 = 路程 / 半径', () => {
  const cat = makeCat();
  const v = 15;
  const T = 0.15;
  run(cat, T, { vx: v, vz: 0 });
  assert.equal(cat.rolling, true);
  const ang = 2 * Math.acos(Math.min(1, Math.abs(cat.root.quaternion.w)));
  assert.ok(near(ang, (v * T) / BALL_RADIUS), `角度 ${ang}`);
  // 朝 +X 滚：球顶倒向 +X（转轴是 上 × 速度方向 = -Z）
  const up = dirOf(cat, 0, 1, 0);
  assert.ok(near(up.x, Math.sin(ang)) && near(up.y, Math.cos(ang)), `up ${up.x}, ${up.y}`);
});

test('滚动方向跟着速度方向走', () => {
  const a = makeCat();
  run(a, 0.1, { vx: 0, vz: 15 }); // 朝 +Z
  assert.ok(dirOf(a, 0, 1, 0).z > 0.5);
  const b = makeCat();
  run(b, 0.1, { vx: -15, vz: 0 }); // 朝 -X
  assert.ok(dirOf(b, 0, 1, 0).x < -0.5);
});

test('在阈值附近不来回切换', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: ROLL_START, vz: 0 }); // 正好在上限：走
  assert.equal(cat.rolling, false);
  run(cat, 0.3, { vx: ROLL_START + 0.1, vz: 0 }); // 刚过上限：开始滚
  assert.equal(cat.rolling, true);
  run(cat, 0.3, { vx: ROLL_STOP + 0.1, vz: 0 }); // 降到下限以上：还在滚
  assert.equal(cat.rolling, true);
  run(cat, 0.3, { vx: ROLL_STOP - 0.1, vz: 0 }); // 再低一点：转回直立
  assert.equal(cat.rolling, false);
});

test('roll 为真（再按一次方向键）：速度再低也立刻开始滚，没有走路过渡', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 0, vz: 0 });
  cat.update(DT, { vx: 0, vz: 0, grounded: true, time: 0, roll: true });
  assert.equal(cat.rolling, true);
});

test('roll 变回假之后：速度降到阈值以下才转回直立', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 0, vz: 20, roll: true });
  assert.equal(cat.rolling, true);
  run(cat, 0.2, { vx: 0, vz: ROLL_STOP + 1.5 }); // 速度还在阈值以上：继续滚
  assert.equal(cat.rolling, true);
  run(cat, 0.2, { vx: 0, vz: ROLL_STOP - 1.5 }); // 降到阈值以下：转回直立
  assert.equal(cat.rolling, false);
});

test('滚动时耳朵、四肢、尾巴都收在球面以内，身体落到球心高度', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 15, vz: 0 });
  const parts = [...cat.ears, ...cat.limbs.map((l) => l.pivot), cat.tail];
  // 各部件包围球半径的保守估计（× 当前缩放）
  const reach = [0.7, 0.7, 0.6, 0.6, 0.6, 0.6, 1.25];
  parts.forEach((p, i) => {
    assert.ok(p.scale.x < 0.4, `缩放 ${p.scale.x}`);
    assert.ok(p.position.length() + reach[i] * p.scale.x < 1, `部件 ${i} 伸出球面：${p.position.length() + reach[i] * p.scale.x}`);
  });
  assert.ok(near(cat.model.position.y, 0, 1e-3), `lift ${cat.model.position.y}`);
});

test('刚超过阈值开始滚的那几帧，四肢也收得够快，不会穿出球面', () => {
  const cat = makeCat();
  for (let i = 0; i < 8; i++) {
    run(cat, DT, { vx: 0, vz: ROLL_START + 1 });
    for (const l of cat.limbs) assert.ok(footReach(cat, l) < 1, `第 ${i + 1} 帧脚伸出球面：${footReach(cat, l)}`);
  }
});

test('速度降回阈值以下：转回直立接着走，面朝移动方向', () => {
  const cat = makeCat();
  run(cat, 0.37, { vx: 0, vz: 15 }); // 滚了 5.55 弧度
  run(cat, 0.6, { vx: 9, vz: 0 }); // 降到 9：边走边转正
  assert.equal(cat.rolling, false);
  assert.equal(cat.recover, 1);
  const up = dirOf(cat, 0, 1, 0);
  const fwd = dirOf(cat, 0, 0, 1);
  assert.ok(up.y > 0.99, `up.y ${up.y}`);
  assert.ok(fwd.x > 0.99, `fwd.x ${fwd.x}`);
  assert.ok(near(cat.limbs[0].pivot.scale.x, 1, 0.01));
  assert.ok(near(cat.ears[0].scale.x, 1, 0.01));
});

test('从滚动转回直立时略微过冲，耳朵四肢弹出时也带一点过冲', () => {
  const cat = makeCat();
  run(cat, 0.08, { vx: 15, vz: 0 }); // 倾斜 1.2 弧度
  const lean = dirOf(cat, 0, 1, 0).clone().setY(0).normalize(); // 倒向的方向
  let minLean = Infinity;
  let maxScale = 0;
  for (let i = 0; i < 60; i++) {
    cat.update(DT, { vx: 0, vz: 0, grounded: true, time: i * DT });
    minLean = Math.min(minLean, dirOf(cat, 0, 1, 0).dot(lean));
    maxScale = Math.max(maxScale, cat.limbs[0].pivot.scale.x);
  }
  assert.ok(minLean < -0.03, `应当先晃过头，min ${minLean}`);
  assert.ok(Math.abs(dirOf(cat, 0, 1, 0).dot(lean)) < 1e-9, '最后稳稳站直');
  assert.ok(maxScale > 1.03 && maxScale < 1.25, `弹出过冲 ${maxScale}`);
});

test('速度降到阈值以下就转正，不必等落地', () => {
  const cat = makeCat();
  run(cat, 0.08, { vx: 15, vz: 0 });
  for (let i = 0; i < 24; i++) cat.update(DT, { vx: 5, vz: 0, grounded: false, time: 0 });
  assert.equal(cat.rolling, false);
  assert.ok(dirOf(cat, 0, 1, 0).y > 0.99);
});

test('走的时候再次加速：从当前姿态接着滚', () => {
  const cat = makeCat();
  run(cat, 0.08, { vx: 15, vz: 0 });
  run(cat, 0.1, { vx: 8, vz: 0 }); // 转正到一半
  const q = cat.root.quaternion.clone();
  run(cat, DT, { vx: 15, vz: 0 });
  assert.equal(cat.rolling, true);
  const d = cat.root.quaternion.clone().multiply(q.clone().invert());
  const ang = 2 * Math.acos(Math.min(1, Math.abs(d.w)));
  assert.ok(near(ang, 15 * DT, 1e-6), `这一帧转了 ${ang}`);
});

test('撞墙挤压沿世界空间法线，与猫当前滚到哪里无关', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 14, vz: 6 }); // 任意姿态
  cat.squash(1, 0, 0, 0.3); // 墙在 -X 一侧，墙面法线 +X
  cat.update(0, { vx: 0, vz: 0, grounded: true, time: 0 });
  const contact = deformWorld(cat, -1, 0, 0);
  const far = deformWorld(cat, 1, 0, 0);
  const top = deformWorld(cat, 0, 1, 0);
  const side = deformWorld(cat, 0, 0, 1);
  assert.ok(near(contact.x, -1) && near(contact.y, 0) && near(contact.z, 0), `接触点不动：${contact.x}, ${contact.y}, ${contact.z}`);
  assert.ok(near(far.x, 2 * 0.7 - 1), `对面被压到 ${far.x}`);
  assert.ok(near(top.y, 1), `水平撞击不在竖直方向鼓出：${top.y}`);
  assert.ok(near(side.z, 1 / Math.sqrt(0.7)), `侧向鼓出 ${side.z}`);
});

test('落地挤压以地面接触点为锚点', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 0, vz: 15 });
  cat.squash(0, 1, 0, 0.3);
  cat.update(0, { vx: 0, vz: 0, grounded: true, time: 0 });
  assert.ok(near(deformWorld(cat, 0, -1, 0).y, -1), '脚底不动');
  assert.ok(near(deformWorld(cat, 0, 1, 0).y, 2 * 0.7 - 1), '头顶压低');
  assert.ok(near(deformWorld(cat, 1, 0, 0).x, 1 / Math.sqrt(0.7)), '四周鼓出');
});

test('reset 回到初始直立姿态', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 14, vz: -6 });
  cat.reset();
  assert.equal(cat.rolling, false);
  assert.ok(dirOf(cat, 0, 1, 0).y > 1 - 1e-9);
  assert.ok(near(cat.limbs[0].pivot.scale.x, 1));
});

// —— 角色：身体和运动完全一样，区别只在外观 ——

test('角色列表：原版和妙脆角；不认识的 id 用原版', () => {
  assert.deepEqual(
    CHARACTERS.map((c) => c.id),
    ['classic', 'bugle'],
  );
  assert.equal(makeCat().id, 'classic');
  assert.equal(makeCat('bugle').id, 'bugle');
  assert.equal(makeCat('nope').id, 'classic');
});

test('妙脆角角色的走 / 滚 / 挤压与原版逐帧一致', () => {
  const a = makeCat();
  const b = makeCat('bugle');
  const steps = [
    { vx: 6, vz: -8, grounded: true }, // 走
    { vx: 0, vz: 15, grounded: true }, // 滚
    { vx: 9, vz: 0, grounded: false }, // 空中转正
    { vx: 0, vz: 0, grounded: true }, // 站住
  ];
  for (let i = 0; i < 400; i++) {
    const st = steps[Math.floor(i / 100)];
    for (const cat of [a, b]) {
      if (Math.hypot(st.vx, st.vz) > 0.8) cat.setFacing(Math.atan2(st.vx, st.vz));
      cat.update(DT, { ...st, time: i * DT });
    }
    if (i === 150) {
      a.squash(1, 0, 0, 0.3); // 同一帧撞墙
      b.squash(1, 0, 0, 0.3);
    }
    assert.ok(sameQuat(a.root.quaternion, b.root.quaternion), `第 ${i} 帧姿态不同`);
    assert.equal(a.rolling, b.rolling);
    assert.ok(near(a.tuck, b.tuck) && near(a.s, b.s) && near(a.phase, b.phase));
    for (let k = 0; k < 4; k++) {
      assert.ok(near(a.limbs[k].pivot.rotation.x, b.limbs[k].pivot.rotation.x));
      assert.ok(near(a.limbs[k].pivot.position.y, b.limbs[k].pivot.position.y));
    }
  }
});

test('妙脆角耳朵：滚动时收在球面以内，停下后弹出来', () => {
  const cat = makeCat('bugle');
  assert.equal(cat.ears.length, 2);
  // 耳朵网格上离耳朵根部最远的点（按网格自身的缩放算）
  const reachOf = (g) => {
    const m = g.children[0];
    const pos = m.geometry.getAttribute('position');
    let max = 0;
    for (let i = 0; i < pos.count; i++) {
      max = Math.max(max, Math.hypot(pos.getX(i) * m.scale.x, pos.getY(i) * m.scale.y, pos.getZ(i) * m.scale.z));
    }
    return max * g.scale.x;
  };
  run(cat, 0.3, { vx: 15, vz: 0 });
  for (const g of cat.ears) {
    assert.ok(g.scale.x < 0.4, `缩放 ${g.scale.x}`);
    assert.ok(g.position.length() + reachOf(g) < 1, `伸出球面：${g.position.length() + reachOf(g)}`);
  }
  run(cat, 0.6, { vx: 0, vz: 0 });
  assert.ok(near(cat.ears[0].scale.x, 1, 0.01));
});

test('copyState：切换角色时把走 / 滚的状态原样接过来', () => {
  const a = makeCat();
  const b = makeCat('bugle');
  run(a, 0.2, { vx: 15, vz: 3 });
  b.copyState(a);
  assert.equal(b.rolling, true);
  assert.ok(near(b.tuck, a.tuck) && near(b.facing, a.facing));
  assert.ok(sameQuat(b.root.quaternion, a.root.quaternion));
  // 接过来之后，两只猫继续按同样的输入走，姿态仍然一样
  run(a, DT, { vx: 15, vz: 3 });
  run(b, DT, { vx: 15, vz: 3 });
  assert.ok(sameQuat(a.root.quaternion, b.root.quaternion));
});

// —— 装扮：挂在头顶，跟着身体一起软；滚动时收起来 ——

const wearDir = (cat, x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(cat.wear.quaternion);
const wearOffset = (cat) => cat.wear.position.clone().sub(cat.root.position);

/** 装扮里的一点（以头顶为原点、帽高方向为 +Y）现在到了哪（相对球心）。 */
function wearPoint(cat, x, y, z) {
  return new THREE.Vector3(x, y, z)
    .applyMatrix4(cat.wearSoft.matrix)
    .multiplyScalar(cat.wear.scale.x)
    .applyQuaternion(cat.wear.quaternion)
    .add(cat.wear.position)
    .sub(cat.root.position);
}

test('站着时挂点在头顶正中，朝上', () => {
  const cat = makeCat();
  cat.root.position.set(3, 1, -2);
  cat.update(DT, { vx: 0, vz: 0, grounded: true, time: 0 });
  const off = wearOffset(cat);
  assert.ok(near(off.x, 0) && near(off.z, 0) && near(off.y, 1 + cat.model.position.y), `偏移 ${off.x}, ${off.y}, ${off.z}`);
  assert.ok(near(wearDir(cat, 0, 1, 0).y, 1));
  assert.ok(near(cat.wear.position.x, 3) && near(cat.wear.position.z, -2), '跟着球走');
});

test('走路时挂点跟着朝向和身体前倾', () => {
  const cat = makeCat();
  run(cat, 0.5, { vx: 6, vz: -8 }); // 速度 10：走
  const up = wearDir(cat, 0, 1, 0);
  const fwd = wearDir(cat, 0, 0, 1);
  assert.ok(up.y > 0.99 && up.y < 1, `略微前倾：${up.y}`);
  assert.ok(fwd.x * 0.6 + fwd.z * -0.8 > 0.99, `朝向移动方向：${fwd.x}, ${fwd.z}`);
  const off = wearOffset(cat);
  assert.ok(off.length() > 1.09 && off.length() < 1.11, `离球心约 1.1：${off.length()}`);
  assert.ok(off.x * 0.6 + off.z * -0.8 > 0.05, '头顶往前倾了一点');
});

test('滚动时帽子收进身体里不显示，转回直立后弹出来', () => {
  const cat = makeCat();
  cat.setOutfit(new THREE.Group());
  run(cat, 0.5, { vx: 0, vz: 0 }); // 换装的弹跳结束
  assert.equal(cat.wearSoft.visible, true);
  assert.ok(near(cat.wear.scale.x, 1, 1e-3));
  // 刚超过阈值的头几帧：很快收干净
  for (let i = 0; i < 6; i++) run(cat, DT, { vx: 0, vz: ROLL_START + 1 });
  assert.equal(cat.rolling, true);
  assert.equal(cat.wearSoft.visible, false, '开始滚 0.1 秒内就收起来');
  run(cat, 0.3, { vx: 15, vz: 0 });
  assert.equal(cat.wearSoft.visible, false);
  assert.ok(cat.wear.scale.x < 1e-3, `缩到没有：${cat.wear.scale.x}`);
  // 降回阈值以下：转回直立，帽子弹出来
  run(cat, 0.6, { vx: 0, vz: 0 });
  assert.equal(cat.rolling, false);
  assert.equal(cat.wearSoft.visible, true);
  assert.ok(near(cat.wear.scale.x, 1, 0.01), `回到正常大小：${cat.wear.scale.x}`);
});

test('落地压扁时帽子跟着身体一起压扁，帽口跟着鼓出去', () => {
  const cat = makeCat();
  cat.update(DT, { vx: 0, vz: 0, grounded: true, time: 0 });
  const top = 1 + cat.model.position.y;
  assert.ok(near(wearPoint(cat, 0, 0.5, 0).y, top + 0.5), '没压扁时帽高不变');
  cat.squash(0, 1, 0, 0.3);
  cat.update(0, { vx: 0, vz: 0, grounded: true, time: 0 });
  assert.ok(near(wearPoint(cat, 0, 0.5, 0).y, -1 + 0.7 * (top + 1 + 0.5), 1e-6), `帽高也压到 0.7 倍：${wearPoint(cat, 0, 0.5, 0).y}`);
  assert.ok(near(wearPoint(cat, 0.3, 0, 0).x, 0.3 / Math.sqrt(0.7), 1e-6), '帽口水平方向跟着鼓出');
});

test('帽尖滞后摆动：加速时往后偏，匀速后回正，停下时往前甩', () => {
  const cat = makeCat();
  run(cat, 0.3, { vx: 0, vz: 0 });
  // 朝 +Z 按游戏里的加速度起步：帽尖应当往 -Z 偏
  let minZ = 0;
  for (let i = 0; i < 60; i++) {
    cat.update(DT, { vx: 0, vz: Math.min(8, TUNING.accel * (i + 1) * DT), grounded: true, time: i * DT });
    minZ = Math.min(minZ, cat.swayZ);
  }
  assert.ok(minZ < -0.1, `起步时帽尖往后偏：${minZ}`);
  const fwd = wearDir(cat, 0, 0, 1);
  const base = wearPoint(cat, 0, 0, 0);
  const along = wearPoint(cat, 0, 1, 0).sub(base).dot(fwd);
  assert.ok(near(along, cat.swayZ, 1e-6), `帽高 1 处沿着帽子自己的前后方向偏了这么多：${along}`);
  assert.ok(near(wearPoint(cat, 0.3, 0, 0).sub(base).dot(fwd), 0, 1e-6), '帽口不动');
  run(cat, 1.5, { vx: 0, vz: 8 });
  assert.ok(near(cat.swayZ, 0, 0.01), `匀速后回正：${cat.swayZ}`);
  // 突然停下（游戏里的减速度）：帽尖往前甩
  let maxZ = 0;
  for (let i = 0; i < 30; i++) {
    cat.update(DT, { vx: 0, vz: Math.max(0, 8 - TUNING.friction * (i + 1) * DT), grounded: true, time: i * DT });
    maxZ = Math.max(maxZ, cat.swayZ);
  }
  assert.ok(maxZ > 0.05, `停下时往前甩：${maxZ}`);
  run(cat, 1.5, { vx: 0, vz: 0 });
  assert.ok(near(cat.swayZ, 0, 0.01), '最后停稳');
});

test('落地压扁时挂点跟着头顶降下去', () => {
  const cat = makeCat();
  cat.squash(0, 1, 0, 0.3);
  cat.update(0, { vx: 0, vz: 0, grounded: true, time: 0 });
  const top = 1 + cat.model.position.y;
  assert.ok(near(wearOffset(cat).y, -1 + 0.7 * (top + 1), 1e-6), `头顶 ${wearOffset(cat).y}`);
});

test('setOutfit：穿上、脱下，换装时弹一下再回到正常大小', () => {
  const cat = makeCat();
  const hat = new THREE.Group();
  cat.setOutfit(hat);
  assert.equal(cat.outfit, hat);
  assert.equal(hat.parent, cat.wearSoft);
  assert.ok(near(cat.wear.scale.x, 0.6), '刚换上时缩着');
  let maxScale = 0;
  for (let i = 0; i < 60; i++) {
    cat.update(DT, { vx: 0, vz: 0, grounded: true, time: i * DT });
    maxScale = Math.max(maxScale, cat.wear.scale.x);
  }
  assert.ok(maxScale > 1.02 && maxScale < 1.25, `过冲 ${maxScale}`);
  assert.ok(near(cat.wear.scale.x, 1, 1e-3), `最后回到 1：${cat.wear.scale.x}`);
  cat.setOutfit(null);
  assert.equal(cat.outfit, null);
  assert.equal(hat.parent, null);
});
