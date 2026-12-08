// 圣诞道具：圣诞树、礼物盒（单个 / 堆叠 / 圆形）。
// 每个道具合并成 1–2 个网格：顶点色的"黏土"部分、贴包装纸的盒身、不受光照的灯泡。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, treeTiers } from '../level.js';
import {
  Kit,
  at,
  onRound,
  tint,
  sphere,
  box,
  rbox,
  cyl,
  torus,
  lathe,
  bowParts,
  starGeometry,
  candyCane,
  snowflakeParts,
  hollyParts,
  scaleBoxUV,
} from './geo.js';
import { WRAPS } from './textures.js';

export const COLORS = {
  greenDark: 0x1f6a36,
  greenLight: 0x6cc070,
  red: 0xd9262b,
  gold: 0xf2bf45,
  cream: 0xfff1dc,
  white: 0xffffff,
  pink: 0xf58aa5,
  brown: 0x8a5a3c,
  wood: 0x7a4a2b,
  woodDark: 0x5e361d,
  bulb: 0xffe08a,
};

const TILE = 1.7; // 包装纸花纹的密度：一张贴图铺 1.7 个单位
const ORNAMENTS = [COLORS.red, COLORS.gold, COLORS.white, COLORS.pink];

export function createPropMaterials(textures) {
  // 用 Lambert（纯漫反射）：房间铺满整个画面，材质越便宜帧率越高，观感上差别很小
  return {
    clay: new THREE.MeshLambertMaterial({ vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    wraps: textures.wraps.map((map) => new THREE.MeshLambertMaterial({ map })),
  };
}

function solid(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// —— 树叶层 ——
// 剖面：t 从 0（底）到 1（顶）。底下先鼓出来，再慢慢往里收；最上面一层收成一个尖顶。
function tierProfile(t, top) {
  if (t < 0.16) return 0.46 + 0.54 * Math.sin((t / 0.16) * Math.PI * 0.5);
  if (t < 0.7) return 1 - (0.14 * (t - 0.16)) / 0.54;
  const u = (t - 0.7) / 0.3;
  const end = top ? 0.05 : 0.5;
  return 0.86 - (0.86 - end) * u * u * (3 - 2 * u);
}

// 波浪（像云朵一样的花瓣）在鼓起来的地方最明显，越往上越平
function tierLobe(t) {
  const k = t < 0.16 ? t / 0.16 : Math.max(0, 1 - (t - 0.16) / 0.5);
  return 0.03 + 0.12 * k;
}

// 花瓣尖往下垂的距离（只在最底下几圈）
function tierDroop(t, wave, h) {
  if (t >= 0.3) return 0;
  return (1 - t / 0.3) * (0.5 + 0.5 * wave) * h * 0.1;
}

function tierSurface(tier, t, a, lobes, phase, top) {
  return tier.r * tierProfile(t, top) * (1 + tierLobe(t) * Math.cos(lobes * a + phase));
}

/** 一层叶子：带波浪裙边的旋转体。裙边亮、越往里越深，顶层是一个尖顶。 */
function tierGeometry({ r, h, lobes, phase, top }) {
  const segs = lobes * 6;
  const rings = 12;
  const pos = [];
  const col = [];
  const idx = [];
  const dark = new THREE.Color(COLORS.greenDark);
  const light = new THREE.Color(COLORS.greenLight);
  const c = new THREE.Color();
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    // 裙边鼓出来的地方最亮，往上渐渐变深：上面一层正好挡住光
    const shade = Math.min(1, t / 0.18) * (1 - 0.7 * Math.max(0, (t - 0.18) / 0.82));
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const wave = Math.cos(lobes * a + phase);
      const rr = r * tierProfile(t, top) * (1 + tierLobe(t) * wave);
      pos.push(Math.cos(a) * rr, t * h - tierDroop(t, wave, h), Math.sin(a) * rr);
      c.lerpColors(dark, light, shade * (0.8 + 0.2 * (0.5 + 0.5 * wave)));
      col.push(c.r, c.g, c.b);
    }
  }
  const bottom = pos.length / 3;
  pos.push(0, 0, 0);
  col.push(dark.r, dark.g, dark.b);
  const apex = bottom + 1;
  pos.push(0, h, 0);
  c.lerpColors(dark, light, 0.3);
  col.push(c.r, c.g, c.b);
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * segs + i;
      const b = j * segs + ((i + 1) % segs);
      const c2 = a + segs;
      const d = b + segs;
      idx.push(a, c2, b, b, c2, d);
    }
  }
  for (let i = 0; i < segs; i++) {
    const n = (i + 1) % segs;
    idx.push(bottom, i, n);
    idx.push(apex, rings * segs + n, rings * segs + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 沿着树叶层表面的一圈带子（丝带 / 灯串的电线）：中间鼓起来，贴着波浪形的表面。 */
function tierBand({ r, h, lobes, phase, t, half, bulge, color, top }) {
  const segs = lobes * 6;
  const pos = [];
  const idx = [];
  for (let j = 0; j < 3; j++) {
    const tt = t + (j - 1) * (half / h);
    const off = j === 1 ? bulge : 0.012 * r;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const wave = Math.cos(lobes * a + phase);
      const rr = r * tierProfile(tt, top) * (1 + tierLobe(tt) * wave) + off;
      pos.push(Math.cos(a) * rr, tt * h - tierDroop(tt, wave, h), Math.sin(a) * rr);
    }
  }
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * segs + i;
      const b = j * segs + ((i + 1) % segs);
      const c = a + segs;
      const d = b + segs;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tint(g, color);
}

const ROLES = {
  // 丝带款：红丝带 + 金边 + 彩球 + 雪团 + 雪花
  ribbon: ['orn', 'snow', 'orn', 'flake', 'snow', 'orn', 'flake', 'snow'],
  // 灯串款：金色灯串 + 蝴蝶结 + 彩球
  lights: ['orn', 'bulb', 'snow', 'bulb', 'flake', 'bulb', 'bow', 'snow'],
};

/**
 * 圣诞树：花盆 + 树干 + 若干层叶子 + 装饰 + 树顶的星星。
 * 尺寸完全由 level.js 的 treeTiers 决定，和碰撞体一致。
 */
export function buildTree(p, mats) {
  const rnd = mulberry32(p.seed);
  const shape = treeTiers(p);
  const { R } = p;
  const clay = new Kit();
  const glow = new Kit();
  const group = new THREE.Group();

  // —— 花盆 ——
  const pr = shape.potR;
  const ph = shape.potH;
  clay.add(
    lathe(
      [
        [0, 0],
        [pr * 0.78, 0],
        [pr, ph * 0.9],
        [pr * 1.03, ph],
        [0, ph],
      ],
      24,
    ),
    COLORS.red,
  );
  clay.add(torus(pr, pr * 0.17, 8, 24), COLORS.white, { y: ph, rx: Math.PI / 2 }); // 盆口的一圈雪
  clay.add(torus(pr * 0.915, pr * 0.05, 6, 24), COLORS.gold, { y: ph * 0.5, rx: Math.PI / 2 });
  if (rnd() < 0.7) {
    const color = rnd() < 0.5 ? COLORS.gold : COLORS.red;
    for (const g of bowParts({ size: pr * 0.85, color, tails: false })) clay.push(at(g, { y: ph * 0.48, z: pr * 0.98 }));
  }
  const trunkH = shape.base - ph + R * 0.08;
  clay.add(cyl(pr * 0.26, pr * 0.3, trunkH, 10), COLORS.brown, { y: ph + trunkH / 2 - 0.04 });

  // —— 叶子与装饰 ——
  const style = rnd() < 0.5 ? 'ribbon' : 'lights';
  const roles = ROLES[style];
  const lobes = 7 + Math.floor(rnd() * 3);
  shape.tiers.forEach((tier, i) => {
    const phase = rnd() * Math.PI * 2;
    const tip = i === shape.tiers.length - 1; // 最上面一层收成尖顶
    const place = { y: tier.y };
    clay.push(at(tierGeometry({ r: tier.r, h: tier.h, lobes, phase, top: tip }), place));
    const shift = Math.floor(rnd() * roles.length);
    for (let k = 0; k < lobes; k++) {
      const role = roles[(k + shift) % roles.length];
      const a = (k * 2 * Math.PI - phase) / lobes; // 花瓣尖的位置
      if (role === 'orn') {
        const rr = tierSurface(tier, 0.3, a, lobes, phase, tip) - tier.r * 0.02;
        const or = tier.r * (0.125 + rnd() * 0.03);
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const y = tier.y + tier.h * 0.3;
        clay.add(sphere(or, 12, 8), ORNAMENTS[Math.floor(rnd() * ORNAMENTS.length)], { x, y, z });
        clay.add(cyl(or * 0.32, or * 0.32, or * 0.4, 6), COLORS.gold, { x, y: y + or * 0.95, z });
      } else if (role === 'snow') {
        const rr = tierSurface(tier, 0.26, a, lobes, phase, tip) - tier.r * 0.08;
        clay.add(sphere(tier.r * 0.21, 10, 6), COLORS.white, {
          x: Math.cos(a) * rr,
          y: tier.y + tier.h * 0.29,
          z: Math.sin(a) * rr,
          sy: 0.55,
        });
      } else if (role === 'flake') {
        const rr = tierSurface(tier, 0.62, a, lobes, phase, tip) + tier.r * 0.02;
        for (const g of snowflakeParts({ size: tier.r * 0.3 })) {
          clay.push(at(g, onRound(a, rr, tier.y + tier.h * 0.62, 0.4)));
        }
      } else if (role === 'bow') {
        const rr = tierSurface(tier, 0.32, a, lobes, phase, tip) + tier.r * 0.04;
        for (const g of bowParts({ size: tier.r * 0.52, color: COLORS.red, tails: 'hang' })) {
          clay.push(at(g, onRound(a, rr, tier.y + tier.h * 0.34, 0.2)));
        }
      } else if (role === 'bulb') {
        const rr = tierSurface(tier, 0.5, a, lobes, phase, tip) + tier.r * 0.07;
        glow.add(sphere(tier.r * 0.07, 8, 6), COLORS.bulb, {
          x: Math.cos(a) * rr,
          y: tier.y + tier.h * 0.5,
          z: Math.sin(a) * rr,
        });
      }
    }
    if (style === 'ribbon') {
      // 红色丝带，上下各一道金边
      clay.push(at(tierBand({ r: tier.r, h: tier.h, lobes, phase, t: 0.5, half: tier.h * 0.085, bulge: tier.r * 0.05, color: COLORS.red, top: tip }), place));
      for (const dt of [-0.1, 0.1]) {
        clay.push(
          at(tierBand({ r: tier.r, h: tier.h, lobes, phase, t: 0.5 + dt, half: tier.h * 0.014, bulge: tier.r * 0.064, color: COLORS.gold, top: tip }), place),
        );
      }
    } else {
      // 灯串的金色电线（灯泡在上面的 role 里）
      clay.push(at(tierBand({ r: tier.r, h: tier.h, lobes, phase, t: 0.5, half: tier.h * 0.012, bulge: tier.r * 0.03, color: COLORS.gold, top: tip }), place));
    }
    // 拐杖糖：只挂在够大的树上，放在两片花瓣之间
    if (tier.r > 1.4 && i < 2) {
      const k = Math.floor(rnd() * lobes);
      const a = ((k + 0.5) * 2 * Math.PI - phase) / lobes;
      const rr = tierSurface(tier, 0.22, a, lobes, phase, tip) + tier.r * 0.03;
      const size = tier.r * 0.7;
      const cane = candyCane({ h: size, r: size * 0.085, bend: size * 0.2 });
      const tf = onRound(a, rr, tier.y + tier.h * 0.22, 0.12);
      if (rnd() < 0.5) tf.ry += Math.PI;
      clay.push(at(cane, tf));
    }
  });

  // —— 树顶 ——
  const top = shape.tiers[shape.tiers.length - 1];
  const starR = R * 0.34;
  clay.add(starGeometry(starR, starR * 0.5, starR * 0.34, starR * 0.14), COLORS.gold, {
    y: p.H + starR * 0.5,
    ry: rnd() * Math.PI,
  });
  if (style === 'ribbon') {
    // 星星下面的大蝴蝶结
    for (const g of bowParts({ size: top.r * 1.15, color: COLORS.red, trim: COLORS.gold, tails: 'hang' })) {
      clay.push(at(g, { y: p.H - top.h * 0.42, z: top.r * 0.84, rx: -0.25 }));
    }
  }

  group.add(solid(clay.build(), mats.clay));
  if (!glow.empty) group.add(new THREE.Mesh(glow.build(), mats.glow));
  return group;
}

function scaleLatheUV(geo, uLen, vLen) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * uLen) / TILE, (uv.getY(i) * vLen) / TILE);
  return geo;
}

/** 方形礼物盒：盒身 + 盒盖（贴包装纸），十字丝带，顶上蝴蝶结。 */
export function buildGift(p, mats, { bow = true, wrapIndex = null } = {}) {
  const rnd = mulberry32(p.seed);
  const { w, h, d } = p;
  const wi = wrapIndex ?? Math.floor(rnd() * WRAPS.length);
  const wrap = WRAPS[wi];
  const group = new THREE.Group();
  const lidH = Math.min(h * 0.3, 0.55);
  const bodyH = h - lidH;
  const body = scaleBoxUV(rbox(w, bodyH, d, 0.07, 2), w, bodyH, d, TILE);
  at(body, { y: bodyH / 2 });
  const lid = scaleBoxUV(rbox(w + 0.1, lidH, d + 0.1, 0.07, 2), w + 0.1, lidH, d + 0.1, TILE);
  at(lid, { y: bodyH + lidH / 2 });
  group.add(solid(mergeGeometries([body, lid], false), mats.wraps[wi]));
  body.dispose();
  lid.dispose();

  const clay = new Kit();
  const bw = Math.min(w, d) * 0.2; // 丝带宽度
  const t = 0.035; // 丝带厚度
  clay.add(box(w + 0.1 + t * 2, h + t, bw), wrap.ribbon, { y: (h + t) / 2 });
  clay.add(box(bw, h + t, d + 0.1 + t * 2), wrap.ribbon, { y: (h + t) / 2 });
  if (bow) {
    const bs = Math.min(1.7, Math.min(w, d) * 0.4);
    const turn = (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.3;
    for (const g of bowParts({ size: bs, color: wrap.bow, trim: wrap.trim, tails: 'flat' })) {
      clay.push(at(g, { y: h + t + bs * 0.2, ry: turn }));
    }
  }
  group.add(solid(clay.build(), mats.clay));
  return group;
}

/** 礼物堆：下面一个大盒子，上面叠一个小的。 */
export function buildStack(p, mats) {
  const rnd = mulberry32(p.seed);
  const group = new THREE.Group();
  const w1 = Math.floor(rnd() * WRAPS.length);
  let w2 = Math.floor(rnd() * WRAPS.length);
  if (w2 === w1) w2 = (w2 + 1) % WRAPS.length;
  const bottom = buildGift({ ...p, h: p.h1, seed: p.seed + 1 }, mats, { bow: false, wrapIndex: w1 });
  const top = buildGift({ w: p.w2, h: p.h2, d: p.d2, seed: p.seed + 2 }, mats, { bow: true, wrapIndex: w2 });
  top.position.y = p.h1;
  top.rotation.y = p.yaw2;
  group.add(bottom, top);
  return group;
}

/** 圆形礼盒：圆柱盒身 + 盒盖，一圈丝带，顶上大蝴蝶结和冬青。 */
export function buildRound(p, mats) {
  const rnd = mulberry32(p.seed);
  const wi = Math.floor(rnd() * WRAPS.length);
  const wrap = WRAPS[wi];
  const { r, h } = p;
  const group = new THREE.Group();
  const bodyH = h * 0.72;
  const body = lathe(
    [
      [0, 0],
      [r * 0.94, 0],
      [r, 0.07],
      [r, bodyH - 0.05],
      [r * 0.97, bodyH],
      [0, bodyH],
    ],
    32,
  );
  const lid = lathe(
    [
      [0, bodyH],
      [r * 1.05, bodyH],
      [r * 1.07, bodyH + 0.05],
      [r * 1.07, h - 0.07],
      [r, h],
      [0, h],
    ],
    32,
  );
  scaleLatheUV(body, 2 * Math.PI * r, h);
  scaleLatheUV(lid, 2 * Math.PI * r, h);
  group.add(solid(mergeGeometries([body, lid], false), mats.wraps[wi]));
  body.dispose();
  lid.dispose();

  const clay = new Kit();
  const bw = r * 0.34;
  const t = 0.035;
  clay.add(box(bw, h + t, r * 2.14 + t * 2), wrap.ribbon, { y: (h + t) / 2 }); // 竖着绕一圈
  clay.add(cyl(r * 1.085, r * 1.085, bw * 0.7, 32, true), wrap.ribbon, { y: bodyH + bw * 0.35 }); // 盒盖边上的一圈
  clay.add(box(r * 2.14 + t * 2, t, bw), wrap.ribbon, { y: h + t / 2 }); // 盖顶横着的一条
  const bs = Math.min(1.6, r * 0.9);
  const turn = rnd() * Math.PI;
  for (const g of bowParts({ size: bs, color: wrap.bow, trim: wrap.trim, tails: 'flat' })) {
    clay.push(at(g, { y: h + t + bs * 0.2, ry: turn }));
  }
  for (const g of hollyParts({ size: r * 0.34 })) {
    clay.push(at(g, { y: h + t + bs * 0.44, z: bs * 0.2, rx: -Math.PI / 2 + 0.55, ry: turn, order: 'YXZ' }));
  }
  group.add(solid(clay.build(), mats.clay));
  return group;
}

/** 把关卡里的道具摆到场景里。 */
export function buildProps(props, mats) {
  const group = new THREE.Group();
  for (const p of props) {
    let obj;
    let yaw = p.yaw || 0;
    if (p.kind === 'tree') {
      obj = buildTree(p, mats);
      yaw = mulberry32(p.seed ^ 0x9e3779b9)() * Math.PI * 2;
    } else if (p.kind === 'gift') {
      obj = buildGift(p, mats);
    } else if (p.kind === 'stack') {
      obj = buildStack(p, mats);
    } else {
      obj = buildRound(p, mats);
      yaw = mulberry32(p.seed ^ 0x51ed270b)() * Math.PI * 2;
    }
    obj.position.set(p.x, 0, p.z);
    obj.rotation.y = yaw;
    group.add(obj);
  }
  return group;
}
