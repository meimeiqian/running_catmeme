// 画在 canvas 上的贴图：木地板、墙面、石头、窗外雪夜、格子布、地毯、礼物包装纸。
// 全部运行时生成，不依赖任何外部图片。
import * as THREE from 'three';
import { mulberry32 } from '../level.js';

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, { repeat = true, aniso = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawSnowflake(g, x, y, r, lw) {
  g.lineWidth = lw;
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dx * r, y + dy * r);
    g.stroke();
    for (const s of [-1, 1]) {
      const bx = x + dx * r * 0.6;
      const by = y + dy * r * 0.6;
      const a2 = a + s * 0.9;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(a2) * r * 0.32, by + Math.sin(a2) * r * 0.32);
      g.stroke();
    }
  }
}

function drawTree(g, x, y, s, color) {
  g.fillStyle = color;
  const tier = (apex, base, hw) => {
    g.beginPath();
    g.moveTo(x, apex);
    g.lineTo(x + hw, base);
    g.lineTo(x - hw, base);
    g.closePath();
    g.fill();
  };
  tier(y - s * 0.55, y - s * 0.12, s * 0.34);
  tier(y - s * 0.82, y - s * 0.4, s * 0.26);
  tier(y - s, y - s * 0.66, s * 0.18);
  g.fillRect(x - s * 0.06, y - s * 0.12, s * 0.12, s * 0.12);
}

function drawHeart(g, x, y, s, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.6, y - s * 1.2, x, y - s * 0.35);
  g.bezierCurveTo(x + s * 0.6, y - s * 1.2, x + s * 1.5, y - s * 0.2, x, y + s * 0.9);
  g.fill();
}

function drawStar(g, x, y, r, color) {
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineJoin = 'round';
  g.lineWidth = r * 0.22;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.48;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) g.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    else g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
  g.fill();
  g.stroke();
}

// —— 木地板：一张贴图铺 8×8 的范围，12 行、每行两块长木板 ——
function woodFloor() {
  const S = 1024;
  const [c, g] = makeCanvas(S);
  const rows = 12;
  const rh = S / rows;
  const pw = S / 2;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (pw / 2) + (r % 3) * 37; // 每行错开一点缝
    for (let k = 0; k < 2; k++) {
      const [pc, pg] = makeCanvas(pw, rh);
      const rnd = mulberry32(100 + r * 7 + k);
      pg.fillStyle = `hsl(${27 + rnd() * 7} ${52 + rnd() * 12}% ${47 + rnd() * 10}%)`;
      pg.fillRect(0, 0, pw, rh);
      for (let i = 0; i < 30; i++) {
        const dark = rnd() < 0.55;
        pg.strokeStyle = dark ? `rgba(96,52,22,${0.05 + rnd() * 0.1})` : `rgba(255,226,180,${0.05 + rnd() * 0.08})`;
        pg.lineWidth = 1 + rnd() * 2.2;
        const y = rnd() * rh;
        const wob = (rnd() - 0.5) * 12;
        pg.beginPath();
        pg.moveTo(0, y);
        pg.bezierCurveTo(pw * 0.33, y + wob, pw * 0.66, y - wob, pw, y + (rnd() - 0.5) * 6);
        pg.stroke();
      }
      pg.fillStyle = 'rgba(66,36,14,0.6)';
      pg.fillRect(0, 0, 3, rh);
      pg.fillRect(pw - 3, 0, 3, rh);
      const shade = pg.createLinearGradient(0, 0, 0, rh);
      shade.addColorStop(0, 'rgba(60,30,10,0.28)');
      shade.addColorStop(0.12, 'rgba(60,30,10,0)');
      shade.addColorStop(0.9, 'rgba(60,30,10,0)');
      shade.addColorStop(1, 'rgba(60,30,10,0.22)');
      pg.fillStyle = shade;
      pg.fillRect(0, 0, pw, rh);
      const x = off + k * pw;
      g.drawImage(pc, x, r * rh);
      g.drawImage(pc, x - S, r * rh);
      g.drawImage(pc, x + S, r * rh);
    }
  }
  return c;
}

// —— 暖色灰泥墙 ——
function plaster() {
  const S = 512;
  const [c, g] = makeCanvas(S);
  g.fillStyle = '#f2ddbf';
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(31);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 30 + rnd() * 90;
    const light = rnd() < 0.5;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, light ? 'rgba(255,244,226,0.16)' : 'rgba(206,170,128,0.12)');
        gr.addColorStop(1, light ? 'rgba(255,244,226,0)' : 'rgba(206,170,128,0)');
        g.fillStyle = gr;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  return c;
}

// —— 墙裙：竖向木板，一张贴图 4 块板 ——
function wainscot() {
  const W = 512;
  const H = 256;
  const [c, g] = makeCanvas(W, H);
  const rnd = mulberry32(41);
  const boards = 4;
  const bw = W / boards;
  for (let b = 0; b < boards; b++) {
    g.fillStyle = `hsl(${24 + rnd() * 5} ${48 + rnd() * 8}% ${40 + rnd() * 7}%)`;
    g.fillRect(b * bw, 0, bw, H);
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = rnd() < 0.6 ? `rgba(70,36,14,${0.06 + rnd() * 0.1})` : `rgba(255,214,160,${0.05 + rnd() * 0.07})`;
      g.lineWidth = 1 + rnd() * 2;
      const x = b * bw + rnd() * bw;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + (rnd() - 0.5) * 10, H * 0.33, x + (rnd() - 0.5) * 10, H * 0.66, x + (rnd() - 0.5) * 6, H);
      g.stroke();
    }
    g.fillStyle = 'rgba(48,24,10,0.55)';
    g.fillRect(b * bw, 0, 4, H);
    g.fillStyle = 'rgba(255,220,170,0.18)';
    g.fillRect(b * bw + 4, 0, 3, H);
  }
  return c;
}

// —— 壁炉的石头：6 行高低不一的石块 ——
function stone() {
  const S = 512;
  const [c, g] = makeCanvas(S);
  g.fillStyle = '#8f7c68';
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(53);
  const tones = ['#cdbba3', '#baa78f', '#d9cbb6', '#ab9880', '#c5b299', '#b3a08a'];
  const rows = 6;
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 70;
    while (x < S) {
      const w = 64 + rnd() * 78;
      const tone = tones[Math.floor(rnd() * tones.length)];
      for (const ox of [-S, 0, S]) {
        const px = x + ox + 5;
        const py = r * rh + 5;
        const pw = w - 10;
        const ph = rh - 10;
        if (px > S || px + pw < 0) continue;
        g.fillStyle = tone;
        rr(g, px, py, pw, ph, 13);
        g.fill();
        const gr = g.createLinearGradient(0, py, 0, py + ph);
        gr.addColorStop(0, 'rgba(255,250,240,0.28)');
        gr.addColorStop(0.35, 'rgba(255,250,240,0)');
        gr.addColorStop(0.7, 'rgba(60,40,20,0)');
        gr.addColorStop(1, 'rgba(60,40,20,0.22)');
        g.fillStyle = gr;
        rr(g, px, py, pw, ph, 13);
        g.fill();
      }
      x += w;
    }
  }
  return c;
}

// —— 窗外：雪夜、月亮、松树 ——
function nightWindow() {
  const S = 256;
  const [c, g] = makeCanvas(S);
  const sky = g.createLinearGradient(0, 0, 0, S);
  sky.addColorStop(0, '#0d1a47');
  sky.addColorStop(0.7, '#2f4f96');
  sky.addColorStop(1, '#5a7fc0');
  g.fillStyle = sky;
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(61);
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.6})`;
    g.beginPath();
    g.arc(rnd() * S, rnd() * S * 0.62, 0.6 + rnd() * 1.3, 0, Math.PI * 2);
    g.fill();
  }
  const moon = g.createRadialGradient(186, 58, 4, 186, 58, 52);
  moon.addColorStop(0, 'rgba(255,246,200,0.95)');
  moon.addColorStop(0.4, 'rgba(255,240,180,0.35)');
  moon.addColorStop(1, 'rgba(255,240,180,0)');
  g.fillStyle = moon;
  g.fillRect(120, 0, 136, 120);
  g.fillStyle = '#fff6cf';
  g.beginPath();
  g.arc(186, 58, 19, 0, Math.PI * 2);
  g.fill();
  // 远处的雪山
  g.fillStyle = '#c9d8f2';
  g.beginPath();
  g.moveTo(0, 190);
  g.bezierCurveTo(60, 150, 110, 205, 170, 178);
  g.bezierCurveTo(210, 160, 235, 180, 256, 172);
  g.lineTo(256, 256);
  g.lineTo(0, 256);
  g.closePath();
  g.fill();
  // 松树
  for (const [x, y, s] of [[52, 232, 86], [118, 240, 64], [214, 236, 78]]) {
    drawTree(g, x, y, s, '#1d4a45');
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.arc(x - s * 0.1, y - s * 0.3, s * 0.05, 0, Math.PI * 2);
    g.arc(x + s * 0.12, y - s * 0.55, s * 0.045, 0, Math.PI * 2);
    g.fill();
  }
  // 近处的雪地
  g.fillStyle = '#f4f8ff';
  g.beginPath();
  g.moveTo(0, 226);
  g.bezierCurveTo(70, 206, 150, 246, 256, 220);
  g.lineTo(256, 256);
  g.lineTo(0, 256);
  g.closePath();
  g.fill();
  // 飘雪
  for (let i = 0; i < 42; i++) {
    g.fillStyle = `rgba(255,255,255,${0.5 + rnd() * 0.45})`;
    g.beginPath();
    g.arc(rnd() * S, rnd() * S, 1 + rnd() * 1.4, 0, Math.PI * 2);
    g.fill();
  }
  // 玻璃四周的霜
  const frost = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(rx, ry, rw, rh);
  };
  frost(0, 0, 0, 26, 0, 0, S, 26);
  frost(0, S, 0, S - 26, 0, S - 26, S, 26);
  frost(0, 0, 26, 0, 0, 0, 26, S);
  frost(S, 0, S - 26, 0, S - 26, 0, 26, S);
  return c;
}

// —— 红格子布（窗帘） ——
function plaid() {
  const S = 256;
  const [c, g] = makeCanvas(S);
  g.fillStyle = '#c2302c';
  g.fillRect(0, 0, S, S);
  const band = (vertical) => {
    const draw = (o, w, style) => {
      g.fillStyle = style;
      if (vertical) g.fillRect(o, 0, w, S);
      else g.fillRect(0, o, S, w);
    };
    for (const o of [0, 128]) {
      draw(o + 8, 44, 'rgba(120,20,26,0.55)');
      draw(o + 26, 8, 'rgba(40,8,10,0.6)');
      draw(o + 58, 4, 'rgba(255,224,170,0.45)');
      draw(o + 96, 4, 'rgba(255,224,170,0.3)');
    }
  };
  band(true);
  band(false);
  return c;
}

// —— 圆形地毯：米白底、红色同心环、中间大雪花 ——
function rug() {
  const S = 512;
  const R = S / 2;
  const [c, g] = makeCanvas(S);
  g.fillStyle = '#f6ead7';
  g.fillRect(0, 0, S, S);
  const ring = (r0, r1, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(R, R, r1, 0, Math.PI * 2);
    g.arc(R, R, r0, 0, Math.PI * 2, true);
    g.fill();
  };
  ring(R * 0.86, R * 0.97, '#c5413a');
  ring(R * 0.8, R * 0.83, '#d98a80');
  ring(R * 0.66, R * 0.69, '#c5413a');
  g.fillStyle = '#c5413a';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    g.beginPath();
    g.arc(R + Math.cos(a) * R * 0.745, R + Math.sin(a) * R * 0.745, R * 0.022, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = '#d98a80';
  drawSnowflake(g, R, R, R * 0.34, R * 0.05);
  g.strokeStyle = '#c5413a';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    drawSnowflake(g, R + Math.cos(a) * R * 0.52, R + Math.sin(a) * R * 0.52, R * 0.07, R * 0.014);
  }
  return c;
}

// —— 礼物包装纸 ——
function giftWrap(base, kind, a, b, seed) {
  const S = 256;
  const [c, g] = makeCanvas(S);
  const rnd = mulberry32(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  if (kind === 'stripes') {
    // 斜条纹：x − y = 常数，周期 64，可以无缝平铺
    g.fillStyle = a;
    for (let k = -5; k <= 4; k++) {
      const x = k * 64;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 32, 0);
      g.lineTo(x + 32 + S, S);
      g.lineTo(x + S, S);
      g.closePath();
      g.fill();
    }
  } else if (kind === 'dots') {
    g.fillStyle = a;
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(i * 64 + (j % 2 ? 32 : 0) + 16, j * 64 + 32, 9, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else if (kind === 'snow') {
    g.strokeStyle = a;
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        drawSnowflake(g, i * 128 + 64 + (j ? 32 : -32), j * 128 + 64, 26, 5);
      }
    }
    g.fillStyle = b;
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.arc(rnd() * S, rnd() * S, 3.5, 0, Math.PI * 2);
      g.fill();
    }
  } else if (kind === 'trees') {
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const x = i * 128 + 40 + j * 44;
        const y = j * 128 + 70;
        drawTree(g, x, y, 34, a);
        const hx = x + 62;
        const hy = y - 34 + j * 60;
        drawHeart(g, hx, hy, 11, b);
        if (hx + 14 > S) drawHeart(g, hx - S, hy, 11, b);
      }
    }
  } else if (kind === 'stars') {
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const x = i * 128 + 64 + (j ? 30 : -30);
        const y = j * 128 + 64;
        drawStar(g, x, y, 19, a);
        g.strokeStyle = b;
        drawSnowflake(g, x + (j ? -58 : 58), y + 40, 15, 3.2);
      }
    }
  }
  return c;
}

/** 包装纸样式：底色、花纹，以及配套的丝带 / 蝴蝶结颜色。 */
export const WRAPS = [
  { base: '#d92f2f', kind: 'dots', a: '#fff1dc', ribbon: 0xf2bf45, bow: 0xf2bf45, trim: null },
  { base: '#d62a2a', kind: 'snow', a: '#ffffff', b: '#fff1dc', ribbon: 0xf2bf45, bow: 0xd9262b, trim: 0xf2bf45 },
  { base: '#fff1dc', kind: 'stripes', a: '#e0343a', ribbon: 0xd9262b, bow: 0xd9262b, trim: null },
  { base: '#fff1dc', kind: 'stripes', a: '#3f9a4b', ribbon: 0x2f8f45, bow: 0x2f8f45, trim: 0xf2bf45 },
  { base: '#fff1dc', kind: 'trees', a: '#3f9a4b', b: '#e0343a', ribbon: 0x2f8f45, bow: 0xd9262b, trim: null },
  { base: '#2f8f45', kind: 'stars', a: '#f2bf45', b: '#ffffff', ribbon: 0xd9262b, bow: 0xd9262b, trim: 0xf2bf45 },
  { base: '#fff1dc', kind: 'stripes', a: '#f27f9b', ribbon: 0xd9262b, bow: 0xf2bf45, trim: null },
  { base: '#fdf6ea', kind: 'snow', a: '#d92f2f', b: '#3f9a4b', ribbon: 0xd9262b, bow: 0xd9262b, trim: null },
  { base: '#3f9a4b', kind: 'dots', a: '#fff1dc', ribbon: 0xd9262b, bow: 0xf2bf45, trim: null },
];

export function createTextures(aniso = 1) {
  const a = Math.min(8, aniso);
  return {
    wood: toTexture(woodFloor(), { aniso: a }),
    plaster: toTexture(plaster(), { aniso: a }),
    wainscot: toTexture(wainscot(), { aniso: a }),
    stone: toTexture(stone(), { aniso: a }),
    night: toTexture(nightWindow(), { repeat: false, aniso: a }),
    plaid: toTexture(plaid(), { aniso: a }),
    rug: toTexture(rug(), { repeat: false, aniso: a }),
    wraps: WRAPS.map((w, i) => toTexture(giftWrap(w.base, w.kind, w.a, w.b, 70 + i), { aniso: a })),
  };
}
