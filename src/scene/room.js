// 圣诞房间：木地板、地毯、四面墙、吊顶、壁炉、窗、门、墙角大树、扶手椅、灯串。
// 墙体和装饰都放在四面墙各自的局部坐标里：x 沿墙、y 向上、z 从墙面指向房间里。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOM, mulberry32 } from '../level.js';
import { Kit, at, tint, sphere, box, rbox, cyl, cone, torus, lathe, bowParts, starGeometry, snowflakeParts } from './geo.js';
import { COLORS, buildTree, buildGift } from './props.js';

const WAINSCOT_H = 3.7; // 墙裙高度
const BULBS = [0xffe08a, 0xff5a4d, 0xffd24a, 0x7be08a];
const GREENS = [0x2c7a3d, 0x3f9a4b];

function solid(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

/** 把一组带 uv 的平面（窗玻璃 / 窗帘）合并成一个几何体。 */
function mergePlanes(list) {
  const g = mergeGeometries(list, false);
  if (!g) throw new Error('平面合并失败');
  for (const p of list) p.dispose();
  return g;
}

/** 花环：一圈蓬松的绿叶 + 彩球 + 灯泡 + 蝴蝶结。立在 XY 平面里，朝 +Z。 */
function addWreath({ clay, glow }, x, y, z, R) {
  const rnd = mulberry32(Math.floor(x * 13 + y * 7 + z * 3 + 999));
  clay.add(torus(R, R * 0.26, 10, 28), GREENS[0], { x, y, z });
  const n = Math.round(R * 14);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = R + (rnd() - 0.5) * R * 0.2;
    clay.add(sphere(R * (0.15 + rnd() * 0.07), 8, 6), GREENS[i % 2], {
      x: x + Math.cos(a) * rr,
      y: y + Math.sin(a) * rr,
      z: z + R * 0.1 + rnd() * R * 0.1,
    });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    clay.add(sphere(R * 0.11, 10, 8), i % 2 ? COLORS.gold : COLORS.red, {
      x: x + Math.cos(a) * R,
      y: y + Math.sin(a) * R,
      z: z + R * 0.3,
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    glow.add(sphere(R * 0.06, 8, 6), COLORS.bulb, {
      x: x + Math.cos(a) * R * 1.02,
      y: y + Math.sin(a) * R * 1.02,
      z: z + R * 0.32,
    });
  }
  for (const g of bowParts({ size: R * 0.95, color: COLORS.red, trim: COLORS.gold, tails: 'hang' })) {
    clay.push(at(g, { x, y: y + R * 0.95, z: z + R * 0.34 }));
  }
}

/** 一扇窗：窗框、窗棂、窗台和积雪、窗帘杆、两片带褶皱的红格子窗帘。 */
function addWindow({ clay, glass, cloth }, x, y0, w, h) {
  const cy = y0 + h / 2;
  const W = COLORS.wood;
  glass.push(at(new THREE.PlaneGeometry(w, h), { x, y: cy, z: 0.06 }));
  const fr = 0.38;
  const fd = 0.36;
  clay.add(box(w + fr * 2, fr, fd), W, { x, y: y0 - fr / 2, z: fd / 2 });
  clay.add(box(w + fr * 2, fr, fd), W, { x, y: y0 + h + fr / 2, z: fd / 2 });
  clay.add(box(fr, h, fd), W, { x: x - w / 2 - fr / 2, y: cy, z: fd / 2 });
  clay.add(box(fr, h, fd), W, { x: x + w / 2 + fr / 2, y: cy, z: fd / 2 });
  for (const dx of [-w / 6, w / 6]) clay.add(box(0.18, h, 0.16), W, { x: x + dx, y: cy, z: 0.14 });
  clay.add(box(w, 0.18, 0.16), W, { x, y: cy, z: 0.14 });
  clay.add(box(w + 1.4, 0.26, 0.7), W, { x, y: y0 - fr - 0.13, z: 0.35 }); // 窗台
  for (let i = 0; i < 4; i++) {
    clay.add(sphere(0.34, 10, 6), COLORS.white, {
      x: x - w / 2 + (i + 0.5) * (w / 4),
      y: y0 - fr + 0.02,
      z: 0.42,
      sx: 1.5,
      sy: 0.42,
    });
  }
  const rodY = y0 + h + 1.25;
  clay.add(cyl(0.09, 0.09, w + 3.4, 10), COLORS.woodDark, { x, y: rodY, z: 0.5, rz: Math.PI / 2 });
  for (const s of [-1, 1]) clay.add(sphere(0.17, 10, 8), COLORS.gold, { x: x + s * (w / 2 + 1.7), y: rodY, z: 0.5 });
  const cw = 2.3;
  const ch = h + 2.0;
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(cw, ch, 18, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / cw + 0.5) * Math.PI * 7) * 0.11);
    g.computeVertexNormals();
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * cw) / 2.6, (uv.getY(i) * ch) / 2.6);
    cloth.push(at(g, { x: x + s * (w / 2 + 0.45), y: rodY - ch / 2 - 0.05, z: 0.5 }));
  }
}

/** 一扇门：门扇、门框、嵌板、把手，门上挂一个花环。 */
function addDoor({ clay, glow }, x) {
  const w = 5.2;
  const h = 9.6;
  const W = COLORS.wood;
  const D = COLORS.woodDark;
  clay.add(box(w, h, 0.22), W, { x, y: h / 2, z: 0.11 });
  for (const s of [-1, 1]) clay.add(box(0.5, h + 0.5, 0.42), D, { x: x + s * (w / 2 + 0.25), y: (h + 0.5) / 2, z: 0.21 });
  clay.add(box(w + 1.0, 0.5, 0.42), D, { x, y: h + 0.25, z: 0.21 });
  for (const [py, ph] of [[6.9, 3.6], [2.5, 3.4]]) clay.add(box(w - 1.2, ph, 0.08), D, { x, y: py, z: 0.24 });
  clay.add(sphere(0.2, 10, 8), COLORS.gold, { x: x + w / 2 - 0.6, y: 4.7, z: 0.36 });
  addWreath({ clay, glow }, x, 6.9, 0.42, 1.15);
}

/** 墙上的搁板：一排书、圣诞老人，旁边一颗发光的星星灯。flip 用来左右镜像。 */
function addShelf({ clay, glow }, x, y, flip) {
  const rnd = mulberry32(Math.floor(x * 3 + y * 11 + flip * 17 + 500));
  clay.add(box(5.2, 0.26, 1.3), COLORS.wood, { x, y, z: 0.65 });
  for (const s of [-1, 1]) clay.add(box(0.26, 0.9, 0.9), COLORS.woodDark, { x: x + s * 2.0, y: y - 0.55, z: 0.45 });
  const books = [
    [0x2f6b3f, 0.36, 1.5],
    [0xa8232a, 0.3, 1.3],
    [0x2b4a7a, 0.42, 1.6],
    [0xc9a05a, 0.28, 1.25],
    [0x7a2f4f, 0.34, 1.45],
  ];
  let bx = x - 2.1 * flip;
  for (const [color, w, h] of books) {
    clay.add(box(w, h, 0.95), color, { x: bx + w / 2, y: y + 0.13 + h / 2, z: 0.6, rz: (rnd() - 0.5) * 0.08 });
    bx += (w + 0.03) * flip;
  }
  const sx = x + 1.3 * flip;
  clay.add(cone(0.5, 1.2, 12), COLORS.red, { x: sx, y: y + 0.73, z: 0.62 }); // 身体
  clay.add(sphere(0.3, 10, 8), 0xf6c9a8, { x: sx, y: y + 1.5, z: 0.62 }); // 脸
  clay.add(sphere(0.26, 10, 8), COLORS.white, { x: sx, y: y + 1.38, z: 0.76, sy: 0.8 }); // 胡子
  clay.add(cone(0.3, 0.6, 10), COLORS.red, { x: sx, y: y + 1.95, z: 0.6, rz: -0.3 }); // 帽子
  clay.add(sphere(0.1, 8, 6), COLORS.white, { x: sx + 0.12, y: y + 2.26, z: 0.6 });
  clay.add(torus(0.28, 0.08, 6, 14), COLORS.white, { x: sx, y: y + 1.7, z: 0.62, rx: Math.PI / 2 });
  glow.add(starGeometry(0.9, 0.45, 0.25, 0.1), 0xffd76a, { x: x + 4.7 * flip, y: y + 1.3, z: 0.22 });
}

/** 沿着墙顶的一串彩灯：下垂的电线 + 一串灯泡。 */
function addStringLights({ clay, glow }, y) {
  const H = ROOM.half;
  const swags = 8;
  const span = (2 * H) / swags;
  for (let k = 0; k < swags; k++) {
    const x0 = -H + k * span;
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      pts.push(new THREE.Vector3(x0 + u * span, y - Math.sin(u * Math.PI) * 0.75, 0.25));
    }
    clay.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.035, 5, false), 0x1f5a33));
    for (let i = 1; i < 10; i++) {
      const u = i / 10;
      glow.add(sphere(0.13, 8, 6), BULBS[(k * 9 + i) % BULBS.length], {
        x: x0 + u * span,
        y: y - Math.sin(u * Math.PI) * 0.75 - 0.14,
        z: 0.25,
      });
    }
  }
}

/**
 * 壁炉：石砌烟囱体（带拱形炉口）、炉膛里的木柴和火、炉台、花环、圣诞袜、蜡烛，上方挂花环。
 * 返回火焰网格和炉火灯光，交给 update 做闪烁。
 */
function addFireplace({ clay, glow }, flames, group, M) {
  const f = ROOM.fireplace;
  const Hh = ROOM.height;
  const hw = f.w / 2;
  const ow = f.openW / 2;
  const oh = f.openH;
  const rnd = mulberry32(77);

  // 烟囱体：正面是一个带拱形炉口的石墙
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(-ow, 0);
  s.lineTo(-ow, oh - 1.0);
  s.quadraticCurveTo(-ow * 0.9, oh, 0, oh);
  s.quadraticCurveTo(ow * 0.9, oh, ow, oh - 1.0);
  s.lineTo(ow, 0);
  s.lineTo(hw, 0);
  s.lineTo(hw, Hh);
  s.lineTo(-hw, Hh);
  s.closePath();
  const breast = new THREE.ExtrudeGeometry(s, { depth: f.depth, bevelEnabled: false, curveSegments: 10 });
  group.add(solid(breast, M.stone, { receive: false }));

  // 炉膛内部与炉前的石板
  clay.add(box(ow * 2, oh, 0.1), 0x1a120d, { y: oh / 2, z: 0.06 });
  clay.add(box(ow * 2, 0.08, f.depth), 0x2a1d15, { y: 0.04, z: f.depth / 2 });
  clay.add(box(f.w + 1.2, 0.12, 1.3), 0xb9a68e, { y: 0.06, z: f.depth + 0.65 });

  // 木柴
  for (const [lx, ly, lz, ry, rz] of [
    [0, 0.42, 0.7, 0.12, 0],
    [0.2, 0.42, 1.15, -0.2, 0],
    [0, 0.92, 0.92, 0.3, 0.08],
  ]) {
    clay.add(cyl(0.3, 0.3, 3.6, 10), COLORS.brown, { x: lx, y: ly, z: lz, rz: Math.PI / 2 + rz, ry });
  }
  for (let i = 0; i < 7; i++) {
    glow.add(sphere(0.16 + rnd() * 0.1, 8, 6), i % 2 ? 0xff7a1a : 0xffb347, {
      x: (rnd() - 0.5) * 3.6,
      y: 0.2,
      z: 0.6 + rnd() * 0.8,
    });
  }

  // 火焰：底部亮黄、顶部橙红
  const flameGeo = lathe(
    [
      [0, 0],
      [0.42, 0.25],
      [0.5, 0.7],
      [0.3, 1.3],
      [0.1, 1.9],
      [0, 2.2],
    ],
    12,
  );
  {
    const pos = flameGeo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const lo = new THREE.Color(0xffe27a);
    const hi = new THREE.Color(0xff5a1a);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.lerpColors(lo, hi, Math.min(1, pos.getY(i) / 2.0));
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    flameGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  for (const [x, z, scale, phase] of [
    [-1.2, 0.95, 0.9, 0.3],
    [0, 0.8, 1.25, 1.9],
    [1.2, 0.95, 0.95, 4.1],
    [-0.5, 1.3, 0.7, 2.6],
    [0.6, 1.25, 0.75, 5.3],
  ]) {
    const mesh = new THREE.Mesh(flameGeo, M.flame);
    mesh.position.set(x, 0.5, z);
    mesh.scale.setScalar(scale);
    group.add(mesh);
    flames.push({ mesh, scale, phase });
  }
  const fire = new THREE.PointLight(0xff8a3c, 15, 30, 1.6);
  fire.position.set(0, 2.4, f.depth + 1.4);
  group.add(fire);

  // 炉台
  const my = f.mantelY;
  const md = f.depth + 0.9;
  clay.add(box(f.w + 1.4, 0.5, md), COLORS.wood, { y: my, z: md / 2 });
  for (const s of [-1, 1]) clay.add(box(0.6, 0.8, 1.0), COLORS.woodDark, { x: s * (hw - 0.7), y: my - 0.65, z: f.depth + 0.3 });

  // 炉台前沿的松枝花环：分三段垂下来，接头处挂蝴蝶结
  const gy = my + 0.3;
  const gz = md - 0.2;
  const len = f.w + 1.0;
  const swags = 3;
  const span = len / swags;
  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    const x = -len / 2 + u * len;
    const sag = Math.sin(((u * swags) % 1) * Math.PI) * 0.85;
    clay.add(sphere(0.34 + rnd() * 0.12, 8, 6), GREENS[i % 2], { x, y: gy - sag, z: gz + (rnd() - 0.5) * 0.2 });
    if (i % 5 === 2) {
      glow.add(sphere(0.1, 8, 6), BULBS[(i / 5) % BULBS.length | 0], { x, y: gy - sag + 0.05, z: gz + 0.38 });
    }
  }
  for (let k = 0; k <= swags; k++) {
    for (const g of bowParts({ size: 1.1, color: COLORS.red, trim: COLORS.gold, tails: 'hang' })) {
      clay.push(at(g, { x: -len / 2 + k * span, y: gy - 0.1, z: gz + 0.42 }));
    }
  }

  // 圣诞袜
  const sock = new THREE.Shape();
  sock.moveTo(-0.45, 0);
  sock.lineTo(0.45, 0);
  sock.lineTo(0.45, -1.5);
  sock.quadraticCurveTo(1.35, -1.55, 1.3, -2.1);
  sock.quadraticCurveTo(1.25, -2.5, 0.7, -2.45);
  sock.lineTo(-0.1, -2.45);
  sock.quadraticCurveTo(-0.5, -2.4, -0.45, -1.9);
  sock.closePath();
  for (const [x, tilt, flip] of [
    [-4.3, 0.1, 1],
    [-1.5, -0.06, -1],
    [2.9, 0.08, 1],
  ]) {
    const k = new Kit();
    k.add(new THREE.ExtrudeGeometry(sock, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 6 }), COLORS.red);
    k.add(box(1.1, 0.5, 0.36), COLORS.white, { y: 0.05, z: 0.11 });
    for (const g of snowflakeParts({ size: 0.62 })) k.push(at(g, { y: -0.95, z: 0.32 }));
    clay.push(at(k.build(), { x, y: my - 0.2, z: md + 0.2, rz: tilt, ry: flip > 0 ? 0 : Math.PI, order: 'YXZ' }));
  }

  // 蜡烛
  for (const [x, hgt] of [
    [-5.4, 1.3],
    [-4.6, 0.9],
    [4.9, 1.1],
    [5.6, 1.5],
  ]) {
    const cz = f.depth * 0.55;
    clay.add(cyl(0.2, 0.24, 0.14, 10), COLORS.gold, { x, y: my + 0.32, z: cz });
    clay.add(cyl(0.15, 0.15, hgt, 10), COLORS.cream, { x, y: my + 0.39 + hgt / 2, z: cz });
    glow.add(lathe([[0, 0], [0.5, 0.3], [0.4, 0.9], [0, 1.8]], 8), 0xffc04a, { x, y: my + 0.42 + hgt, z: cz, s: 0.22 });
  }

  addWreath({ clay, glow }, 0, my + 3.4, 0.3, 1.9);
  return fire;
}

/** 扶手椅：红色沙发椅 + 坐垫 + 戴圣诞帽的小熊。 */
function buildArmchair(mats) {
  const a = ROOM.armchair;
  const g = new THREE.Group();
  const clay = new Kit();
  const RED = 0xc0392b;
  clay.add(rbox(4.4, 1.3, 4.0, 0.35, 3), RED, { y: 1.25 });
  clay.add(rbox(4.4, 3.3, 1.1, 0.4, 3), RED, { y: 2.75, z: -1.75 });
  for (const s of [-1, 1]) clay.add(rbox(0.95, 1.9, 4.0, 0.4, 3), RED, { x: s * 1.95, y: 1.9 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) clay.add(cyl(0.22, 0.16, 0.6, 8), COLORS.woodDark, { x: sx * 1.8, y: 0.3, z: sz * 1.6 });
  }
  clay.add(rbox(2.9, 0.5, 3.0, 0.22, 3), COLORS.cream, { y: 2.1, z: 0.25 });
  // 小熊
  const FUR = 0xb9824f;
  const bx = 0.35;
  const bz = -0.35;
  clay.add(sphere(0.78, 14, 10), FUR, { x: bx, y: 3.15, z: bz, sy: 1.05 });
  clay.add(sphere(0.56, 14, 10), FUR, { x: bx, y: 4.2, z: bz + 0.05 });
  for (const s of [-1, 1]) clay.add(sphere(0.2, 10, 8), FUR, { x: bx + s * 0.42, y: 4.66, z: bz });
  clay.add(sphere(0.25, 10, 8), 0xf2d6b3, { x: bx, y: 4.08, z: bz + 0.46, sy: 0.8 });
  for (const s of [-1, 1]) {
    clay.add(sphere(0.07, 8, 6), 0x2a1a12, { x: bx + s * 0.2, y: 4.32, z: bz + 0.5 });
    clay.add(sphere(0.3, 10, 8), FUR, { x: bx + s * 0.8, y: 3.35, z: bz + 0.25, sy: 1.5, rz: s * 0.6 });
    clay.add(sphere(0.34, 10, 8), FUR, { x: bx + s * 0.45, y: 2.62, z: bz + 0.75, sz: 1.5 });
  }
  clay.add(torus(0.42, 0.14, 8, 18), COLORS.red, { x: bx, y: 3.78, z: bz + 0.02, rx: Math.PI / 2 });
  clay.add(cone(0.42, 0.8, 12), COLORS.red, { x: bx, y: 4.92, z: bz, rz: 0.25 });
  clay.add(torus(0.4, 0.12, 8, 18), COLORS.white, { x: bx, y: 4.62, z: bz, rx: Math.PI / 2, rz: 0.25, order: 'ZXY' });
  clay.add(sphere(0.14, 8, 6), COLORS.white, { x: bx - 0.12, y: 5.34, z: bz });
  g.add(solid(clay.build(), mats.clay));
  g.position.set(a.x, 0, a.z);
  g.rotation.y = a.yaw;
  return g;
}

/**
 * 搭一间圣诞房间。
 * @returns {{ group: THREE.Group, update(dt:number, time:number):void }}
 */
export function buildRoom({ textures, mats }) {
  const H = ROOM.half;
  const Hh = ROOM.height;
  const group = new THREE.Group();

  textures.wood.repeat.set((2 * H) / 8, (2 * H) / 8);
  textures.plaster.repeat.set((2 * H) / 8, (Hh - WAINSCOT_H) / 8);
  textures.wainscot.repeat.set((2 * H) / 6.8, 1);
  textures.stone.repeat.set(1 / 6, 1 / 6);
  const M = {
    floor: new THREE.MeshLambertMaterial({ map: textures.wood }),
    plaster: new THREE.MeshLambertMaterial({ map: textures.plaster }),
    wainscot: new THREE.MeshLambertMaterial({ map: textures.wainscot }),
    stone: new THREE.MeshLambertMaterial({ map: textures.stone }),
    night: new THREE.MeshBasicMaterial({ map: textures.night }),
    plaid: new THREE.MeshLambertMaterial({ map: textures.plaid, side: THREE.DoubleSide }),
    rug: new THREE.MeshLambertMaterial({
      map: textures.rug,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    ceiling: new THREE.MeshLambertMaterial({ color: 0xf7ecd9 }),
    flame: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false }),
  };
  group.userData.mats = M;

  // —— 地板、地毯、吊顶 ——
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(9.5, 72), M.rug);
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.012;
  rug.receiveShadow = true;
  group.add(rug);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H), M.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = Hh;
  group.add(ceiling);

  // —— 木构件：吊顶的梁、墙角的柱子 ——
  const frame = new Kit();
  for (let i = -2; i <= 2; i++) {
    frame.add(box(2 * H, 0.9, 1.0), COLORS.woodDark, { y: Hh - 0.45, z: i * 13.6 });
    frame.add(box(1.0, 0.9, 2 * H), COLORS.woodDark, { y: Hh - 0.45, x: i * 13.6 });
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) frame.add(box(0.6, Hh, 0.6), COLORS.woodDark, { x: sx * (H - 0.3), y: Hh / 2, z: sz * (H - 0.3) });
  }
  group.add(solid(frame.build(), mats.clay, { cast: false, receive: false }));

  // —— 四面墙 ——
  const flames = [];
  let fire = null;
  const sides = [
    { name: 'north', x: 0, z: -H, ry: 0 },
    { name: 'south', x: 0, z: H, ry: Math.PI },
    { name: 'east', x: H, z: 0, ry: -Math.PI / 2 },
    { name: 'west', x: -H, z: 0, ry: Math.PI / 2 },
  ];
  for (const s of sides) {
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.ry;
    const plaster = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, Hh - WAINSCOT_H), M.plaster);
    plaster.position.y = WAINSCOT_H + (Hh - WAINSCOT_H) / 2;
    const wainscot = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, WAINSCOT_H), M.wainscot);
    wainscot.position.y = WAINSCOT_H / 2;
    g.add(plaster, wainscot);

    const clay = new Kit();
    const glow = new Kit(); // 这面墙上的灯泡，合并成一个不受光照的网格
    const glass = [];
    const cloth = [];
    const ctx = { clay, glass, cloth, glow };
    clay.add(box(2 * H, 0.3, 0.22), COLORS.wood, { y: WAINSCOT_H, z: 0.11 }); // 墙裙压条
    clay.add(box(2 * H, 0.55, 0.16), COLORS.woodDark, { y: 0.275, z: 0.08 }); // 踢脚线
    clay.add(box(2 * H, 0.8, 0.3), COLORS.woodDark, { y: Hh - 0.4, z: 0.15 }); // 顶角线
    addStringLights(ctx, 12.2);
    if (s.name === 'north') {
      fire = addFireplace(ctx, flames, g, M);
      addWindow(ctx, -20, 2.2, 9, 7.5);
      addWindow(ctx, 20, 2.2, 9, 7.5);
    } else if (s.name === 'south') {
      addDoor(ctx, 0);
      addWindow(ctx, -20, 2.2, 9, 7.5);
      addWindow(ctx, 20, 2.2, 9, 7.5);
    } else {
      addWindow(ctx, -13, 2.2, 9, 7.5);
      addWindow(ctx, 13, 2.2, 9, 7.5);
      addShelf(ctx, 0, 5.2, s.name === 'east' ? 1 : -1);
    }
    g.add(solid(clay.build(), mats.clay, { cast: false, receive: false }));
    if (!glow.empty) g.add(new THREE.Mesh(glow.build(), mats.glow));
    if (glass.length) g.add(new THREE.Mesh(mergePlanes(glass), M.night));
    if (cloth.length) g.add(new THREE.Mesh(mergePlanes(cloth), M.plaid));
    group.add(g);
  }

  // —— 墙角的大圣诞树和树下的礼物 ——
  for (const t of ROOM.cornerTrees) {
    const tree = buildTree(t, mats);
    tree.position.set(t.x, 0, t.z);
    tree.rotation.y = mulberry32(t.seed)() * Math.PI * 2;
    group.add(tree);
    const rnd = mulberry32(t.seed + 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
      const rr = t.R * (0.55 + rnd() * 0.25);
      const gift = buildGift({ w: 1.2 + rnd() * 0.9, d: 1.1 + rnd() * 0.8, h: 0.7 + rnd() * 0.6, seed: t.seed * 10 + i }, mats);
      gift.position.set(t.x + Math.cos(a) * rr, 0, t.z + Math.sin(a) * rr);
      gift.rotation.y = rnd() * Math.PI;
      group.add(gift);
    }
  }

  // —— 扶手椅 ——
  group.add(buildArmchair(mats));

  return {
    group,
    update(dt, time) {
      for (const f of flames) {
        const s = f.scale;
        f.mesh.scale.set(
          s * (1 + 0.1 * Math.sin(time * 11 + f.phase)),
          s * (1 + 0.2 * Math.sin(time * 8.3 + f.phase * 1.7) + 0.08 * Math.sin(time * 23 + f.phase)),
          s * (1 + 0.1 * Math.cos(time * 9.1 + f.phase)),
        );
        f.mesh.rotation.y = time * 0.6 + f.phase;
      }
      if (fire) fire.intensity = 15 * (0.85 + 0.1 * Math.sin(time * 9.7) + 0.06 * Math.sin(time * 23.1));
    },
  };
}
