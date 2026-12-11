// 圣诞帽系列：12 顶帽子，全部用代码建模（不用贴图文件），样子对照 assets/hats/ 里的原图。
//
// 坐标：原点在猫的头顶，+Y 朝上，+Z 是猫的正前方，+X 是猫的左侧（从正面看是右边）。
// 猫的头是半径 1 的球，所以帽檐要往下埋一点才贴得住头；帽尖照着原图往 +X 弯下去。
// 帽身是软的：比硬帽子矮一点，帽尖软软地垂下来，弯折的地方起几道浅褶；
// 戴在头上以后还会跟着猫一起压扁、摆动（见 cat.js 里的 wearSoft）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const OUTLINE = 0x4a3b2e; // 描边颜色，和角色的描边同一系
const OUTLINE_W = 0.026; // 描边粗细（头半径为 1）
const BRIM_Y = -0.1; // 帽檐中心比头顶低多少
const HAT_SCALE = 1.2; // 整体放大一点：帽檐正好压住耳朵根

// —— 材质：第一次用到时才创建（贴图要 canvas，Node 里跑测试时没有） ——
const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
const FACTORIES = {
  red: () => std(0xc9151f, { roughness: 0.78 }),
  redDouble: () => std(0xc9151f, { roughness: 0.78, side: THREE.DoubleSide }),
  white: () => std(0xf7f2f0, { roughness: 1 }),
  holly: () => std(0x2f8a2f, { roughness: 0.6 }),
  berry: () => std(0xd8121c, { roughness: 0.25 }),
  gold: () => std(0xf7b92a, { roughness: 0.32, metalness: 0.3, emissive: 0x7a4a00, emissiveIntensity: 0.6 }),
  dark: () => std(0x4a2c10, { roughness: 0.8 }),
  antler: () => std(0x8b4a22, { roughness: 0.9 }),
  earTan: () => std(0xc98a5a, { roughness: 0.95 }),
  earPink: () => std(0xf0b0a4, { roughness: 0.95 }),
  tree: () => std(0x2f8f2f, { roughness: 0.9 }),
  treeTrim: () => std(0xa9d86b, { roughness: 0.9, side: THREE.DoubleSide }),
  cookie: () => std(0xc47a2c, { roughness: 0.9 }),
  icing: () => std(0xfffaf6, { roughness: 0.55 }),
  candy: () => std(0xffffff, { map: stripeTexture('#c9151f', '#f7f2f0', { bands: 5, twist: 2 }), roughness: 0.8 }), // 铃铛条纹帽
  candy2: () => std(0xffffff, { map: stripeTexture('#c9151f', '#f7f2f0', { bands: 3, twist: 2 }), roughness: 0.8 }), // 拐杖糖帽
  elf: () => std(0xffffff, { map: stripeTexture('#2c8a2c', '#86c63c', { bands: 6, twist: 0 }), roughness: 0.85 }), // 精灵帽
  plaid: () => std(0xffffff, { map: plaidTexture(), roughness: 0.85 }),
  bowStripe: () => std(0xffffff, { map: stripeTexture('#f7f2f0', '#d3202a', { bands: 5, twist: 0, swap: true }), roughness: 0.8 }),
  cane: () => std(0xffffff, { map: stripeTexture('#f7f2f0', '#d3202a', { bands: 9, twist: 2, swap: true }), roughness: 0.5 }),
  sprinkleRed: () => std(0xe23b3b, { roughness: 0.4 }),
  sprinkleGreen: () => std(0x4caf50, { roughness: 0.4 }),
  sprinkleYellow: () => std(0xf6c21c, { roughness: 0.4 }),
  sprinklePink: () => std(0xf06aa8, { roughness: 0.4 }),
  sprinkleWhite: () => std(0xffffff, { roughness: 0.4 }),
};
const cache = new Map();
function mat(name) {
  let m = cache.get(name);
  if (!m) cache.set(name, (m = FACTORIES[name]()));
  return m;
}
const outlineMat = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });

// —— 贴图 ——
function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 条纹贴图：沿 v 方向交替 bands 条，绕 u 方向每圈扭 twist 次（twist = 0 就是一圈圈的横条纹）。
 * twist 取偶数，接缝两侧才接得上。swap 为 true 时交换两个方向（给细长物体用：沿长度分条）。
 */
function stripeTexture(a, b, { bands = 4, twist = 2, swap = false, size = 256 } = {}) {
  return canvasTexture(size, (ctx, S) => {
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = b;
    if (twist === 0) {
      for (let k = 1; k < bands; k += 2) ctx.fillRect(0, (S * k) / bands, S, S / bands);
      return;
    }
    if (swap) ctx.setTransform(0, 1, 1, 0, 0, 0);
    let k = -bands - 2 * twist;
    if (k % 2 === 0) k -= 1;
    const dx = (-S * bands) / twist;
    for (; k <= bands + 2 * twist; k += 2) {
      const x0 = (S * k) / twist;
      const x1 = (S * (k + 1)) / twist;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x1, 0);
      ctx.lineTo(x1 + dx, S);
      ctx.lineTo(x0 + dx, S);
      ctx.closePath();
      ctx.fill();
    }
  });
}

/** 格子呢：红底，绿带交叉，细的米色线。 */
function plaidTexture(size = 128) {
  const tex = canvasTexture(size, (ctx, S) => {
    ctx.fillStyle = '#c9151f';
    ctx.fillRect(0, 0, S, S);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#2f7d32';
    ctx.fillRect(0, S * 0.42, S, S * 0.16);
    ctx.fillRect(S * 0.42, 0, S * 0.16, S);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#f4e9d0';
    for (const p of [0.2, 0.8]) {
      ctx.fillRect(0, S * (p - 0.015), S, S * 0.03);
      ctx.fillRect(S * (p - 0.015), 0, S * 0.03, S);
    }
    ctx.globalAlpha = 1;
  });
  tex.repeat.set(2, 2);
  return tex;
}

// —— 几何体小工具 ——
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** 重新算法线，并把位置相同的顶点（接缝两侧）的法线平均掉。 */
function weldNormals(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const groups = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { x: 0, y: 0, z: 0, ids: [] }));
    g.x += n.getX(i);
    g.y += n.getY(i);
    g.z += n.getZ(i);
    g.ids.push(i);
  }
  for (const g of groups.values()) {
    const l = Math.hypot(g.x, g.y, g.z) || 1;
    for (const i of g.ids) n.setXYZ(i, g.x / l, g.y / l, g.z / l);
  }
  return geo;
}

/** 沿法线把表面顶出一点小疙瘩：毛绒绒的帽檐和绒球。 */
function fluff(geo, amp, seed = 0) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const d =
      amp *
      (Math.sin(x * 71 + seed) * Math.sin(y * 83 + seed * 1.7 + 1.3) * Math.sin(z * 67 + seed * 2.3 + 0.4) +
        0.5 * Math.sin(x * 133 + 2 + seed) * Math.sin(z * 127 + seed));
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  return weldNormals(geo);
}

/** 沿法线向外撑开一圈的副本，用背面画出来就是描边。 */
function offsetGeometry(geo, w) {
  const g = geo.clone();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w);
  return g;
}

/** 加一个部件。outline：'normal' 沿法线描边（适合圆滑的形状），false 不描边。 */
function add(parent, geo, material, { outline = 'normal' } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  parent.add(m);
  if (outline === 'normal') m.add(new THREE.Mesh(offsetGeometry(geo, OUTLINE_W), outlineMat));
  return m;
}

/** 给已经缩放好的部件加描边：按各轴的缩放比例放大一点（适合椭球、星星这类自带缩放的部件）。 */
function scaleOutline(mesh, w = OUTLINE_W) {
  const s = mesh.scale;
  const o = new THREE.Mesh(mesh.geometry, outlineMat);
  o.scale.set(1 + w / Math.abs(s.x), 1 + w / Math.abs(s.y), 1 + w / Math.abs(s.z));
  mesh.add(o);
  return mesh;
}

function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

/**
 * 弯尖的圆锥：中心线是一条三次贝塞尔（先向上，再朝 +X 弯下去），半径从 r0 收到 r1。
 * fold > 0 时在弯折的那一段起几道浅浅的褶子（软布帽的样子），帽口和帽尖不受影响。
 * 返回 { geometry, surface(t, th) }：surface 给出圆锥表面上一点的位置、外法线和沿中心线的切向，
 * 用来把小挂件（蝴蝶结、铃铛、雪花）贴到锥面上。th = 90° 是正前方，180° 是猫的左侧。
 */
function bentCone({ r0, r1, power = 0.78, p0, p1, p2, p3, seg = 30, radial = 36, fold = 0 }) {
  const curve = new THREE.CubicBezierCurve3(v3(...p0), v3(...p1), v3(...p2), v3(...p3));
  const base = (t) => r1 + (r0 - r1) * Math.pow(1 - t, power);
  const foldAt = (t, th) => Math.exp(-(((t - 0.62) / 0.26) ** 2)) * (0.6 * Math.sin(2 * th + 6 * t + 0.6) + 0.4 * Math.sin(3 * th - 5 * t + 2.1));
  const radius = (t, th = 0) => base(t) * (1 + fold * foldAt(t, th));
  const surface = (t, th) => {
    const ta = Math.max(0, t - 1e-3);
    const tb = Math.min(1, t + 1e-3);
    const c = curve.getPoint(t);
    const T = curve.getTangent(t).normalize();
    const N = v3(-T.y, T.x, 0).normalize(); // 弯的那一侧
    const B = v3(0, 0, 1);
    const ds = curve.getPoint(tb).distanceTo(curve.getPoint(ta)) / (tb - ta); // 中心线走多快
    const slope = (radius(tb, th) - radius(ta, th)) / (tb - ta) / ds; // 半径随弧长的变化
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    const normal = v3(0, 0, 0).addScaledVector(N, cs).addScaledVector(B, sn).addScaledVector(T, -slope).normalize();
    const pos = c.clone().addScaledVector(N, radius(t, th) * cs).addScaledVector(B, radius(t, th) * sn);
    return { pos, normal, tangent: T, radius: radius(t, th) };
  };
  const count = (seg + 1) * (radial + 1) + 1;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let k = 0;
  for (let j = 0; j <= seg; j++) {
    for (let i = 0; i <= radial; i++) {
      const s = surface(j / seg, (i / radial) * Math.PI * 2);
      pos.set([s.pos.x, s.pos.y, s.pos.z], k * 3);
      nor.set([s.normal.x, s.normal.y, s.normal.z], k * 3);
      uv.set([i / radial, j / seg], k * 2);
      k++;
    }
  }
  // 尖上封口
  const tip = curve.getPoint(1);
  const tipT = curve.getTangent(1).normalize();
  pos.set([tip.x + tipT.x * r1 * 0.6, tip.y + tipT.y * r1 * 0.6, tip.z + tipT.z * r1 * 0.6], k * 3);
  nor.set([tipT.x, tipT.y, tipT.z], k * 3);
  uv.set([0.5, 1], k * 2);
  const index = [];
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < radial; i++) {
      const a = j * (radial + 1) + i;
      const b = a + 1;
      const c = a + radial + 1;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  for (let i = 0; i < radial; i++) index.push(seg * (radial + 1) + i, seg * (radial + 1) + i + 1, k);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  // 有了褶子之后，解析法线不再准确（没算绕轴方向的起伏），按网格重新算一遍
  return { geometry: fold ? weldNormals(geometry) : geometry, surface };
}

/** 把小挂件贴到圆锥表面：t 沿高度（0 底 → 1 尖），deg 是从正前方往猫的左侧偏的角度，lift 是离表面多高。 */
function placeOn(cone, obj, t, deg, lift = 0, roll = 0) {
  const s = cone.surface(t, THREE.MathUtils.degToRad(90 + deg));
  const z = s.normal;
  const y = s.tangent.clone().addScaledVector(z, -s.tangent.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  obj.position.copy(s.pos).addScaledVector(z, lift);
  if (roll) obj.rotateZ(roll);
  return obj;
}

/** 白色毛绒帽檐：一圈压扁的圆环。 */
function brimGeometry(R = 0.5, r = 0.13, vy = 1.2) {
  const geo = new THREE.TorusGeometry(R, r, 14, 56);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, vy, 1);
  return fluff(geo, 0.028, 3.1);
}

function pompomGeometry(r = 0.17) {
  return fluff(new THREE.SphereGeometry(r, 22, 16), r * 0.12, r * 40);
}

/** 圣诞帽的基本款：红锥 + 白帽檐 + 白绒球。锥身是软的：比原来矮一点，帽尖软软地垂向一侧。 */
const SANTA = { r0: 0.46, r1: 0.055, power: 0.72, p0: [0, -0.06, 0], p1: [-0.07, 0.46, 0], p2: [0.12, 0.82, 0], p3: [0.62, 0.38, 0], fold: 0.07 };
function santa({ coneMat = 'red', brim = true, pompom = true, shape = {} } = {}) {
  const group = new THREE.Group();
  const cone = bentCone({ ...SANTA, ...shape });
  add(group, cone.geometry, mat(coneMat));
  if (brim) add(group, brimGeometry(), mat('white')).position.y = BRIM_Y;
  if (pompom) {
    const s = cone.surface(1, 0);
    add(group, pompomGeometry(0.17), mat('white')).position.copy(s.pos).addScaledVector(s.tangent, 0.06);
  }
  return { group, cone };
}

// —— 挂件 ——
/** 冬青：两片带刺的叶子 + 三颗红果。 */
function holly(size = 1) {
  const g = new THREE.Group();
  const right = [[0, 0], [0.05, 0.03], [0.105, 0.05], [0.07, 0.1], [0.12, 0.15], [0.075, 0.2], [0.1, 0.25], [0.05, 0.285], [0, 0.36]];
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  const leafGeo = new THREE.ExtrudeGeometry(new THREE.Shape([...right, ...left].map(([x, y]) => new THREE.Vector2(x, y))), {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  for (const [rot, lift] of [[0.62, 0.3], [-1.12, -0.3]]) {
    const leaf = add(g, leafGeo, mat('holly'), { outline: false });
    leaf.scale.setScalar(size);
    leaf.rotation.z = rot;
    leaf.rotateY(lift);
  }
  const berry = new THREE.SphereGeometry(0.062 * size, 16, 12);
  for (const [x, y, z] of [[0, 0.07, 0.055], [-0.075, -0.02, 0.05], [0.075, -0.02, 0.05]]) {
    add(g, berry, mat('berry'), { outline: false }).position.set(x * size, y * size, z * size);
  }
  return g;
}

/** 蝴蝶结：两个压扁的椭球当环，中间一个结，下面两条飘带。 */
function createBow({ size = 1, material = 'red', tails = true } = {}) {
  const g = new THREE.Group();
  const loopGeo = new THREE.SphereGeometry(1, 22, 14);
  for (const s of [-1, 1]) {
    const loop = add(g, loopGeo, mat(material));
    loop.scale.set(0.2 * size, 0.125 * size, 0.075 * size);
    loop.position.set(0.19 * size * s, 0.02 * size, 0);
    loop.rotation.z = 0.22 * s;
    scaleOutline(loop);
  }
  const knot = add(g, new THREE.SphereGeometry(1, 16, 12), mat(material));
  knot.scale.set(0.07 * size, 0.088 * size, 0.078 * size);
  scaleOutline(knot);
  if (tails) {
    const tailGeo = scaleUV(
      new THREE.ExtrudeGeometry(
        new THREE.Shape(
          [[-0.055, 0], [0.055, 0], [0.075, -0.3], [0, -0.23], [-0.075, -0.3]].map(([x, y]) => new THREE.Vector2(x * size, y * size)),
        ),
        { depth: 0.03 * size, bevelEnabled: false },
      ),
      4,
      4,
    );
    tailGeo.translate(0, 0, -0.015 * size);
    for (const s of [-1, 1]) {
      const tail = add(g, tailGeo, mat(material), { outline: false });
      tail.position.set(0.04 * size * s, -0.03 * size, -0.012 * size);
      tail.rotation.z = 0.38 * s;
    }
  }
  return g;
}

/** 金铃铛：车削出来的钟身，底下开口，里面一颗钟舌。 */
function createBell(r = 0.13) {
  const g = new THREE.Group();
  const profile = [[1.0, -0.62], [0.92, -0.5], [0.7, -0.32], [0.55, -0.05], [0.46, 0.25], [0.34, 0.48], [0.18, 0.6], [0, 0.62]];
  const body = new THREE.LatheGeometry(
    new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x * r, y * r))).getPoints(18),
    28,
  );
  add(g, body, mat('gold'));
  add(g, new THREE.SphereGeometry(0.3 * r, 14, 10), mat('gold'), { outline: false }).position.y = -0.5 * r;
  add(g, new THREE.TorusGeometry(0.14 * r, 0.05 * r, 8, 16), mat('gold'), { outline: false }).position.y = 0.7 * r;
  // 钟身上的竖缝和圆孔
  add(g, new THREE.BoxGeometry(0.07 * r, 0.42 * r, 0.12 * r), mat('dark'), { outline: false }).position.set(0, -0.42 * r, 0.84 * r);
  add(g, new THREE.SphereGeometry(0.1 * r, 10, 8), mat('dark'), { outline: false }).position.set(0, -0.16 * r, 0.56 * r);
  return g;
}

/** 雪花：六条主枝，每条上两对小分叉。 */
function snowflakeGeometry(R = 0.17, w = 0.03, d = 0.02) {
  const parts = [];
  const bar = (len, x, y, rot) => {
    const g = new THREE.BoxGeometry(len, w, d);
    g.rotateZ(rot);
    g.translate(x, y, 0);
    parts.push(g);
  };
  for (let i = 0; i < 3; i++) bar(2 * R, 0, 0, (i * Math.PI) / 3);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    for (const s of [-1, 1]) {
      const a2 = a + (s * Math.PI) / 3;
      const len = R * 0.42;
      bar(len, Math.cos(a) * R * 0.55 + Math.cos(a2) * len * 0.5, Math.sin(a) * R * 0.55 + Math.sin(a2) * len * 0.5, a2);
    }
  }
  return mergeGeometries(parts);
}

function starGeometry(R = 0.19, r = 0.085, depth = 0.05) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r : R;
    pts.push(new THREE.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
  }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: depth * 0.35,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** 驯鹿角：一根主干带两根叉。 */
function createAntler(s) {
  const g = new THREE.Group();
  const branch = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => v3(x * s, y, 0)));
    add(g, new THREE.TubeGeometry(curve, 18, 0.05, 10, false), mat('antler'));
    const end = pts[pts.length - 1];
    add(g, new THREE.SphereGeometry(0.052, 12, 10), mat('antler'), { outline: false }).position.set(end[0] * s, end[1], 0);
  };
  branch([[0, 0], [0.1, 0.25], [0.2, 0.5], [0.17, 0.75]]);
  branch([[0.13, 0.32], [0.3, 0.42], [0.36, 0.6]]);
  branch([[0.2, 0.5], [0.06, 0.62], [0.03, 0.78]]);
  return g;
}

/** 驯鹿耳朵：压扁的椭球，里面粉色。 */
function createReindeerEar(s) {
  const g = new THREE.Group();
  const outer = add(g, new THREE.SphereGeometry(1, 18, 14), mat('earTan'));
  outer.scale.set(0.13, 0.22, 0.055);
  scaleOutline(outer);
  const inner = add(g, new THREE.SphereGeometry(1, 14, 10), mat('earPink'), { outline: false });
  inner.scale.set(0.08, 0.15, 0.03);
  inner.position.z = 0.04;
  g.rotation.z = -1.2 * s;
  return g;
}

/** 精灵帽底下的红色锯齿冠，带一圈金球。 */
function createCrown({ R = 0.5, flare = 0.05, y0 = -0.24, y1 = -0.04, y2 = 0.16, points = 6 } = {}) {
  const g = new THREE.Group();
  const n = points * 2;
  const seg = points * 16;
  const pos = [];
  const index = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    const f = Math.abs((((i / seg) * n) % 2) - 1); // 三角波：0（谷）→ 1（尖）
    const rTop = R + flare * (0.35 + 0.65 * f);
    pos.push(Math.cos(th) * R, y0, Math.sin(th) * R, Math.cos(th) * rTop, y1 + (y2 - y1) * f, Math.sin(th) * rTop);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  add(g, weldNormals(geo), mat('redDouble'));
  const ball = new THREE.SphereGeometry(0.056, 14, 10);
  for (let i = 0; i < points; i++) {
    const th = ((i * 2 + 1) / n) * Math.PI * 2;
    add(g, ball, mat('gold'), { outline: false }).position.set(Math.cos(th) * (R + flare), y2 + 0.02, Math.sin(th) * (R + flare));
  }
  return g;
}

/** 圣诞树的一层：上窄下宽的锥台，底边是一圈波浪。 */
function tierGeometry({ rb, rt, yb, yt, lobes, wave = 0.05, rings = 8 }) {
  const seg = lobes * 12;
  const pos = [];
  const uv = [];
  const index = [];
  for (let j = 0; j <= rings; j++) {
    const s = j / rings;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const dip = wave * Math.abs(Math.sin((lobes * th) / 2)) * (1 - s);
      const r = rb + (rt - rb) * s;
      pos.push(Math.cos(th) * r, yb + (yt - yb) * s - dip, Math.sin(th) * r);
      uv.push(i / seg, s);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return weldNormals(geo);
}

/** 沿着波浪底边的一条浅绿色镶边。 */
function trimGeometry({ rb, rt, yb, yt, lobes, wave = 0.05, h = 0.075, out = 0.02 }) {
  const seg = lobes * 12;
  const slope = (rb - rt) / (yt - yb);
  const pos = [];
  const index = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    const y0 = yb - wave * Math.abs(Math.sin((lobes * th) / 2)) - 0.005;
    const r0 = rb + out;
    const r1 = r0 - slope * h;
    pos.push(Math.cos(th) * r0, y0, Math.sin(th) * r0, Math.cos(th) * r1, y0 + h, Math.sin(th) * r1);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return weldNormals(geo);
}

/** 姜饼人：头、身、手、脚连成一个轮廓，挤出成一块饼干。 */
function gingerbreadGeometry(depth = 0.05) {
  const right = [
    [0, -0.3], [0.07, -0.3], [0.115, -0.285], [0.135, -0.25], [0.13, -0.19], [0.11, -0.11], [0.13, -0.07],
    [0.2, -0.05], [0.27, -0.03], [0.31, 0], [0.315, 0.045], [0.29, 0.085], [0.24, 0.09], [0.16, 0.075], [0.11, 0.08], [0.085, 0.11], [0.085, 0.145],
  ];
  for (let i = 0; i <= 10; i++) {
    const a = -1 + (i / 10) * (Math.PI / 2 + 1);
    right.push([Math.cos(a) * 0.12, 0.235 + Math.sin(a) * 0.12]);
  }
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  const shape = new THREE.Shape([...right, ...left].map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function createGingerbread(size = 0.5) {
  const g = new THREE.Group();
  const geo = gingerbreadGeometry();
  const rim = add(g, geo, mat('icing'), { outline: false });
  rim.scale.set(1.13, 1.1, 0.6);
  rim.position.z = -0.012;
  add(g, geo, mat('cookie'), { outline: false });
  const z = 0.045;
  const dot = new THREE.SphereGeometry(0.017, 10, 8);
  for (const [x, y] of [[-0.04, 0.265], [0.04, 0.265], [0, 0.06], [0, -0.03]]) add(g, dot, mat('icing'), { outline: false }).position.set(x, y, z);
  const smile = add(g, new THREE.TorusGeometry(0.045, 0.009, 6, 14, Math.PI), mat('icing'), { outline: false });
  smile.rotation.z = Math.PI;
  smile.position.set(0, 0.235, z);
  g.scale.setScalar(size);
  return g;
}

/** 拐杖糖：直的一段加一个钩，红白条纹。 */
function createCandyCane() {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([v3(0.03, -0.16, 0), v3(0.03, 0.08, 0), v3(0, 0.2, 0), v3(-0.08, 0.24, 0), v3(-0.155, 0.18, 0), v3(-0.16, 0.1, 0)]);
  add(g, new THREE.TubeGeometry(curve, 40, 0.045, 12, false), mat('cane'));
  const cap = new THREE.SphereGeometry(0.046, 12, 10);
  add(g, cap, mat('cane'), { outline: false }).position.set(0.03, -0.16, 0);
  add(g, cap, mat('cane'), { outline: false }).position.set(-0.16, 0.1, 0);
  return g;
}

/** 糖霜：盖在圆锥上半截的一层白，下沿像滴下来的奶油。 */
function icingGeometry(cone) {
  const seg = 72;
  const rings = 10;
  const pos = [];
  const index = [];
  for (let j = 0; j <= rings; j++) {
    const s = j / rings;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const low = 0.46 + 0.07 * Math.sin(5 * th + 1) + 0.05 * Math.sin(9 * th + 2.2);
      const s2 = cone.surface(low + (1 - low) * s, th);
      const lift = s === 0 ? 0 : s < 0.15 ? 0.044 : 0.035;
      pos.push(s2.pos.x + s2.normal.x * lift, s2.pos.y + s2.normal.y * lift, s2.pos.z + s2.normal.z * lift);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return weldNormals(geo);
}

/** 固定种子的随机数：每次构建出来的帽子都一样。 */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// —— 12 顶帽子（顺序与 assets/hats/xmas-01.png … xmas-12.png 一致） ——

/** 1 经典红帽 */
function hat1() {
  return santa().group;
}

/** 2 冬青红帽 */
function hat2() {
  const { group, cone } = santa();
  group.add(placeOn(cone, holly(1.2), 0.16, 6, 0.012));
  return group;
}

/** 3 铃铛条纹帽 */
function hat3() {
  const { group, cone } = santa({ coneMat: 'candy' });
  group.add(placeOn(cone, createBow({ size: 1.15 }), 0.12, 0, 0.17));
  const bell = createBell(0.19);
  bell.position.set(0, -0.03, 0.78);
  group.add(bell);
  return group;
}

/** 4 驯鹿角帽 */
function hat4() {
  const { group } = santa({
    pompom: false,
    shape: { r0: 0.46, r1: 0.03, power: 0.62, p1: [-0.05, 0.36, 0], p2: [0.08, 0.62, 0], p3: [0.34, 0.42, 0], fold: 0.06 },
  });
  for (const s of [-1, 1]) {
    const antler = createAntler(s);
    antler.position.set(0.28 * s, 0.16, 0.02);
    group.add(antler);
    const ear = createReindeerEar(s);
    ear.position.set(0.6 * s, 0.14, 0.22);
    ear.scale.setScalar(1.2);
    group.add(ear);
  }
  return group;
}

/** 5 雪花帽 */
function hat5() {
  const { group, cone } = santa();
  const flake = add(new THREE.Group(), snowflakeGeometry(0.17), mat('white'), { outline: false });
  group.add(placeOn(cone, flake, 0.36, 0, 0.014));
  const rnd = seeded(20251225);
  const dot = new THREE.SphereGeometry(0.024, 10, 8);
  for (let i = 0; i < 12; i++) {
    const t = 0.14 + rnd() * 0.62;
    const deg = -78 + rnd() * 156;
    group.add(placeOn(cone, add(new THREE.Group(), dot, mat('white'), { outline: false }), t, deg, 0.006));
  }
  return group;
}

/** 6 蝴蝶结绒球帽 */
function hat6() {
  const g = new THREE.Group();
  const dome = add(g, new THREE.SphereGeometry(0.47, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), mat('red'));
  dome.scale.y = 1.12;
  dome.position.y = -0.06;
  add(g, brimGeometry(), mat('white')).position.y = BRIM_Y;
  const bow = createBow({ size: 1.35 });
  bow.position.set(0, 0.47, 0.12);
  bow.rotation.x = -0.35;
  g.add(bow);
  for (const s of [-1, 1]) {
    add(g, pompomGeometry(0.21), mat('white')).position.set(0.64 * s, 0.3, 0.08);
    add(g, snowflakeGeometry(0.1, 0.02, 0.014), mat('red'), { outline: false }).position.set(0.64 * s, 0.3, 0.355);
  }
  return g;
}

/** 7 精灵帽 */
function hat7() {
  const { group, cone } = santa({ coneMat: 'elf', brim: false, pompom: false });
  const s = cone.surface(1, 0);
  const bell = createBell(0.13);
  bell.position.copy(s.pos).addScaledVector(s.tangent, 0.05);
  group.add(bell);
  group.add(createCrown());
  return group;
}

/** 8 绿结铃铛帽 */
function hat8() {
  const { group, cone } = santa();
  const bow = createBow({ size: 0.95, material: 'tree' });
  const bell = createBell(0.15);
  bell.position.set(0, -0.03, 0.11);
  bow.add(bell);
  group.add(placeOn(cone, bow, 0.15, 20, 0.06));
  return group;
}

/** 9 圣诞树帽 */
function hat9() {
  const g = new THREE.Group();
  add(g, brimGeometry(), mat('white')).position.y = BRIM_Y;
  const tiers = [
    { rb: 0.47, rt: 0.34, yb: -0.05, yt: 0.28, lobes: 7 },
    { rb: 0.37, rt: 0.22, yb: 0.2, yt: 0.55, lobes: 6 },
    { rb: 0.25, rt: 0.03, yb: 0.47, yt: 0.9, lobes: 5 },
  ];
  for (const t of tiers) {
    add(g, tierGeometry(t), mat('tree'));
    add(g, trimGeometry(t), mat('treeTrim'), { outline: false });
  }
  const ball = new THREE.SphereGeometry(0.056, 14, 10);
  for (const [tier, deg] of [[0, -42], [0, 38], [0, 105], [0, -110], [1, -16], [1, 22], [2, 0]]) {
    const t = tiers[tier];
    const th = THREE.MathUtils.degToRad(90 + deg);
    add(g, ball, mat('gold'), { outline: false }).position.set(Math.cos(th) * (t.rb + 0.035), t.yb + 0.03, Math.sin(th) * (t.rb + 0.035));
  }
  const star = add(g, starGeometry(0.24, 0.105, 0.06), mat('gold'), { outline: false });
  star.position.set(0.05, 1.03, 0);
  star.rotation.z = -0.22;
  scaleOutline(star, 0.02);
  return g;
}

/** 10 格纹蝴蝶结帽 */
function hat10() {
  const { group, cone } = santa({ pompom: false, shape: { r1: 0.05, p1: [-0.04, 0.46, 0], p2: [0.08, 0.76, 0], p3: [0.4, 0.56, 0], fold: 0.07 } });
  group.add(placeOn(cone, createBow({ size: 1.1, material: 'plaid' }), 0.12, 0, 0.07));
  for (const deg of [-96, 96]) group.add(placeOn(cone, add(new THREE.Group(), pompomGeometry(0.2), mat('white')), 0.5, deg, 0.1));
  return group;
}

/** 11 拐杖糖帽 */
function hat11() {
  const { group, cone } = santa({ coneMat: 'candy2' });
  const cane = createCandyCane();
  cane.scale.setScalar(1.25);
  group.add(placeOn(cone, cane, 0.1, -8, 0.09));
  group.add(placeOn(cone, holly(0.9), 0.1, 16, 0.05));
  return group;
}

/** 12 姜饼人帽 */
function hat12() {
  const { group, cone } = santa();
  add(group, icingGeometry(cone), mat('icing'));
  const rnd = seeded(1225);
  const sprinkle = new THREE.SphereGeometry(0.024, 10, 8);
  const colors = ['sprinkleRed', 'sprinkleGreen', 'sprinkleYellow', 'sprinklePink', 'sprinkleWhite'];
  for (let i = 0; i < 16; i++) {
    const s = add(new THREE.Group(), sprinkle, mat(colors[i % colors.length]), { outline: false });
    s.scale.set(1, 1.6, 1);
    group.add(placeOn(cone, s, 0.6 + rnd() * 0.36, -100 + rnd() * 200, 0.045, rnd() * Math.PI));
  }
  group.add(placeOn(cone, createBow({ size: 1.1, material: 'bowStripe' }), 0.12, 0, 0.07));
  group.add(placeOn(cone, createGingerbread(0.5), 0.14, 0, 0.19));
  return group;
}

const BUILDERS = [hat1, hat2, hat3, hat4, hat5, hat6, hat7, hat8, hat9, hat10, hat11, hat12];

/** 第 n 顶圣诞帽（1–12）的构建函数，给 outfit.js 的注册表用。 */
export function xmasHat(n) {
  const build = BUILDERS[n - 1];
  return () => {
    const g = build();
    g.scale.setScalar(HAT_SCALE);
    return g;
  };
}
