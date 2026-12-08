// 几何体小工具：把一堆带顶点色的小零件合并成一个网格（一次绘制），保持参考图那种圆润的"黏土"质感。
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** 统一成「有索引、带顶点色、只有 position / normal / color」的几何体，方便合并。 */
export function tint(geo, color) {
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'color') geo.deleteAttribute(name);
  }
  geo.clearGroups();
  const g = geo.index ? geo : mergeVertices(geo);
  _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _c.r;
    arr[i * 3 + 1] = _c.g;
    arr[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/**
 * 摆放一个几何体：先缩放、再旋转、最后平移。
 * order 是欧拉角的顺序：默认 'XYZ'（先绕 Z、再绕 Y、最后绕 X）；
 * 需要「先在物体自身平面里倾斜，再整体转向」时用 'YXZ'。
 */
export function at(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s, order = 'XYZ' } = {}) {
  _e.set(rx, ry, rz, order);
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

/** 贴在圆柱形表面上的摆放参数：a 是方位角，tilt 是向后仰的角度（表面越往上越向里收）。 */
export function onRound(a, radius, y, tilt = 0) {
  return { x: Math.cos(a) * radius, y, z: Math.sin(a) * radius, ry: Math.PI / 2 - a, rx: -tilt, order: 'YXZ' };
}

/** 零件收纳盒：add(几何体, 颜色, 摆放) 攒零件，build() 合并成一个几何体。 */
export class Kit {
  constructor() {
    this.parts = [];
  }

  add(geo, color, tf) {
    if (tf) at(geo, tf);
    this.parts.push(tint(geo, color));
    return this;
  }

  /** 加入一个已经上好色的几何体（用完即弃，build 时会释放）。 */
  push(geo) {
    this.parts.push(geo);
    return this;
  }

  get empty() {
    return this.parts.length === 0;
  }

  build() {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('零件合并失败：几何体的属性不一致');
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    return g;
  }
}

// —— 基础形状 ——
export const sphere = (r, ws = 14, hs = 10) => new THREE.SphereGeometry(r, ws, hs);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const rbox = (w, h, d, r = 0.1, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, r);
export const cyl = (rt, rb, h, seg = 20, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const cone = (r, h, seg = 20) => new THREE.ConeGeometry(r, h, seg);
export const torus = (R, r, rs = 10, ts = 28, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc);
export const lathe = (pts, seg = 24) =>
  new THREE.LatheGeometry(
    pts.map(([x, y]) => new THREE.Vector2(x, y)),
    seg,
  );

/**
 * 蝴蝶结：两个鼓起的环 + 中间的结 + 两条飘带。正面朝 +Z，原点在结的中心。
 * tails: 'hang' 垂下来（挂在墙上 / 树上），'flat' 平铺（放在礼物盒盖上），false 不要飘带。
 */
export function bowParts({ size = 1, color = 0xd9262b, trim = null, tails = 'hang' } = {}) {
  const s = size;
  const parts = [];
  for (const side of [-1, 1]) {
    const loop = new THREE.TorusGeometry(s * 0.4, s * 0.15, 8, 18);
    const tf = { x: side * s * 0.5, y: s * 0.06, rz: side * 0.3, ry: -side * 0.25, sx: 1.12, sy: 0.74, sz: 0.8 };
    parts.push(tint(at(loop, tf), color));
    if (trim !== null) {
      // 沿着环的外缘露出一圈金边
      const edge = new THREE.TorusGeometry(s * 0.53, s * 0.045, 5, 18);
      parts.push(tint(at(edge, { ...tf, sz: 0.5 }), trim));
    }
  }
  parts.push(tint(at(sphere(s * 0.2, 12, 8), { sy: 1.1, sz: 0.85 }), color));
  if (tails) {
    const w = s * 0.3;
    const L = s * (tails === 'flat' ? 0.7 : 0.62);
    const d = s * 0.07;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(w / 2, -L);
    shape.lineTo(0, -L + w * 0.45);
    shape.lineTo(-w / 2, -L);
    shape.closePath();
    for (const side of [-1, 1]) {
      const tail = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      tail.translate(0, 0, -d / 2);
      if (tails === 'flat') {
        // 放平在盒盖上，向两侧斜着伸出去
        at(tail, { x: side * s * 0.1, y: d * 0.2, rx: Math.PI / 2, ry: -side * 0.55, order: 'YXZ' });
      } else {
        at(tail, { x: side * s * 0.2, y: -s * 0.05, z: -s * 0.03, rz: side * 0.42 });
      }
      parts.push(tint(tail, color));
    }
  }
  return parts;
}

/** 五角星，立在 XY 平面里，中心在原点。 */
export function starGeometry(outer = 1, inner = 0.5, depth = 0.3, bevel = 0.1) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** 拐杖糖：沿钩形路径的管子，红白相间。原点在底部，向上长，钩朝 −X。 */
export function candyCane({ h = 1, r = 0.1, bend = 0.36, colorA = 0xe8343c, colorB = 0xffffff } = {}) {
  const straight = h - bend;
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, straight * 0.5, 0), new THREE.Vector3(0, straight, 0)];
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * Math.PI;
    pts.push(new THREE.Vector3(-bend + Math.cos(a) * bend, straight + Math.sin(a) * bend, 0));
  }
  pts.push(new THREE.Vector3(-2 * bend, straight - bend * 0.45, 0));
  const segs = 44;
  const radial = 8;
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), segs, r, radial, false);
  const a = new THREE.Color(colorA);
  const b = new THREE.Color(colorB);
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i <= segs; i++) {
    const c = Math.floor(i / 2.5) % 2 === 0 ? a : b;
    for (let j = 0; j <= radial; j++) {
      const k = (i * (radial + 1) + j) * 3;
      col[k] = c.r;
      col[k + 1] = c.g;
      col[k + 2] = c.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute('uv');
  return geo;
}

/** 雪花：六根带分叉的细枝，平躺在 XY 平面里，中心在原点。 */
export function snowflakeParts({ size = 1, color = 0xffffff } = {}) {
  const s = size;
  const parts = [];
  for (let k = 0; k < 6; k++) {
    const rz = (k * Math.PI) / 3;
    const arm = new THREE.BoxGeometry(s * 0.085, s * 0.5, s * 0.06);
    parts.push(tint(at(arm, { y: s * 0.25, rz }), color));
    for (const side of [-1, 1]) {
      const twig = new THREE.BoxGeometry(s * 0.07, s * 0.26, s * 0.06);
      twig.translate(0, s * 0.13, 0);
      at(twig, { y: s * 0.3, rz: -side * 0.95 });
      at(twig, { rz });
      parts.push(tint(twig, color));
    }
  }
  return parts;
}

/** 冬青：两片叶子 + 三颗红果，平躺在 XY 平面里。 */
export function hollyParts({ size = 1, leaf = 0x2f8f45, berry = 0xd9262b } = {}) {
  const s = size;
  const parts = [];
  for (const side of [-1, 1]) {
    const g = sphere(s * 0.5, 10, 6);
    parts.push(tint(at(g, { x: side * s * 0.42, y: s * 0.12, rz: side * 0.45, sx: 0.62, sy: 0.32, sz: 0.1 }), leaf));
  }
  for (const [x, y] of [[0, 0], [-0.2, -0.22], [0.2, -0.22]]) {
    parts.push(tint(at(sphere(s * 0.19, 8, 6), { x: x * s, y: y * s, z: s * 0.1 }), berry));
  }
  return parts;
}

/**
 * 给圆角盒子的每个面按实际尺寸铺贴图：UV 乘以「面宽 / tile」。
 * 这样包装纸上的条纹、雪花不会被拉伸。
 */
export function scaleBoxUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  const perSide = uv.count / 6;
  // 面的顺序：+x, −x, +y, −y, +z, −z
  const size = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let s = 0; s < 6; s++) {
    for (let i = 0; i < perSide; i++) {
      const k = s * perSide + i;
      uv.setXY(k, (uv.getX(k) * size[s][0]) / tile, (uv.getY(k) * size[s][1]) / tile);
    }
  }
  return geo;
}
