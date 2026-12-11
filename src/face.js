// 表情覆盖层：待机动作时临时画在猫脸上的表情（原版张开的嘴、妙脆角的眯眼和腮红）。
// 一小块贴合球面的网格，UV 用参考图像素坐标，贴一张小的透明 canvas，画在烘焙好的身体贴图之上；
// 平时不显示，猫的脸就是贴图里原来的样子。
import * as THREE from 'three';
import { SRC_SCALE } from './cat.js';

const RADIUS = 1.004; // 略大于身体（半径 1），不和身体贴图抢深度

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// —— 原版：嘴 ——
// 参考图里鼻子的下沿在 y ≈ 230，嘴线在 (249, 238)–(266, 255)
const CLASSIC_MOUTH_POS = { x: 249, top: 238 };

function drawClassic(ctx, state, src, rect) {
  // 先用周围的毛色把贴图里的嘴线盖掉，再画嘴
  fillFromRing(ctx, src, rect, 249, 248, 25, 13);
  const open = state.mouth || 0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (open < 0.05) {
    // 闭嘴：和身体贴图里一样的嘴线
    ctx.strokeStyle = 'rgba(84, 60, 46, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(249, 238);
    ctx.lineTo(249, 246);
    ctx.moveTo(249, 246);
    ctx.quadraticCurveTo(242, 254.5, 232, 255);
    ctx.moveTo(249, 246);
    ctx.quadraticCurveTo(256, 254.5, 266, 255);
    ctx.stroke();
    return;
  }
  // 张嘴：上窄下宽的圆角嘴，里面上深下浅，舌头从下面露出来
  const { x, top } = CLASSIC_MOUTH_POS;
  const h = 7 + 23 * open; // 张开的高度
  const w = 9 + 19 * open; // 底部的半宽
  const mouth = new Path2D();
  mouth.moveTo(x - 5, top);
  mouth.lineTo(x + 5, top);
  mouth.bezierCurveTo(x + 8, top + h * 0.3, x + w, top + h * 0.5, x + w, top + h * 0.76);
  mouth.bezierCurveTo(x + w, top + h * 1.04, x + w * 0.45, top + h * 1.08, x, top + h * 1.08);
  mouth.bezierCurveTo(x - w * 0.45, top + h * 1.08, x - w, top + h * 1.04, x - w, top + h * 0.76);
  mouth.bezierCurveTo(x - w, top + h * 0.5, x - 8, top + h * 0.3, x - 5, top);
  mouth.closePath();
  const g = ctx.createLinearGradient(0, top, 0, top + h * 1.08);
  g.addColorStop(0, '#3b1a14');
  g.addColorStop(1, '#6d3324');
  ctx.fillStyle = g;
  ctx.fill(mouth);
  if (open > 0.5) {
    ctx.save();
    ctx.clip(mouth);
    ctx.fillStyle = '#a8644e';
    ctx.beginPath();
    ctx.ellipse(x, top + h * 1.04, w * 0.6, h * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(58, 30, 22, 0.9)';
  ctx.lineWidth = 2.2;
  ctx.stroke(mouth);
}

// —— 妙脆角：眯眼和腮红 ——
// 眼睛（参考图像素）：inX = +1 表示鼻子在 +x 一侧
const BUGLE_EYES = [
  { cx: 147.7, cy: 230.6, rx: 31, ry: 24, inX: 1 },
  { cx: 270, cy: 235, rx: 31, ry: 25, inX: -1 },
];
const BUGLE_CHEEKS = [
  { cx: 112, cy: 268, rx: 46, ry: 27 },
  { cx: 302, cy: 268, rx: 46, ry: 27 },
];

function drawSquint(ctx, e) {
  // 弯弧眯眼：外端又细又尖，往里越来越粗，内端向下钩
  const X = (v) => e.cx + v * e.inX;
  const Y = (v) => e.cy + v;
  const p = new Path2D();
  p.moveTo(X(-31), Y(-6));
  p.quadraticCurveTo(X(-6), Y(-30), X(26), Y(-8));
  p.quadraticCurveTo(X(34), Y(2), X(23), Y(11));
  p.quadraticCurveTo(X(20), Y(-2), X(0), Y(-8));
  p.quadraticCurveTo(X(-14), Y(-9), X(-31), Y(-6));
  p.closePath();
  ctx.fillStyle = '#1d1815';
  ctx.fill(p);
}

function drawBlush(ctx, c) {
  ctx.save();
  ctx.translate(c.cx, c.cy);
  ctx.scale(1, c.ry / c.rx);
  const g = ctx.createRadialGradient(0, 0, c.rx * 0.3, 0, 0, c.rx);
  g.addColorStop(0, 'rgba(246, 152, 158, 0.96)');
  g.addColorStop(0.72, 'rgba(246, 152, 158, 0.9)');
  g.addColorStop(1, 'rgba(246, 152, 158, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 白色波浪高光
  ctx.strokeStyle = 'rgba(255, 240, 240, 0.92)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const u = i / 28;
    const x = c.cx - c.rx * 0.42 + u * c.rx * 0.84;
    const y = c.cy + Math.sin(u * Math.PI * 3) * c.ry * 0.13 - Math.sin(u * Math.PI) * c.ry * 0.12;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
}

function drawBugle(ctx, state, src, rect) {
  if (state.squint) {
    for (const e of BUGLE_EYES) {
      fillFromRing(ctx, src, rect, e.cx, e.cy, e.rx, e.ry); // 把贴图里的黑眼睛盖掉
      drawSquint(ctx, e);
    }
  }
  if (state.blush) for (const c of BUGLE_CHEEKS) drawBlush(ctx, c);
}

// 各角色的表情：覆盖的参考图区域 [x0, y0, x1, y1]（像素）、网格密度、怎么画、什么时候显示
const FACES = {
  classic: {
    rect: [200, 224, 300, 284],
    grid: [16, 10],
    draw: drawClassic,
    key: (s) => String(Math.round((s.mouth || 0) * 20)),
    show: () => true,
  },
  bugle: {
    rect: [72, 194, 342, 302],
    grid: [32, 12],
    draw: drawBugle,
    key: (s) => `${s.squint ? 1 : 0}${s.blush ? 1 : 0}`,
    show: (s) => !!(s.squint || s.blush),
  },
};

/**
 * 用椭圆外面一圈的毛色把椭圆里面补上（盖掉原来的眼睛 / 嘴线）：
 * 每个方向取边界上的颜色，同一个方向上从边界到圆心逐渐过渡到整圈的平均色，边缘留一圈柔化。
 * @param {CanvasRenderingContext2D} ctx 表情画布（已设成参考图像素坐标）
 * @param {ImageData} src 预处理过的参考图（放大 SRC_SCALE 倍）
 * @param {number[]} rect 表情画布覆盖的参考图区域 [x0, y0, x1, y1]
 */
function fillFromRing(ctx, src, rect, cx, cy, rx, ry) {
  const S = SRC_SCALE;
  const N = 48;
  const ring = [];
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (const k of [1.08, 1.16]) {
      const x = Math.round((cx + Math.cos(a) * rx * k) * S);
      const y = Math.round((cy + Math.sin(a) * ry * k) * S);
      if (x < 0 || y < 0 || x >= src.width || y >= src.height) continue;
      const p = (y * src.width + x) * 4;
      if (src.data[p + 3] < 200) continue;
      r += src.data[p];
      g += src.data[p + 1];
      b += src.data[p + 2];
      n++;
    }
    ring.push(n ? [r / n, g / n, b / n] : null);
  }
  for (let i = 0; i < N; i++) {
    if (!ring[i]) ring[i] = ring[(i + 1) % N] || ring[(i + N - 1) % N] || [200, 200, 200];
  }
  const sm = ring.map((_, i) => {
    const c = [0, 0, 0];
    for (let d = -2; d <= 2; d++) {
      const q = ring[(i + d + N) % N];
      c[0] += q[0] / 5;
      c[1] += q[1] / 5;
      c[2] += q[2] / 5;
    }
    return c;
  });
  const mean = [0, 1, 2].map((k) => sm.reduce((s, c) => s + c[k], 0) / N);
  const x0 = Math.floor((cx - rx) * S);
  const y0 = Math.floor((cy - ry) * S);
  const w = Math.ceil((cx + rx) * S) - x0 + 1;
  const h = Math.ceil((cy + ry) * S) - y0 + 1;
  const out = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = ((x0 + x + 0.5) / S - cx) / rx;
      const dy = ((y0 + y + 0.5) / S - cy) / ry;
      const d = Math.hypot(dx, dy);
      if (d >= 1) continue;
      const a = ((Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1) * N - 0.5;
      const i0 = Math.floor(a);
      const f = a - i0;
      const c0 = sm[(i0 + N) % N];
      const c1 = sm[(i0 + 1 + N) % N];
      const m = smoothstep(0, 0.75, d); // 越靠中心越接近整圈平均色
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) out.data[o + k] = mean[k] + (c0[k] + (c1[k] - c0[k]) * f - mean[k]) * m;
      out.data[o + 3] = 255 * smoothstep(1, 0.86, d);
    }
  }
  // putImageData 不认变换：换算成画布像素坐标
  ctx.putImageData(out, x0 - rect[0] * S, y0 - rect[1] * S);
}

/** 贴合球面的一小块网格：每个顶点对应参考图区域里的一个点，UV 就是它在区域里的位置。 */
function buildPatch(look, rect, grid) {
  const [x0, y0, x1, y1] = rect;
  const [nx, ny] = grid;
  const count = (nx + 1) * (ny + 1);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const col = new Float32Array(count * 4);
  let i = 0;
  for (let j = 0; j <= ny; j++) {
    for (let k = 0; k <= nx; k++) {
      const u = k / nx;
      const v = j / ny;
      let sx = (x0 + (x1 - x0) * u - look.face.cx) / look.face.k;
      let sy = (look.face.cy - (y0 + (y1 - y0) * v)) / look.face.k;
      const r = Math.hypot(sx, sy);
      if (r > 0.99) {
        sx *= 0.99 / r; // 超出轮廓的部分收到球面上
        sy *= 0.99 / r;
      }
      const sz = Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy));
      pos[i * 3] = sx * RADIUS;
      pos[i * 3 + 1] = sy * RADIUS;
      pos[i * 3 + 2] = sz * RADIUS;
      nor[i * 3] = sx;
      nor[i * 3 + 1] = sy;
      nor[i * 3 + 2] = sz;
      uv[i * 2] = u;
      uv[i * 2 + 1] = 1 - v;
      col[i * 4] = 1;
      col[i * 4 + 1] = 1;
      col[i * 4 + 2] = 1;
      col[i * 4 + 3] = smoothstep(look.fade[0], look.fade[1], sz); // 和身体贴图一样，靠近轮廓时淡出
      i++;
    }
  }
  const index = [];
  for (let j = 0; j < ny; j++) {
    for (let k = 0; k < nx; k++) {
      const a = j * (nx + 1) + k;
      const c = a + nx + 1;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.setIndex(index);
  return geo;
}

/**
 * 给某个角色做一块表情覆盖层。
 * @param {string} id 角色 id
 * @param {THREE.Texture} bodyTexture bakeBodyTexture 的结果（userData 里带着预处理过的参考图）
 * @param {number} [aniso] 各向异性过滤
 * @returns {{mesh: THREE.Mesh, set(state: object): void, clear(): void} | null}
 */
export function createFace(id, bodyTexture, aniso = 1) {
  const def = FACES[id];
  const look = bodyTexture.userData.look;
  const source = bodyTexture.userData.source;
  if (!def || !look || !source) return null;
  const [x0, y0, x1, y1] = def.rect;
  const canvas = document.createElement('canvas');
  canvas.width = (x1 - x0) * SRC_SCALE;
  canvas.height = (y1 - y0) * SRC_SCALE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = aniso;
  // 材质和身体一样（同样的提亮倍数、粗糙度），这样补上去的毛色和身体贴图对得上
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: new THREE.Color(look.bright, look.bright, look.bright),
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(buildPatch(look, def.rect, def.grid), material);
  mesh.visible = false;
  let srcData = null; // 预处理过的参考图像素，补色时要读（只读一次）
  let key = '';
  return {
    mesh,
    /** 按待机动作的姿势画表情；只有表情变了才重画。 */
    set(state) {
      const k = def.key(state);
      if (k !== key) {
        key = k;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(SRC_SCALE, 0, 0, SRC_SCALE, -x0 * SRC_SCALE, -y0 * SRC_SCALE);
        if (!srcData) srcData = source.getContext('2d').getImageData(0, 0, source.width, source.height);
        def.draw(ctx, state, srcData, def.rect);
        texture.needsUpdate = true;
      }
      mesh.visible = def.show(state);
    },
    /** 收起表情，露出贴图里原来的脸。 */
    clear() {
      key = '';
      mesh.visible = false;
    },
  };
}
