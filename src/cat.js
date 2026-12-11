// 球形猫：球体身体（参考图正面投影贴图）+ 立体耳朵 / 四肢 / 尾巴。
// 身体贴图在加载时烘焙：正面用参考图的猫脸，背面用同色系底色加虎斑条纹。
// 速度 0–10 时直立着走（四肢摆动），超过 10 整只猫像球一样滚动（耳朵、四肢、尾巴收进身体）。
// 角色（原版 / 妙脆角）共用同一套身体和运动，区别只在脸、毛色和耳朵，见下面的 LOOKS。
import * as THREE from 'three';
import { BALL_RADIUS } from './physics.js';

export const SRC_SCALE = 2; // 参考图先放大这么多倍再采样（表情覆盖层也用这个倍数）
const BODY_LIFT = 0.1; // 身体中心比碰撞球心高一点，让脚露在球体下面

// —— 走 / 滚 ——
export const ROLL_START = 13; // 水平速度超过它：开始滚（走路速度 12 不会超过它）
export const ROLL_STOP = 12.5; // 降到它以下：转回直立接着走（留一点余量，避免在阈值附近来回切换）
const RECOVER_TIME = 0.24; // 从滚动的姿态转回直立所用的秒数
const LEAN = 0.1; // 走的时候身体前倾的最大角度（弧度）
const TUCK_SCALE = 0.3; // 滚动时耳朵 / 四肢 / 尾巴缩到这么小（藏进身体里）
const TUCK_PULL = 0.55; // 同时向球心收

// —— 四肢的几何 ——
const LEG = { x: 0.5, y: -0.58, z: 0.42, splay: 0.2, reach: 0.515 }; // 腿根位置（x、z 是绝对值）、外八角度、腿根到脚底的距离
// 站着时脚底踩着的位置（相对球心）：腿根 + 外八之后的脚尖。待机动作里脚要一直踩在这个点上
const FOOT_X = LEG.x - LEG.reach * Math.sin(LEG.splay);
const FOOT_Y = BALL_RADIUS + BODY_LIFT + LEG.y - LEG.reach * Math.cos(LEG.splay);
const FOOT_Z = LEG.z;

// —— 装扮的"软"：帽檐贴着脑袋不动，越往上越滞后，摆起来像布做的 ——
const SWAY_K = 200; // 帽尖摆动的弹簧刚度（越大摆得越快）
const SWAY_C = 9; // 阻尼（越小晃得越久）
const SWAY_GAIN = 0.026; // 猫的加速度 → 帽尖偏移（加速度 10 时偏 0.26）
const SWAY_MAX = 0.36; // 帽尖最多偏多少（帽高按 1 算）

const STRIPES = [-0.85, -0.3, 0.25, 0.8]; // 条纹位置：从尾到头沿后背的弧度（0 = 正后方）
const STRIPE_HALF = 0.105; // 条纹半宽（弧度）
const EAR_COLOR = 0x95826a;
const INNER_EAR_COLOR = 0x6a5646;
const BUGLE_RIDGES = 12; // 妙脆角表面的棱数
const BUGLE_RIDGE = 0.06; // 棱的起伏（占半径的比例）

// 妙脆角原图里，圆头的圆心与半径（像素）：被妙脆角盖住的头顶按这个圆补全
const BUGLE_HEAD = { x: 206.5, y: 249, r: 137 };


function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('贴图加载失败'));
    img.src = url;
  });
}

function patchWeight(sx, sy, sz, patches) {
  const n = 0.1 * Math.sin(sx * 6.1 + 1.7) * Math.sin(sy * 5.3 + 0.4) + 0.05 * Math.sin(sz * 9 + sx * 4);
  let w = 0;
  for (const p of patches) {
    const l = Math.hypot(p[0], p[1], p[2]);
    const dot = (sx * p[0] + sy * p[1] + sz * p[2]) / l;
    const ang = Math.acos(Math.min(1, Math.max(-1, dot)));
    w = Math.max(w, smoothstep(p[3] + p[4], p[3] - p[4], ang + n));
  }
  return w;
}

/** 横跨后背的条纹：越靠身体两侧越细，只出现在背面（正面留给猫脸）。 */
function stripeWeight(sx, sy, sz) {
  const back = smoothstep(0.1, -0.3, sz);
  if (back <= 0) return 0;
  const phi = Math.atan2(sy, -sz) + 0.06 * Math.sin(sx * 6);
  const half = STRIPE_HALF * (1 - 0.55 * sx * sx);
  let w = 0;
  for (const c of STRIPES) {
    const d = Math.abs(phi - c);
    w = Math.max(w, 1 - smoothstep(half * 0.5, half * 1.4, d));
  }
  return w * back;
}

// —— 贴图源的预处理（在放大 SRC_SCALE 倍的 canvas 上做）——

// 原版：在贴图源上把嘴描深一点（超分后嘴线仍然很淡）
function drawMouth(ctx) {
  ctx.save();
  ctx.scale(SRC_SCALE, SRC_SCALE);
  ctx.strokeStyle = 'rgba(84, 60, 46, 0.85)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(249, 238);
  ctx.lineTo(249, 246);
  ctx.moveTo(249, 246);
  ctx.quadraticCurveTo(242, 254.5, 232, 255);
  ctx.moveTo(249, 246);
  ctx.quadraticCurveTo(256, 254.5, 266, 255);
  ctx.stroke();
  ctx.restore();
}

/**
 * 妙脆角：原图里猫头顶的妙脆角是贴在图上的，这里把它抹掉（耳朵由 3D 模型来做）。
 * 被它盖住的头顶用旁边的毛色一圈圈往里补；圆头之外的部分补成透明。
 */
function prepareBugleFace(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  // 1) 妙脆角（橙色）和它外面一圈发白的边
  const cover = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (d[i * 4] > 150 && d[i * 4] - d[i * 4 + 2] > 60) cover[i] = 1;
  }
  for (let pass = 0; pass < 4 * SRC_SCALE; pass++) {
    const add = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (cover[i]) continue;
        if ((x > 0 && cover[i - 1]) || (x < w - 1 && cover[i + 1]) || (y > 0 && cover[i - w]) || (y < h - 1 && cover[i + w])) add.push(i);
      }
    }
    for (const i of add) cover[i] = 1;
  }
  // 2) 圆头以内被盖住的部分：从边界往里填
  const cx = BUGLE_HEAD.x * SRC_SCALE;
  const cy = BUGLE_HEAD.y * SRC_SCALE;
  const r2 = (BUGLE_HEAD.r * SRC_SCALE) ** 2;
  const inside = (i) => {
    const dx = (i % w) - cx;
    const dy = ((i / w) | 0) - cy;
    return dx * dx + dy * dy <= r2;
  };
  const colored = new Uint8Array(n); // 已经有颜色的像素
  const queued = new Uint8Array(n); // 已经排进队列的像素（每个像素只排一次）
  const queue = [];
  const around = (i) => {
    const x = i % w;
    const out = [];
    if (x > 0) out.push(i - 1);
    if (x < w - 1) out.push(i + 1);
    if (i >= w) out.push(i - w);
    if (i < n - w) out.push(i + w);
    return out;
  };
  const enqueue = (i) => {
    if (queued[i] || !inside(i)) return;
    queued[i] = 1;
    queue.push(i);
  };
  for (let i = 0; i < n; i++) {
    if (!cover[i]) {
      colored[i] = 1;
    } else if (inside(i)) {
      // 紧挨着没被盖住的像素：填色的起点
      const x = i % w;
      const y = (i / w) | 0;
      const open = (x > 0 && !cover[i - 1]) || (x < w - 1 && !cover[i + 1]) || (y > 0 && !cover[i - w]) || (y < h - 1 && !cover[i + w]);
      if (open) enqueue(i);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    let r = 0;
    let g = 0;
    let b = 0;
    let c = 0;
    for (const j of around(i)) {
      if (!colored[j]) continue;
      r += d[j * 4];
      g += d[j * 4 + 1];
      b += d[j * 4 + 2];
      c++;
    }
    if (!c) continue;
    d[i * 4] = r / c;
    d[i * 4 + 1] = g / c;
    d[i * 4 + 2] = b / c;
    d[i * 4 + 3] = 255;
    colored[i] = 1;
    for (const j of around(i)) enqueue(j);
  }
  // 3) 圆头之外被盖住的部分：透明
  for (let i = 0; i < n; i++) if (!colored[i]) d[i * 4 + 3] = 0;
  ctx.putImageData(img, 0, 0);
}

// —— 角色外观 ——
// 身体和运动完全一样，区别只在脸（贴图源、投影位置）、毛色和耳朵。
//   face     球面上的点 (x, y) 对应贴图源里 (cx + x·k, cy − y·k) 像素
//   fade     靠近轮廓时贴图淡出到底色的范围（按球面点的 z 分量），避免正面与背面在轮廓线上出现接缝
//   bright   灯光下贴图会偏暗，整体提亮到这个倍数
//   body / patch / stripe   身体底色、头顶与后背的斑块色、后背的虎斑条纹色（RGB 0–255）
//   patches  背面斑块：[方向 x, y, z, 角半径, 边缘柔度]
//   outline  描边颜色
//   ears     'cat' 原版的猫耳，'bugle' 妙脆角
//   prepare  贴图源预处理（放大 SRC_SCALE 倍之后调用）
const LOOKS = {
  classic: {
    face: { cx: 248, cy: 192, k: 148 },
    fade: [0.02, 0.32],
    bright: 1.28,
    body: [184, 163, 140],
    patch: [168, 146, 120],
    stripe: [142, 119, 97],
    patches: [
      [0.0, 0.78, -0.62, 0.95, 0.3],
      [-0.78, 0.2, -0.6, 0.46, 0.2],
      [0.6, -0.2, -0.78, 0.4, 0.2],
    ],
    outline: 0x5a4636,
    ears: 'cat',
    prepare: drawMouth,
  },
  bugle: {
    face: { cx: 207, cy: 245, k: 136 },
    // 参考图的头顶就是轮廓线，边缘那一圈深色被球面拉长后像拖影：让它早点淡出到底色
    fade: [0.1, 0.46],
    bright: 1.2,
    body: [240, 234, 228], // 白色的身体
    patch: [150, 132, 104], // 头顶和后背的灰褐色
    stripe: [128, 112, 86],
    patches: [
      [0.0, 0.62, -0.78, 1.2, 0.35],
      [-0.8, 0.42, -0.42, 0.5, 0.25],
      [0.8, 0.42, -0.42, 0.5, 0.25],
    ],
    outline: 0x4a3b2e,
    ears: 'bugle',
    prepare: prepareBugleFace,
  },
};

const DEFAULT_LOOK = 'classic';
const ACT_KEYS = ['lean', 'squash', 'lift', 'earFlat', 'paws']; // 待机姿势里猫自己摆出来的量

/** 网页里可以切换的角色（顺序即界面上的顺序）。 */
export const CHARACTERS = [
  { id: 'classic', name: '原版' },
  { id: 'bugle', name: '妙脆角' },
];

/** 把参考图投影到球面，生成整圈贴图（等距柱状投影，2048×1024）。 */
export function bakeBodyTexture(img, id = DEFAULT_LOOK) {
  const look = LOOKS[id] || LOOKS[DEFAULT_LOOK];
  const sw = img.width * SRC_SCALE;
  const sh = img.height * SRC_SCALE;
  const src = document.createElement('canvas');
  src.width = sw;
  src.height = sh;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(img, 0, 0, sw, sh);
  look.prepare(sctx, sw, sh);
  const sd = sctx.getImageData(0, 0, sw, sh).data;

  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const out = ctx.createImageData(W, H);
  const od = out.data;

  const sinT = new Float32Array(H);
  const cosT = new Float32Array(H);
  for (let j = 0; j < H; j++) {
    const th = ((j + 0.5) / H) * Math.PI;
    sinT[j] = Math.sin(th);
    cosT[j] = Math.cos(th);
  }
  const sinP = new Float32Array(W);
  const cosP = new Float32Array(W);
  for (let i = 0; i < W; i++) {
    const ph = ((i + 0.5) / W) * Math.PI * 2;
    sinP[i] = Math.sin(ph);
    cosP[i] = Math.cos(ph);
  }

  let o = 0;
  for (let j = 0; j < H; j++) {
    const sy = cosT[j];
    const st = sinT[j];
    for (let i = 0; i < W; i++) {
      // three.js 球体 UV：u=0.25 对应 +Z（正面），行 0 对应球顶
      const sx = -cosP[i] * st;
      const sz = sinP[i] * st;
      let r = look.body[0];
      let g = look.body[1];
      let b = look.body[2];
      const pw = patchWeight(sx, sy, sz, look.patches);
      if (pw > 0) {
        r += (look.patch[0] - r) * pw;
        g += (look.patch[1] - g) * pw;
        b += (look.patch[2] - b) * pw;
      }
      const stripe = stripeWeight(sx, sy, sz);
      if (stripe > 0) {
        r += (look.stripe[0] - r) * stripe;
        g += (look.stripe[1] - g) * stripe;
        b += (look.stripe[2] - b) * stripe;
      }
      if (sz > 0) {
        const u = (look.face.cx + sx * look.face.k) * SRC_SCALE;
        const v = (look.face.cy - sy * look.face.k) * SRC_SCALE;
        if (u >= 0 && u < sw - 1 && v >= 0 && v < sh - 1) {
          const x0 = u | 0;
          const y0 = v | 0;
          const fx = u - x0;
          const fy = v - y0;
          const p = (y0 * sw + x0) * 4;
          const q = p + sw * 4; // 下一行的同一个像素
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          const a = (sd[p + 3] * w00 + sd[p + 7] * w10 + sd[q + 3] * w01 + sd[q + 7] * w11) / 255;
          const fr = sd[p] * w00 + sd[p + 4] * w10 + sd[q] * w01 + sd[q + 4] * w11;
          const fg = sd[p + 1] * w00 + sd[p + 5] * w10 + sd[q + 1] * w01 + sd[q + 5] * w11;
          const fb = sd[p + 2] * w00 + sd[p + 6] * w10 + sd[q + 2] * w01 + sd[q + 6] * w11;
          // 靠近轮廓处淡出到底色，避免正面与背面在轮廓线上出现接缝
          const k = a * smoothstep(look.fade[0], look.fade[1], sz);
          r += (fr - r) * k;
          g += (fg - g) * k;
          b += (fb - b) * k;
        }
      }
      od[o++] = r;
      od[o++] = g;
      od[o++] = b;
      od[o++] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  // 预处理过的参考图和外观参数留给表情覆盖层（src/face.js）用
  tex.userData.source = src;
  tex.userData.look = look;
  return tex;
}

export async function loadCatFace(url) {
  return loadImage(url);
}

function srgb(rgb) {
  return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

const _y = new THREE.Vector3(0, 1, 0);
const _x = new THREE.Vector3(1, 0, 0);
const _z = new THREE.Vector3(0, 0, 1);
const _axis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _lq = new THREE.Quaternion();
const _tq = new THREE.Quaternion();
const _d = new THREE.Quaternion();
const _mw = new THREE.Matrix4();
const _ml = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
const _rotT = new THREE.Matrix4();
const _shear = new THREE.Matrix4();
const _c = new THREE.Vector3();
const _v = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);
const _qi = new THREE.Quaternion();

/** 从 from 转到 to，t 可以大于 1（过冲）；three 自带的 slerp 会把 t 截断在 [0, 1]。 */
function slerpTo(out, from, to, t) {
  _d.copy(from).invert().premultiply(to); // to · from⁻¹
  if (_d.w < 0) _d.set(-_d.x, -_d.y, -_d.z, -_d.w); // 走最短的那一侧
  const sin = Math.hypot(_d.x, _d.y, _d.z);
  if (sin < 1e-7) {
    out.copy(to);
    return;
  }
  _axis.set(_d.x / sin, _d.y / sin, _d.z / sin);
  out.setFromAxisAngle(_axis, 2 * Math.atan2(sin, _d.w) * t).multiply(from);
}

// —— 妙脆角耳朵 ——

/** 带棱的圆锥：沿长度方向 BUGLE_RIDGES 条棱，棱峰落在 u = m / BUGLE_RIDGES。 */
function createBugleGeometry() {
  const SEG = 96;
  const profile = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.34, 0.0),
    new THREE.Vector2(0.37, 0.05),
    new THREE.Vector2(0.35, 0.16),
    new THREE.Vector2(0.29, 0.36),
    new THREE.Vector2(0.2, 0.58),
    new THREE.Vector2(0.11, 0.78),
    new THREE.Vector2(0.045, 0.9),
    new THREE.Vector2(0.0, 0.95),
  ]).getPoints(28);
  const rings = profile.length;
  const count = (SEG + 1) * rings;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const at = (i, j) => (i * rings + j) * 3;
  for (let i = 0; i <= SEG; i++) {
    const th = (i / SEG) * Math.PI * 2;
    const ridge = 1 + BUGLE_RIDGE * Math.cos(BUGLE_RIDGES * th);
    for (let j = 0; j < rings; j++) {
      const r = Math.max(0, profile[j].x) * ridge;
      const k = at(i, j);
      pos[k] = r * Math.cos(th);
      pos[k + 1] = profile[j].y;
      pos[k + 2] = r * Math.sin(th);
      uv[(i * rings + j) * 2] = i / SEG;
      uv[(i * rings + j) * 2 + 1] = j / (rings - 1);
    }
  }
  // 法线：沿剖面和绕轴两个方向做差分；绕轴方向首尾相接，接缝两侧的法线一致
  for (let i = 0; i <= SEG; i++) {
    const i0 = (i - 1 + SEG) % SEG;
    const i1 = (i + 1) % SEG;
    for (let j = 0; j < rings; j++) {
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(rings - 1, j + 1);
      const a = at(i, j1);
      const b = at(i, j0);
      const c = at(i1, j);
      const d = at(i0, j);
      const ax = pos[a] - pos[b]; // 剖面方向
      const ay = pos[a + 1] - pos[b + 1];
      const az = pos[a + 2] - pos[b + 2];
      const bx = pos[c] - pos[d]; // 绕轴方向
      const by = pos[c + 1] - pos[d + 1];
      const bz = pos[c + 2] - pos[d + 2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz);
      const k = at(i, j);
      if (len < 1e-9) {
        // 尖和底心：绕轴方向没有长度
        nx = 0;
        ny = j === 0 ? -1 : 1;
        nz = 0;
      } else {
        nx /= len;
        ny /= len;
        nz /= len;
      }
      nor[k] = nx;
      nor[k + 1] = ny;
      nor[k + 2] = nz;
    }
  }
  const index = [];
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < rings - 1; j++) {
      const A = i * rings + j;
      const B = (i + 1) * rings + j;
      const C = (i + 1) * rings + j + 1;
      const D = i * rings + j + 1;
      index.push(A, C, B, A, D, C);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/** 妙脆角贴图：底深尖亮的橙色渐变，棱峰有高光、棱间有暗槽，再加一点烘焙斑点。u 绕一圈，v 从底到尖。 */
function createBugleTexture() {
  const S = 288; // 一条棱正好 24 像素
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, S, 0, 0); // 画布底部 = 底，顶部 = 尖
  g.addColorStop(0, '#dc8a12');
  g.addColorStop(0.5, '#f2a51c');
  g.addColorStop(1, '#fbc23e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // 棱：亮线在棱峰（u = m / BUGLE_RIDGES），暗槽在两条棱之间
  const period = S / BUGLE_RIDGES;
  const band = document.createElement('canvas');
  band.width = period;
  band.height = 1;
  const bctx = band.getContext('2d');
  const bg = bctx.createLinearGradient(0, 0, period, 0);
  bg.addColorStop(0, 'rgba(255, 232, 150, 0.35)');
  bg.addColorStop(0.2, 'rgba(255, 232, 150, 0)');
  bg.addColorStop(0.36, 'rgba(150, 78, 6, 0)');
  bg.addColorStop(0.5, 'rgba(150, 78, 6, 0.38)');
  bg.addColorStop(0.64, 'rgba(150, 78, 6, 0)');
  bg.addColorStop(0.8, 'rgba(255, 232, 150, 0)');
  bg.addColorStop(1, 'rgba(255, 232, 150, 0.35)');
  bctx.fillStyle = bg;
  bctx.fillRect(0, 0, period, 1);
  ctx.fillStyle = ctx.createPattern(band, 'repeat');
  ctx.fillRect(0, 0, S, S);
  // 斑点：固定种子，每次构建出来的都一样
  let seed = 20251211;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let n = 0; n < 90; n++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 1.5 + rnd() * 3.5;
    const alpha = 0.12 + rnd() * 0.16;
    ctx.fillStyle = rnd() < 0.6 ? `rgba(176, 96, 10, ${alpha})` : `rgba(255, 226, 150, ${alpha})`;
    for (const dx of [-S, 0, S]) {
      ctx.beginPath();
      ctx.arc(x + dx, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export class Cat {
  /**
   * @param {THREE.Texture} bodyTexture bakeBodyTexture 烘焙出来的身体贴图
   * @param {string} [id] 角色 id（见 CHARACTERS），默认原版
   */
  constructor(bodyTexture, id = DEFAULT_LOOK) {
    const look = LOOKS[id] || LOOKS[DEFAULT_LOOK];
    this.id = LOOKS[id] ? id : DEFAULT_LOOK;
    this.root = new THREE.Group(); // 位于碰撞球心，随朝向转动
    this.root.rotation.order = 'YXZ';
    // 装扮的挂点：位置在头顶，朝向只跟猫的朝向和走路时的前倾走（不跟着球滚）
    this.wear = new THREE.Group();
    // 软的那一层：跟着身体一起压扁 / 拉长，帽尖滞后摆动；滚动时和耳朵、四肢一起收起来
    this.wearSoft = new THREE.Group();
    this.wearSoft.matrixAutoUpdate = false;
    this.wear.add(this.wearSoft);
    this.outfit = null;
    this.wearLean = 0;
    this.swayX = 0; // 帽尖往猫的左侧（+X）/ 右侧偏多少
    this.swayZ = 0; // 帽尖往猫的前方（+Z）/ 后方偏多少
    this.swayXV = 0;
    this.swayZV = 0;
    this.pvx = 0; // 上一帧的水平速度，用来算加速度
    this.pvz = 0;
    this.hasPrevV = false;
    this.pop = 1; // 换装时弹一下：1 = 正常大小
    this.popV = 0;
    this.deformWorld = new THREE.Matrix4(); // 形变（世界空间），用来算头顶被压到哪
    this.deformShift = new THREE.Vector3();
    this.deform = new THREE.Group(); // 挤压 / 拉伸，矩阵手动写入
    this.deform.matrixAutoUpdate = false;
    this.root.add(this.deform);
    this.model = new THREE.Group();
    this.model.position.y = BODY_LIFT;
    this.deform.add(this.model);

    const fur = new THREE.MeshStandardMaterial({ color: srgb(look.body).multiplyScalar(look.bright), roughness: 0.95, metalness: 0 });
    const outlineMat = new THREE.MeshBasicMaterial({ color: look.outline, side: THREE.BackSide });
    const addOutline = (mesh, sx, sy, sz) => {
      const o = new THREE.Mesh(mesh.geometry, outlineMat);
      o.scale.set(sx, sy, sz);
      mesh.add(o);
    };
    const mesh = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      return m;
    };

    // —— 身体：圆润的球，贴图里是猫脸 ——
    const body = mesh(
      new THREE.SphereGeometry(1, 72, 48),
      new THREE.MeshStandardMaterial({ map: bodyTexture, color: new THREE.Color(look.bright, look.bright, look.bright), roughness: 0.95, metalness: 0 }),
    );
    addOutline(body, 1.024, 1.024, 1.024);
    this.model.add(body);

    this.ears = [];
    if (look.ears === 'bugle') {
      // —— 妙脆角耳朵：两只带棱的橙色圆锥，斜插在头顶两侧 ——
      const bugleGeo = createBugleGeometry();
      const bugleMat = new THREE.MeshStandardMaterial({ map: createBugleTexture(), roughness: 0.7, metalness: 0 });
      for (const side of [-1, 1]) {
        const g = new THREE.Group();
        // 底部埋进头顶（整个底圈都在球面以内），露出来的部分约 0.75 个头半径
        g.position.set(0.6 * side, 0.8, 0.15).normalize().multiplyScalar(0.8);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.7 * side, 0.71, 0.12).normalize());
        const ear = mesh(bugleGeo, bugleMat);
        ear.scale.set(1, 1, 0.9);
        addOutline(ear, 1.08, 1.035, 1.08);
        g.add(ear);
        g.userData.base = g.position.clone();
        this.model.add(g);
        this.ears.push(g);
      }
    } else {
      // —— 耳朵：圆角锥形，压扁后斜插在头顶两侧 ——
      const earMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(EAR_COLOR).multiplyScalar(look.bright), roughness: 0.95, metalness: 0 });
      const innerEarMat = new THREE.MeshStandardMaterial({ color: INNER_EAR_COLOR, roughness: 0.95, metalness: 0 });
      const earProfile = new THREE.SplineCurve([
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.27, 0.0),
        new THREE.Vector2(0.34, 0.09),
        new THREE.Vector2(0.29, 0.24),
        new THREE.Vector2(0.19, 0.42),
        new THREE.Vector2(0.09, 0.56),
        new THREE.Vector2(0.0, 0.62),
      ]).getPoints(18);
      const earGeo = new THREE.LatheGeometry(earProfile, 28);
      for (const side of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(0.62 * side, 0.76, 0.14).normalize().multiplyScalar(0.84);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.52 * side, 0.85, 0.1).normalize());
        const ear = mesh(earGeo, earMat);
        ear.scale.set(1, 1, 0.62);
        addOutline(ear, 1.13, 1.06, 1.13);
        const inner = mesh(earGeo, innerEarMat);
        inner.scale.set(0.6, 0.68, 0.42);
        inner.position.set(0, 0.05, 0.11);
        g.add(ear, inner);
        g.userData.base = g.position.clone();
        this.model.add(g);
        this.ears.push(g);
      }
    }
    for (const g of this.ears) {
      g.userData.baseQuat = g.quaternion.clone();
      if (look.ears === 'cat') {
        // 飞机耳：耳朵向外、向后压平（待机动作时用）
        const side = g.userData.base.x < 0 ? -1 : 1;
        g.userData.flatQuat = new THREE.Quaternion().setFromUnitVectors(_y, new THREE.Vector3(0.94 * side, 0.3, -0.12).normalize());
      }
    }

    // —— 四肢：短粗的胶囊，脚底刚好贴地 ——
    const limbGeo = new THREE.CapsuleGeometry(0.215, 0.26, 8, 18);
    this.limbs = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x * LEG.x, LEG.y, z * LEG.z);
      const leg = mesh(limbGeo, fur);
      leg.position.y = -0.17;
      addOutline(leg, 1.15, 1.05, 1.15);
      pivot.add(leg);
      this.model.add(pivot);
      this.limbs.push({ pivot, x, z, baseSplay: -x * LEG.splay });
    }

    // —— 尾巴：从后腰伸出一小段上翘的圆尾巴 ——
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.02, -0.37),
      new THREE.Vector3(0.04, 0.16, -0.66),
      new THREE.Vector3(0.16, 0.46, -0.8),
      new THREE.Vector3(0.3, 0.74, -0.74),
    ]);
    this.tail = new THREE.Group();
    this.tail.position.set(0, -0.3, -0.75);
    const tailMesh = mesh(new THREE.TubeGeometry(tailCurve, 28, 0.105, 14, false), fur);
    const tailOutline = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 28, 0.14, 14, false), outlineMat);
    const tip = mesh(new THREE.SphereGeometry(0.105, 16, 12), fur);
    tip.position.set(0.3, 0.74, -0.74);
    const tipOutline = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), outlineMat);
    tipOutline.position.copy(tip.position);
    this.tail.add(tailMesh, tailOutline, tip, tipOutline);
    this.model.add(this.tail);

    // 形变状态：沿 axis（世界空间法线）方向压扁 s（>0 压扁，<0 拉长），由弹簧拉回 0
    this.axis = new THREE.Vector3(0, 1, 0);
    this.s = 0;
    this.sv = 0;
    this.phase = 0;
    this.air = 0;
    // 朝向状态：q 是 root 的世界朝向，滚动时不断左乘"绕世界轴转一小段"的旋转
    this.q = new THREE.Quaternion();
    this.facing = 0; // 移动方向：走的时候面朝它，从滚动转回来时也朝向它
    this.rolling = false;
    this.recover = 1; // 回正进度：1 = 已直立
    this.from = new THREE.Quaternion(); // 开始回正时的姿态
    this.tuck = 0; // 0 = 耳朵四肢展开，1 = 完全收进身体
    this.tuckV = 0;
    // —— 待机动作：外部每帧用 setAct 写入姿势，这里负责摆出来；不玩动作时把姿势收回到 0 ——
    this.act = null;
    this.actCur = { lean: 0, squash: 0, lift: 0, earFlat: 0, paws: 0 };
    this.earFall = null; // 正在掉落的耳朵（妙脆角跳起来摇头时）
    this.earGrow = 1; // 耳朵恢复时的弹出：1 = 正常大小
    this.earGrowV = 0;
    this.groundY = 0; // 球正下方的地面高度（掉落的耳朵落在这一层）
    this.baseX = 0; // 球心在地面上的位置（不含待机动作的偏移）
    this.baseZ = 0;
    this.applyTuck();
    this.applyDeform();
    this.applyWear();
  }

  /** 待机动作的姿势：{ lean, squash, lift, earFlat, paws }（见 src/idle.js）；传 null 表示不玩动作了。 */
  setAct(pose) {
    this.act = pose || null;
  }

  /** 让两只耳朵脱离头部掉下去（妙脆角跳起来摇头时）：向外抛、往下掉，落地前缩小到消失。 */
  dropEars() {
    if (this.earFall || !this.ears.length) return;
    this.model.updateWorldMatrix(true, false);
    _tq.setFromAxisAngle(_y, this.facing);
    const items = this.ears.map((g) => {
      g.updateMatrix();
      _mw.multiplyMatrices(this.model.matrixWorld, g.matrix);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      _mw.decompose(pos, quat, scl);
      const side = g.userData.base.x < 0 ? -1 : 1;
      return {
        g,
        pos,
        quat,
        scale: scl.x,
        vel: new THREE.Vector3(side * 1.2, 1.0, 0.4).applyQuaternion(_tq), // 往外、稍微往上抛，然后掉下去
        axis: new THREE.Vector3(side * 0.4, 0.2, 1).normalize(),
        spin: 8 * side,
      };
    });
    this.earFall = { t: 0, items };
  }

  /** 耳朵长回来（整套动作结束时）：弹一下。 */
  restoreEars() {
    if (!this.earFall) return;
    this.earFall = null;
    for (const g of this.ears) {
      g.visible = true;
      g.quaternion.copy(g.userData.baseQuat);
    }
    this.earGrow = 0.3;
    this.earGrowV = 0;
  }

  /** 清掉待机动作的全部状态：姿势归零，耳朵回到头上。 */
  clearAct() {
    this.act = null;
    for (const k of Object.keys(this.actCur)) this.actCur[k] = 0;
    this.earFall = null;
    this.earGrow = 1;
    this.earGrowV = 0;
    for (const g of this.ears) {
      g.visible = true;
      g.quaternion.copy(g.userData.baseQuat);
      g.scale.setScalar(1);
      g.position.copy(g.userData.base);
    }
  }

  /** 掉落的耳朵：在世界坐标里做抛物运动和翻滚，再换算回头部坐标（耳朵始终挂在 model 下面）。 */
  updateEarFall(dt) {
    const f = this.earFall;
    f.t += dt;
    const ground = this.groundY + 0.1;
    this.model.updateWorldMatrix(true, false);
    _mw.copy(this.model.matrixWorld).invert();
    for (const it of f.items) {
      it.vel.y -= 9.5 * dt;
      it.pos.addScaledVector(it.vel, dt);
      if (it.pos.y < ground) {
        it.pos.y = ground;
        it.vel.y = Math.abs(it.vel.y) * 0.25;
        it.vel.x *= 0.6;
        it.vel.z *= 0.6;
        it.spin *= 0.5;
      }
      _dq.setFromAxisAngle(it.axis, it.spin * dt);
      it.quat.premultiply(_dq);
      const k = 1 - smoothstep(0.15, 0.6, f.t); // 落地前缩小到消失
      _v.setScalar(it.scale * Math.max(0.02, k));
      _ml.compose(it.pos, it.quat, _v).premultiply(_mw).decompose(it.g.position, it.g.quaternion, it.g.scale);
      it.g.visible = k > 0.02;
    }
  }

  /** 穿上 / 脱下装扮（obj 为 null 就是脱下）。衣服挂在 this.wearSoft 上。 */
  setOutfit(obj) {
    if (this.outfit) this.wearSoft.remove(this.outfit);
    this.outfit = obj || null;
    if (this.outfit) this.wearSoft.add(this.outfit);
    this.pop = 0.6;
    this.popV = 0;
    this.applyWear();
  }

  /** 摆放装扮挂点：位置在（直立时的）头顶，朝向跟着猫的朝向；软的那一层单独算矩阵。 */
  applyWear() {
    // 先按"直立 + 前倾"算出头顶在哪，再套上形变（落地压扁时帽子跟着降下去）
    _tq.setFromAxisAngle(_y, this.facing).multiply(_lq.setFromAxisAngle(_x, this.wearLean));
    if (this.actCur.lean) _tq.multiply(_lq.setFromAxisAngle(_z, -this.actCur.lean)); // 待机动作：左右摇
    _v.set(0, (1 + this.model.position.y) * (1 + (TUCK_PULL - 1) * Math.max(0, this.tuck)), 0)
      .applyQuaternion(_tq)
      .applyMatrix4(this.deformWorld)
      .add(this.deformShift);
    this.wear.position.copy(this.root.position).add(_v);
    this.wear.quaternion.copy(_tq);
    // 滚动时和耳朵、四肢一起收进身体：缩到没有，并且不显示；转回直立时带一点过冲弹出来
    this.wear.scale.setScalar(this.pop * Math.max(0, 1 - this.tuck));
    this.wearSoft.visible = this.tuck < 0.97;
    // 软：先把帽尖"剪"到滞后的位置（帽檐不动，越往上偏得越多），再跟着身体一起压扁 / 拉长
    _rot.makeRotationFromQuaternion(_tq);
    _rotT.copy(_rot).transpose();
    _ml.multiplyMatrices(_rotT, this.deformWorld).multiply(_rot);
    _shear.set(1, this.swayX, 0, 0, 0, 1, 0, 0, 0, this.swayZ, 1, 0, 0, 0, 0, 1);
    this.wearSoft.matrix.multiplyMatrices(_ml, _shear);
    this.wearSoft.matrixWorldNeedsUpdate = true;
  }

  /** 回到初始的直立姿态（面朝 +Z）。 */
  reset() {
    this.q.identity();
    this.facing = 0;
    this.rolling = false;
    this.recover = 1;
    this.tuck = 0;
    this.tuckV = 0;
    this.s = 0;
    this.sv = 0;
    this.phase = 0;
    this.air = 0;
    this.root.quaternion.copy(this.q);
    this.wearLean = 0;
    this.swayX = 0;
    this.swayZ = 0;
    this.swayXV = 0;
    this.swayZV = 0;
    this.hasPrevV = false;
    this.clearAct();
    this.applyTuck();
    this.applyDeform();
    this.applyWear();
  }

  setFacing(yaw) {
    this.facing = yaw;
  }

  /** 把另一只猫的姿态原样搬过来：切换角色时，走 / 滚 / 挤压的状态保持连续。 */
  copyState(other) {
    this.q.copy(other.q);
    this.facing = other.facing;
    this.rolling = other.rolling;
    this.recover = other.recover;
    this.from.copy(other.from);
    this.tuck = other.tuck;
    this.tuckV = other.tuckV;
    this.s = other.s;
    this.sv = other.sv;
    this.phase = other.phase;
    this.air = other.air;
    this.axis.copy(other.axis);
    this.wearLean = other.wearLean;
    this.swayX = other.swayX;
    this.swayZ = other.swayZ;
    this.swayXV = other.swayXV;
    this.swayZV = other.swayZV;
    this.pvx = other.pvx;
    this.pvz = other.pvz;
    this.hasPrevV = other.hasPrevV;
    this.pop = other.pop;
    this.popV = other.popV;
    this.clearAct(); // 待机动作不跨角色：换角色时从头来
    this.root.quaternion.copy(this.q);
    this.applyTuck();
    this.applyDeform();
    this.applyWear();
  }

  /** 以世界空间法线 (nx, ny, nz) 为轴做一次挤压（起跳 / 落地 / 撞墙）。 */
  squash(nx, ny, nz, amount) {
    this.axis.set(nx, ny, nz).normalize();
    this.s = amount;
    this.sv = 0;
  }

  /** 按当前的收起程度摆放耳朵 / 四肢 / 尾巴（tuck = 1 时全部缩进身体里）。 */
  applyTuck() {
    const sc = 1 + (TUCK_SCALE - 1) * this.tuck;
    const pull = 1 + (TUCK_PULL - 1) * this.tuck;
    this.model.position.y = BODY_LIFT * (1 - this.tuck);
    for (const g of this.ears) {
      g.scale.setScalar(sc * this.earGrow);
      g.position.copy(g.userData.base).multiplyScalar(pull);
    }
    for (const l of this.limbs) {
      l.pivot.scale.setScalar(sc);
      l.pivot.position.set(l.x * LEG.x * pull, LEG.y * pull, l.z * LEG.z * pull);
    }
    this.tail.scale.setScalar(sc);
    this.tail.position.set(0, -0.3 * pull, -0.75 * pull);
  }

  applyDeform() {
    const n = this.axis; // 世界空间法线
    const a = 1 - this.s;
    const b = 1 / Math.sqrt(Math.max(0.3, a)); // 垂直方向放大，保持体积
    // 垂直于 n 的两个方向：u 尽量朝上，w = n × u
    let ux = -n.y * n.x;
    let uy = 1 - n.y * n.y;
    let uz = -n.y * n.z;
    const ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-5) {
      ux = 1;
      uy = 0;
      uz = 0;
    } else {
      ux /= ul;
      uy /= ul;
      uz /= ul;
    }
    const wx = n.y * uz - n.z * uy;
    const wy = n.z * ux - n.x * uz;
    const wz = n.x * uy - n.y * ux;
    // 水平撞击时不在竖直方向鼓出，避免身体陷进地面
    const bu = 1 + (b - 1) * Math.abs(n.y);
    const bw = b;
    const e = _mw.elements; // 列主序，先在世界空间里写出形变 M
    e[0] = a * n.x * n.x + bu * ux * ux + bw * wx * wx;
    e[1] = a * n.y * n.x + bu * uy * ux + bw * wy * wx;
    e[2] = a * n.z * n.x + bu * uz * ux + bw * wz * wx;
    e[4] = e[1];
    e[5] = a * n.y * n.y + bu * uy * uy + bw * wy * wy;
    e[6] = a * n.z * n.y + bu * uz * uy + bw * wz * wy;
    e[8] = e[2];
    e[9] = e[6];
    e[10] = a * n.z * n.z + bu * uz * uz + bw * wz * wz;
    e[12] = 0;
    e[13] = 0;
    e[14] = 0;
    e[15] = 1;
    // 以接触点 c = −n（球半径为 1）为锚点：p' = M(p − c) + c
    const cx = -n.x;
    const cy = -n.y;
    const cz = -n.z;
    _c.set(cx - (e[0] * cx + e[4] * cy + e[8] * cz), cy - (e[1] * cx + e[5] * cy + e[9] * cz), cz - (e[2] * cx + e[6] * cy + e[10] * cz));
    // root 自己在滚，所以再换算到 root 的局部坐标：M_l = Rᵀ M R，t_l = Rᵀ t
    this.deformWorld.copy(_mw);
    this.deformShift.copy(_c);
    _rot.makeRotationFromQuaternion(this.root.quaternion);
    _rotT.copy(_rot).transpose();
    _ml.multiplyMatrices(_rotT, _mw).multiply(_rot);
    this.deform.matrix.copy(_ml).setPosition(_c.applyMatrix4(_rotT));
    this.deform.matrixWorldNeedsUpdate = true;
  }

  /**
   * @param {{vx:number, vz:number, grounded:boolean, time:number, roll?:boolean}} state 水平速度（世界坐标）、是否落地、累计时间；
   *   roll 为真时（再按一次方向键）立刻开始滚，不看速度；不传就只按速度判断
   */
  update(dt, { vx, vz, grounded, time, roll }) {
    // —— 待机动作：把外部写入的姿势抄进来；不玩动作时在约 0.15 秒内收回到 0 ——
    const cur = this.actCur;
    if (this.act) {
      cur.lean = this.act.lean || 0;
      cur.squash = this.act.squash || 0;
      cur.lift = this.act.lift || 0;
      cur.earFlat = this.act.earFlat || 0;
      cur.paws = this.act.paws || 0;
    } else {
      const k = Math.exp(-dt * 16);
      for (const key of ACT_KEYS) {
        cur[key] *= k;
        if (Math.abs(cur[key]) < 1e-5) cur[key] = 0; // 收到 0 为止，免得一直挂着一点点
      }
    }

    // —— 走 / 滚：水平速度超过 ROLL_START（或 roll 为真）整只猫像球一样滚，绕"上 × 速度方向"的轴转过 路程 / 半径 ——
    const speedH = Math.hypot(vx, vz);
    if (!this.rolling && (roll || speedH > ROLL_START)) {
      this.rolling = true;
    } else if (this.rolling && !roll && speedH < ROLL_STOP) {
      this.rolling = false;
      this.recover = 0;
      this.from.copy(this.q);
    }
    if (this.rolling) {
      if (speedH > 1e-6) {
        _axis.set(vz / speedH, 0, -vx / speedH);
        _dq.setFromAxisAngle(_axis, (speedH * dt) / BALL_RADIUS);
        this.q.premultiply(_dq).normalize();
      }
    } else {
      // 走：直立、面朝移动方向，身体略微前倾；从滚动转回来时用一小段时间转正（略微过冲，像不倒翁一样晃一下）
      const lean = LEAN * Math.min(1, speedH / ROLL_START) * (grounded ? 1 : 0.5);
      _tq.setFromAxisAngle(_y, this.facing).multiply(_lq.setFromAxisAngle(_x, lean));
      // 待机动作：左右摇（绕猫自己的前后轴，正 = 往自己的左边倒）
      if (cur.lean) _tq.multiply(_lq.setFromAxisAngle(_z, -cur.lean));
      if (this.recover < 1) {
        this.recover = Math.min(1, this.recover + dt / RECOVER_TIME);
        slerpTo(this.q, this.from, _tq, easeOutBack(this.recover));
      } else {
        this.q.copy(_tq);
      }
    }
    this.root.quaternion.copy(this.q);

    // 形变弹簧（细分步长保证稳定）
    if (this.act) {
      // 待机动作：压扁 / 拉长由动作直接给，沿身体自己的竖直方向、以身体底部为锚点
      this.axis.set(0, 1, 0).applyQuaternion(this.q);
      this.s = cur.squash;
      this.sv = 0;
    } else {
      let left = dt;
      while (left > 1e-6) {
        const h = Math.min(left, 1 / 120);
        this.sv += (-320 * this.s - 20 * this.sv) * h;
        this.s += this.sv * h;
        left -= h;
      }
    }
    this.s = Math.min(0.45, Math.max(-0.35, this.s));
    this.applyDeform();

    // 球心高度：让形变之后身体的最低点正好贴着地面（平时就是球心的高度；待机动作里身体歪着压扁 / 拉长时要跟着调整）
    this.groundY = this.root.position.y - BALL_RADIUS;
    this.baseX = this.root.position.x; // 球心在地面上的位置（不加待机动作的偏移）：脚要一直踩在这里
    this.baseZ = this.root.position.z;
    let low = -BALL_RADIUS; // 形变之后身体最低点相对球心的高度
    if (!this.rolling) {
      const e = this.deformWorld.elements;
      low = this.deformShift.y - Math.hypot(e[1], e[5], e[9]); // 形变是 M·球 + t：最低点 = t.y − |Mᵀ·上|
      const side = BALL_RADIUS * Math.sin(cur.lean); // 待机动作：左右摇时绕脚下的地面点倾斜（猫的左侧是 (cos facing, −sin facing)）
      this.root.position.x += side * Math.cos(this.facing);
      this.root.position.z -= side * Math.sin(this.facing);
      this.root.position.y = this.groundY - low + cur.lift;
    }

    // 换装时弹一下（约 0.1 秒，带一点过冲）
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      this.popV += (1400 * (1 - this.pop) - 40 * this.popV) * h;
      this.pop += this.popV * h;
      left -= h;
    }
    // 耳朵恢复时也弹一下
    left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      this.earGrowV += (1400 * (1 - this.earGrow) - 40 * this.earGrowV) * h;
      this.earGrow += this.earGrowV * h;
      left -= h;
    }
    // 装扮的软：猫一加速，帽尖就滞后；停下来时往前甩一下再晃回去
    let ax = 0;
    let az = 0;
    if (dt > 1e-6 && this.hasPrevV) {
      ax = (vx - this.pvx) / dt;
      az = (vz - this.pvz) / dt;
    }
    this.pvx = vx;
    this.pvz = vz;
    this.hasPrevV = true;
    const fx = Math.sin(this.facing); // 猫的前方
    const fz = Math.cos(this.facing);
    const clampSway = (v) => Math.min(SWAY_MAX, Math.max(-SWAY_MAX, v));
    const swayTargetX = clampSway(-(ax * fz - az * fx) * SWAY_GAIN); // 猫的左侧是 (fz, -fx)
    const swayTargetZ = clampSway(-(ax * fx + az * fz) * SWAY_GAIN);
    left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      this.swayXV += (SWAY_K * (swayTargetX - this.swayX) - SWAY_C * this.swayXV) * h;
      this.swayX += this.swayXV * h;
      this.swayZV += (SWAY_K * (swayTargetZ - this.swayZ) - SWAY_C * this.swayZV) * h;
      this.swayZ += this.swayZV * h;
      left -= h;
    }
    // 装扮挂点：走路时跟着身体前倾（平滑过渡）；滚动时收起来
    const leanTarget = this.rolling ? 0 : LEAN * Math.min(1, speedH / ROLL_START) * (grounded ? 1 : 0.5);
    this.wearLean += (leanTarget - this.wearLean) * (1 - Math.exp(-dt * 12));

    // —— 耳朵 / 四肢 / 尾巴：滚动时收进身体，一回到"走"就弹出来 ——
    if (this.rolling) {
      // 收起：快而稳，不回弹
      this.tuck += (1 - this.tuck) * (1 - Math.exp(-dt * 40));
      this.tuckV = 0;
    } else {
      // 弹出：约 0.1 秒，带一点过冲
      left = dt;
      while (left > 1e-6) {
        const h = Math.min(left, 1 / 120);
        this.tuckV += (1400 * -this.tuck - 40 * this.tuckV) * h;
        this.tuck += this.tuckV * h;
        left -= h;
      }
    }
    this.tuck = Math.min(1, Math.max(-0.25, this.tuck));
    this.applyTuck();

    // 待机动作：飞机耳（耳朵绕根部向外压平）；正在掉落的耳朵自己走抛物线
    if (this.earFall) {
      this.updateEarFall(dt);
    } else {
      for (const g of this.ears) {
        if (g.userData.flatQuat) g.quaternion.copy(g.userData.baseQuat).slerp(g.userData.flatQuat, cur.earFlat);
      }
    }

    // 跑动时四肢交替摆动；腾空时前后腿张开；待机动作里前爪往前撑地
    const run = Math.min(1, speedH / 6) * (1 - Math.max(0, this.tuck));
    if (speedH > 0.3) this.phase += dt * (6 + speedH * 2.0);
    this.air += ((grounded ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 14));
    // 待机动作：身体左右摇时，两只脚仍然踩在原来的位置上——腿从腿根伸向那个点，矮的一侧缩短、高的一侧伸长
    const tilt = this.rolling ? 0 : cur.lean;
    const bodyA = 1 - this.s; // 沿身体竖直方向的缩放
    const bulge = 1 / Math.sqrt(Math.max(0.3, bodyA)); // 垂直于它的方向（和 applyDeform 里一致）
    const wide = 1 + (bulge - 1) * Math.cos(tilt); // 身体左右方向
    for (let i = 0; i < this.limbs.length; i++) {
      const l = this.limbs[i];
      if (tilt) {
        // 腿根（相对球心，世界方向）
        _v.set(l.pivot.position.x, l.pivot.position.y + this.model.position.y, l.pivot.position.z)
          .applyMatrix4(this.deform.matrix)
          .applyQuaternion(this.root.quaternion);
        // 脚的目标：身体不歪时这只脚踩着的那一点（跟着球走，不跟着身体歪；腾空时跟着抬高）
        _c.set(
          this.baseX - this.root.position.x + l.x * FOOT_X,
          this.groundY + FOOT_Y + cur.lift - this.root.position.y,
          this.baseZ - this.root.position.z + l.z * FOOT_Z,
        ).sub(_v);
        // 换回猫自己的坐标，再把形变（沿身体轴线的缩放）除掉
        _c.applyQuaternion(_qi.copy(this.root.quaternion).invert());
        _c.set(_c.x / wide, _c.y / bodyA, _c.z / bulge);
        const len = Math.min(0.75, Math.max(0.2, _c.length()));
        l.pivot.quaternion.setFromUnitVectors(_down, _c.divideScalar(len));
        l.pivot.scale.y = (l.pivot.scale.x * len) / LEG.reach;
      } else {
        const swing = Math.sin(this.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8 * run * (1 - this.air);
        l.pivot.rotation.x = swing + this.air * (l.z > 0 ? -0.55 : 0.55) + cur.paws * (l.z > 0 ? -0.3 : 0.12);
        l.pivot.rotation.z = l.baseSplay * (1 + 0.7 * this.air + 0.5 * cur.paws);
        l.pivot.scale.y = l.pivot.scale.x;
      }
    }

    // 尾巴轻摆，跑起来摆得更快
    this.tail.rotation.y = Math.sin(time * 2.2) * 0.22 + Math.sin(time * 9) * 0.1 * run;
    this.tail.rotation.x = -0.12 * run + this.air * 0.25;

    this.applyWear(); // 放在最后：要用到收起之后的四肢 / 耳朵位置
  }
}
