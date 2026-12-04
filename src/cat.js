// 球形猫：球体身体（参考图正面投影贴图）+ 立体耳朵 / 四肢 / 尾巴。
// 身体贴图在加载时烘焙：正面用参考图的猫脸，背面用同色系底色加虎斑条纹。
// 速度 0–10 时直立着走（四肢摆动），超过 10 整只猫像球一样滚动（耳朵、四肢、尾巴收进身体）。
import * as THREE from 'three';
import { BALL_RADIUS } from './physics.js';

// 贴图源（480×448，由参考图超分得到）里的定位：球面上的点 (x, y) 对应图中 (cx + x·k, cy − y·k) 像素
const FACE = { cx: 248, cy: 192, k: 148 };
const SRC_SCALE = 2;

const BODY_COLOR = [184, 163, 140]; // 身体底色（取自贴图源的身体）
const PATCH_COLOR = [168, 146, 120]; // 头顶/后背斑块色
const STRIPE_COLOR = [142, 119, 97]; // 后背的虎斑条纹：滚动时从任何角度都看得出在转
const STRIPES = [-0.85, -0.3, 0.25, 0.8]; // 条纹位置：从尾到头沿后背的弧度（0 = 正后方）
const STRIPE_HALF = 0.105; // 条纹半宽（弧度）
const EAR_COLOR = 0x95826a;
const INNER_EAR_COLOR = 0x6a5646;
const OUTLINE_COLOR = 0x5a4636;
const BODY_LIFT = 0.1; // 身体中心比碰撞球心高一点，让脚露在球体下面

// —— 走 / 滚 ——
const ROLL_START = 10; // 水平速度超过它：开始滚
const ROLL_STOP = 9.8; // 降到它以下：转回直立接着走（留一点余量，避免在 10 附近来回切换）
const RECOVER_TIME = 0.24; // 从滚动的姿态转回直立所用的秒数
const LEAN = 0.1; // 走的时候身体前倾的最大角度（弧度）
const TUCK_SCALE = 0.3; // 滚动时耳朵 / 四肢 / 尾巴缩到这么小（藏进身体里）
const TUCK_PULL = 0.55; // 同时向球心收

// 背面斑块：[方向 x, y, z, 角半径, 边缘柔度]
const PATCHES = [
  [0.0, 0.78, -0.62, 0.95, 0.3],
  [-0.78, 0.2, -0.6, 0.46, 0.2],
  [0.6, -0.2, -0.78, 0.4, 0.2],
];

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('猫脸贴图加载失败'));
    img.src = url;
  });
}

function patchWeight(sx, sy, sz) {
  const n = 0.1 * Math.sin(sx * 6.1 + 1.7) * Math.sin(sy * 5.3 + 0.4) + 0.05 * Math.sin(sz * 9 + sx * 4);
  let w = 0;
  for (const p of PATCHES) {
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

// 在放大后的贴图源上把嘴描深一点（超分后嘴线仍然很淡）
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

/** 把参考图投影到球面，生成整圈贴图（等距柱状投影，2048×1024）。 */
export function bakeBodyTexture(img) {
  const sw = img.width * SRC_SCALE;
  const sh = img.height * SRC_SCALE;
  const src = document.createElement('canvas');
  src.width = sw;
  src.height = sh;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(img, 0, 0, sw, sh);
  drawMouth(sctx);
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
      let r = BODY_COLOR[0];
      let g = BODY_COLOR[1];
      let b = BODY_COLOR[2];
      const pw = patchWeight(sx, sy, sz);
      if (pw > 0) {
        r += (PATCH_COLOR[0] - r) * pw;
        g += (PATCH_COLOR[1] - g) * pw;
        b += (PATCH_COLOR[2] - b) * pw;
      }
      const stripe = stripeWeight(sx, sy, sz);
      if (stripe > 0) {
        r += (STRIPE_COLOR[0] - r) * stripe;
        g += (STRIPE_COLOR[1] - g) * stripe;
        b += (STRIPE_COLOR[2] - b) * stripe;
      }
      if (sz > 0) {
        const u = (FACE.cx + sx * FACE.k) * SRC_SCALE;
        const v = (FACE.cy - sy * FACE.k) * SRC_SCALE;
        if (u >= 0 && u < sw - 1 && v >= 0 && v < sh - 1) {
          const x0 = u | 0;
          const y0 = v | 0;
          const fx = u - x0;
          const fy = v - y0;
          const p = (y0 * sw + x0) * 4;
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          const a = (sd[p + 3] * w00 + sd[p + 7] * w10 + sd[p + 11] * w01 + sd[p + 15] * w11) / 255;
          const fr = sd[p] * w00 + sd[p + 4] * w10 + sd[p + 8] * w01 + sd[p + 12] * w11;
          const fg = sd[p + 1] * w00 + sd[p + 5] * w10 + sd[p + 9] * w01 + sd[p + 13] * w11;
          const fb = sd[p + 2] * w00 + sd[p + 6] * w10 + sd[p + 10] * w01 + sd[p + 14] * w11;
          // 靠近轮廓处淡出到底色，避免正面与背面在轮廓线上出现接缝
          const k = a * smoothstep(0.02, 0.32, sz);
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
const _axis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _lq = new THREE.Quaternion();
const _tq = new THREE.Quaternion();
const _d = new THREE.Quaternion();
const _mw = new THREE.Matrix4();
const _ml = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
const _rotT = new THREE.Matrix4();
const _c = new THREE.Vector3();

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

const BRIGHT = 1.28; // 灯光下贴图会偏暗，整体提亮到接近参考图

export class Cat {
  constructor(bodyTexture) {
    this.root = new THREE.Group(); // 位于碰撞球心，随朝向转动
    this.root.rotation.order = 'YXZ';
    this.deform = new THREE.Group(); // 挤压 / 拉伸，矩阵手动写入
    this.deform.matrixAutoUpdate = false;
    this.root.add(this.deform);
    this.model = new THREE.Group();
    this.model.position.y = BODY_LIFT;
    this.deform.add(this.model);

    const fur = new THREE.MeshStandardMaterial({ color: srgb(BODY_COLOR).multiplyScalar(BRIGHT), roughness: 0.95, metalness: 0 });
    const earMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(EAR_COLOR).multiplyScalar(BRIGHT), roughness: 0.95, metalness: 0 });
    const innerEarMat = new THREE.MeshStandardMaterial({ color: INNER_EAR_COLOR, roughness: 0.95, metalness: 0 });
    const outlineMat = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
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
      new THREE.MeshStandardMaterial({ map: bodyTexture, color: new THREE.Color(BRIGHT, BRIGHT, BRIGHT), roughness: 0.95, metalness: 0 }),
    );
    addOutline(body, 1.024, 1.024, 1.024);
    this.model.add(body);

    // —— 耳朵：圆角锥形，压扁后斜插在头顶两侧 ——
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
    this.ears = [];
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

    // —— 四肢：短粗的胶囊，脚底刚好贴地 ——
    const limbGeo = new THREE.CapsuleGeometry(0.215, 0.26, 8, 18);
    this.limbs = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x * 0.5, -0.58, z * 0.42);
      const leg = mesh(limbGeo, fur);
      leg.position.y = -0.17;
      addOutline(leg, 1.15, 1.05, 1.15);
      pivot.add(leg);
      this.model.add(pivot);
      this.limbs.push({ pivot, x, z, baseSplay: -x * 0.2 });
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
    this.applyTuck();
    this.applyDeform();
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
    this.applyTuck();
    this.applyDeform();
  }

  setFacing(yaw) {
    this.facing = yaw;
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
      g.scale.setScalar(sc);
      g.position.copy(g.userData.base).multiplyScalar(pull);
    }
    for (const l of this.limbs) {
      l.pivot.scale.setScalar(sc);
      l.pivot.position.set(l.x * 0.5 * pull, -0.58 * pull, l.z * 0.42 * pull);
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
    _rot.makeRotationFromQuaternion(this.root.quaternion);
    _rotT.copy(_rot).transpose();
    _ml.multiplyMatrices(_rotT, _mw).multiply(_rot);
    this.deform.matrix.copy(_ml).setPosition(_c.applyMatrix4(_rotT));
    this.deform.matrixWorldNeedsUpdate = true;
  }

  /**
   * @param {{vx:number, vz:number, grounded:boolean, time:number}} state 水平速度（世界坐标）、是否落地、累计时间
   */
  update(dt, { vx, vz, grounded, time }) {
    // —— 走 / 滚：水平速度超过 ROLL_START 整只猫像球一样滚，绕"上 × 速度方向"的轴转过 路程 / 半径 ——
    const speedH = Math.hypot(vx, vz);
    if (!this.rolling && speedH > ROLL_START) {
      this.rolling = true;
    } else if (this.rolling && speedH < ROLL_STOP) {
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
      if (this.recover < 1) {
        this.recover = Math.min(1, this.recover + dt / RECOVER_TIME);
        slerpTo(this.q, this.from, _tq, easeOutBack(this.recover));
      } else {
        this.q.copy(_tq);
      }
    }
    this.root.quaternion.copy(this.q);

    // 形变弹簧（细分步长保证稳定）
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      this.sv += (-320 * this.s - 20 * this.sv) * h;
      this.s += this.sv * h;
      left -= h;
    }
    this.s = Math.min(0.45, Math.max(-0.35, this.s));
    this.applyDeform();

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

    // 跑动时四肢交替摆动；腾空时前后腿张开
    const run = Math.min(1, speedH / 6) * (1 - Math.max(0, this.tuck));
    if (speedH > 0.3) this.phase += dt * (6 + speedH * 2.0);
    this.air += ((grounded ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 14));
    for (let i = 0; i < this.limbs.length; i++) {
      const l = this.limbs[i];
      const swing = Math.sin(this.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8 * run * (1 - this.air);
      l.pivot.rotation.x = swing + this.air * (l.z > 0 ? -0.55 : 0.55);
      l.pivot.rotation.z = l.baseSplay * (1 + 0.7 * this.air);
    }

    // 尾巴轻摆，跑起来摆得更快
    this.tail.rotation.y = Math.sin(time * 2.2) * 0.22 + Math.sin(time * 9) * 0.1 * run;
    this.tail.rotation.x = -0.12 * run + this.air * 0.25;
  }
}
