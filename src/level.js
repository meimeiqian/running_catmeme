// 场地数据：纯逻辑，不依赖渲染层，可以直接在 Node 里做单元测试。
//
//   BOXES          原始场景里的不规则长方体障碍（白色场景用）
//   ROOM           圣诞房间的固定布局：墙、壁炉、墙角大树、扶手椅
//   roomColliders  房间固定装饰的碰撞体
//   createLevel    按种子把障碍随机换成圣诞树 / 礼物盒，返回道具和它们的碰撞体

/** 可复现的伪随机数：同一个种子永远给出同一串数。 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// —— 原始场景：尺寸、位置、朝向各不相同的不规则长方体 ——
// x/z 为中心，w/d 为水平尺寸，h 为高度，yaw 为绕竖直轴的旋转（度）。
// 高度都在最大跳跃高度（约 3.1）以内，可以跳过去，也可以落在顶面上。
export const BOXES = [
  { x: 0, z: -8, w: 7.5, h: 1.2, d: 1.1, yaw: 10 }, // 正前方的矮墙
  { x: -6.5, z: -2.5, w: 1.8, h: 2.4, d: 1.8, yaw: 30 }, // 高柱子
  { x: 7, z: -2, w: 3.4, h: 0.7, d: 3.4, yaw: -20 }, // 矮平台
  { x: 10, z: -12, w: 5.5, h: 1.8, d: 1.4, yaw: -35 },
  { x: -11, z: -12, w: 2.2, h: 1.0, d: 6.5, yaw: 25 }, // 长条凳
  { x: -3, z: -18, w: 9.5, h: 2.2, d: 1.6, yaw: -8 }, // 高长墙
  { x: 4, z: -20.5, w: 3.2, h: 0.9, d: 3.2, yaw: 45 },
  { x: 14, z: 5, w: 1.3, h: 1.6, d: 4.8, yaw: 70 }, // 薄板
  { x: -13, z: 6, w: 4.8, h: 1.4, d: 1.3, yaw: -60 },
  { x: 0, z: 10, w: 6.5, h: 0.8, d: 2.2, yaw: 5 },
  { x: -7, z: 15, w: 2.2, h: 2.0, d: 2.2, yaw: 15 },
  { x: 11, z: 15, w: 7.5, h: 1.1, d: 1.2, yaw: -25 },
  { x: 20, z: -7, w: 2.6, h: 2.4, d: 2.6, yaw: 40 },
  { x: -21, z: -3, w: 1.5, h: 1.5, d: 7.5, yaw: 10 },
  { x: -17, z: -21, w: 6, h: 1.3, d: 1.5, yaw: -40 },
  { x: 17, z: -22, w: 2.4, h: 1.7, d: 5, yaw: 15 },
  { x: 22, z: 12, w: 5, h: 0.9, d: 5, yaw: 30 },
  { x: -22, z: 14, w: 3, h: 1.2, d: 3, yaw: -30 },
  { x: 0, z: -28, w: 12, h: 1.5, d: 1.3, yaw: 4 },
  { x: 0, z: 24, w: 1.6, h: 2.3, d: 1.6, yaw: 45 },
].map((b) => ({ ...b, yaw: (b.yaw * Math.PI) / 180 }));

// —— 圣诞房间的固定布局（与 TUNING.roomHalf 一致） ——
export const ROOM = {
  half: 34, // 墙到房间中心的距离
  height: 14, // 墙高，也是吊顶高度
  // 壁炉贴在北墙（z = -half），向房间里凸出 depth
  fireplace: { x: 0, w: 12, depth: 1.8, openW: 6.4, openH: 4.3, mantelY: 5.4 },
  // 墙角的大圣诞树
  cornerTrees: [
    { x: -28.6, z: -28.6, R: 3.9, H: 11.4, tiers: 4, seed: 101 },
    { x: 28.6, z: -28.6, R: 3.5, H: 10.2, tiers: 4, seed: 102 },
    { x: 28.6, z: 28.6, R: 3.5, H: 10.2, tiers: 4, seed: 103 },
  ],
  // 西南角的扶手椅，朝向房间中心
  armchair: { x: -30.4, z: 30.2, yaw: (135 * Math.PI) / 180, w: 4.8, d: 4.6, h: 3.5 },
};

// 每层叶子露出多少之后，上面一层开始（也是这一层碰撞体的顶面高度）
const SHELF = 0.62;

/**
 * 圣诞树的分层：花盆 + 若干层叶子。
 * 渲染（props.js）和碰撞（treeColliders）都从这里取尺寸，保证看到的和撞到的一致。
 * @param {{R:number, H:number, tiers:number}} p  R 底层叶子半径，H 树冠顶的高度，tiers 层数
 */
export function treeTiers({ R, H, tiers }) {
  const n = Math.max(1, tiers);
  const potR = R * 0.42;
  const potH = R * 0.62;
  const base = potH + R * 0.12; // 第一层叶子的底面
  const foliage = H - base;
  const topRatio = n === 2 ? 0.74 : n === 3 ? 0.6 : 0.5; // 顶层半径 ÷ 底层半径
  const w = [];
  for (let i = 0; i < n; i++) w.push(1 - 0.14 * i); // 各层高度权重：越往上越矮
  let sum = w[n - 1];
  for (let i = 0; i < n - 1; i++) sum += w[i] * SHELF;
  const unit = foliage / sum;
  const out = [];
  let y = base;
  for (let i = 0; i < n; i++) {
    const h = unit * w[i];
    const r = R * (1 - (1 - topRatio) * (n === 1 ? 0 : i / (n - 1)));
    out.push({ y, h, r });
    y += h * SHELF;
  }
  return { potR, potH, base, tiers: out };
}

function treeColliders(p) {
  const s = treeTiers(p);
  const out = [{ type: 'cyl', x: p.x, z: p.z, r: s.potR * 0.96, y0: 0, y1: s.base }];
  s.tiers.forEach((t, i) => {
    const last = i === s.tiers.length - 1;
    out.push({
      type: 'cyl',
      x: p.x,
      z: p.z,
      r: t.r * 0.9,
      y0: t.y,
      y1: last ? t.y + t.h * 0.78 : t.y + t.h * SHELF,
    });
  });
  return out;
}

/** 一个道具对应的碰撞体（长方体或竖直圆柱）。 */
export function collidersFor(p) {
  switch (p.kind) {
    case 'tree':
      return treeColliders(p);
    case 'gift':
      return [{ type: 'box', x: p.x, z: p.z, w: p.w, h: p.h, d: p.d, yaw: p.yaw }];
    case 'stack':
      return [
        { type: 'box', x: p.x, z: p.z, w: p.w, h: p.h1, d: p.d, yaw: p.yaw },
        { type: 'box', x: p.x, z: p.z, w: p.w2, h: p.h2, d: p.d2, yaw: p.yaw + p.yaw2, y0: p.h1 },
      ];
    case 'round':
      return [{ type: 'cyl', x: p.x, z: p.z, r: p.r, y0: 0, y1: p.h }];
    default:
      return [];
  }
}

/** 房间固定装饰的碰撞体：壁炉、墙角大树（含树下的一圈礼物）、扶手椅。 */
export function roomColliders() {
  const out = [];
  const f = ROOM.fireplace;
  out.push({ type: 'box', x: f.x, z: -ROOM.half + f.depth / 2, w: f.w, h: ROOM.height, d: f.depth, yaw: 0 });
  for (const t of ROOM.cornerTrees) {
    out.push(...treeColliders(t));
    out.push({ type: 'cyl', x: t.x, z: t.z, r: t.R * 1.12, y0: 0, y1: 1.5 });
  }
  const a = ROOM.armchair;
  out.push({ type: 'box', x: a.x, z: a.z, w: a.w, h: a.h, d: a.d, yaw: a.yaw });
  return out;
}

// —— 随机障碍 ——
// 位置沿用原始场景的布局：细长的障碍变成一排小圣诞树 / 礼物盒，方形的变成一棵大树或一堆礼物。
const SLOTS = BOXES.map(({ x, z, w, d, yaw }) => ({ x, z, w, d, yaw }));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function makeProp({ x, z, size, yaw, small }, rnd) {
  const seed = Math.floor(rnd() * 0x7fffffff);
  const pick = rnd();
  if (small) {
    // 排成一行的：小圣诞树、小礼物盒、圆形礼盒
    if (pick < 0.45) {
      const R = 1.0 + rnd() * 0.25;
      return { kind: 'tree', x, z, R, H: R * (2.5 + rnd() * 0.4), tiers: R > 1.15 ? 3 : 2, seed };
    }
    if (pick < 0.8) {
      return {
        kind: 'gift',
        x,
        z,
        yaw: rnd() * Math.PI,
        w: 1.5 + rnd() * 0.5,
        d: 1.4 + rnd() * 0.5,
        h: 0.9 + rnd() * 0.8,
        seed,
      };
    }
    return { kind: 'round', x, z, r: 0.95 + rnd() * 0.2, h: 1.1 + rnd() * 0.5, seed };
  }
  // 独立的大件
  if (pick < 0.5) {
    const R = clamp(size * 0.62, 1.2, 2.7) * (0.92 + rnd() * 0.16);
    return { kind: 'tree', x, z, R, H: R * (2.7 + rnd() * 0.5), tiers: R > 1.9 ? 4 : 3, seed };
  }
  const turn = yaw + (rnd() - 0.5) * 0.6;
  if (pick < 0.72) {
    const flat = size >= 3; // 大块空地：放一个又大又扁的礼物，跳上去当平台
    return {
      kind: 'gift',
      x,
      z,
      yaw: turn,
      w: size * (0.86 + rnd() * 0.1),
      d: size * (0.86 + rnd() * 0.1),
      h: flat ? 0.9 + rnd() * 0.4 : 1.0 + rnd() * 1.2,
      seed,
    };
  }
  if (pick < 0.88) {
    const k = 0.58 + rnd() * 0.12;
    return {
      kind: 'stack',
      x,
      z,
      yaw: turn,
      w: size * (0.88 + rnd() * 0.08),
      d: size * (0.88 + rnd() * 0.08),
      h1: 1.0 + rnd() * 0.35,
      w2: size * k,
      d2: size * k,
      h2: 0.7 + rnd() * 0.3,
      yaw2: (rnd() - 0.5) * 0.9,
      seed,
    };
  }
  return { kind: 'round', x, z, r: size * 0.48 * (0.9 + rnd() * 0.1), h: 1.3 + rnd() * 0.8, seed };
}

/**
 * 生成一份随机的圣诞障碍布局。
 * @param {number} seed 随机种子：同一个种子得到同一份布局
 * @returns {{seed:number, props:Array, colliders:Array}}
 */
export function createLevel(seed = 1) {
  const rnd = mulberry32(seed);
  const props = [];
  for (const s of SLOTS) {
    const cos = Math.cos(s.yaw);
    const sin = Math.sin(s.yaw);
    const L = Math.max(s.w, s.d);
    const spots = [];
    if (L >= 4.5) {
      const n = Math.max(2, Math.round(L / 2.7));
      const step = L / n;
      const alongX = s.w >= s.d;
      for (let i = 0; i < n; i++) {
        const u = -L / 2 + step * (i + 0.5);
        const v = (rnd() - 0.5) * 0.3;
        const lx = alongX ? u : v;
        const lz = alongX ? v : u;
        spots.push({ x: s.x + lx * cos + lz * sin, z: s.z - lx * sin + lz * cos, small: true });
      }
    } else {
      spots.push({ x: s.x, z: s.z, small: false });
    }
    for (const spot of spots) {
      props.push(makeProp({ ...spot, size: Math.min(s.w, s.d), yaw: s.yaw }, rnd));
    }
  }
  return { seed, props, colliders: props.flatMap(collidersFor) };
}
