// 从一张"多件装扮排在一起"的透明底图里，把每一件单独裁成一张 PNG。
//
//   node tools/extract-hats.mjs <输入图> <输出目录> <前缀> [件数=12] [最长边=0]
//
// 做法：按 alpha 找连通块，取面积最大的 N 个（按从上到下、从左到右排序），
// 丢掉离主体很远的零散噪点，再各自裁到包围盒。输出 <前缀>-01.png … <前缀>-NN.png。
// 最长边大于 0 时把每张图按面积平均缩小到不超过它（只做缩小，不放大），用来出面板缩略图。
// 只支持 8 位的 RGB / RGBA、非隔行的 PNG。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [input, outDir, prefix = 'item', countArg = '12', maxSideArg = '0'] = process.argv.slice(2);
if (!input || !outDir) {
  console.error('用法：node tools/extract-hats.mjs <输入图> <输出目录> <前缀> [件数] [最长边]');
  process.exit(1);
}
const WANT = Number.parseInt(countArg, 10) || 12;
const MAX_SIDE = Number.parseInt(maxSideArg, 10) || 0;

// —— PNG 解码 ——
function decodePng(buf) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('不是 PNG 文件');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const depth = buf[24];
  const type = buf[25];
  const interlace = buf[28];
  if (depth !== 8 || (type !== 2 && type !== 6) || interlace !== 0) {
    throw new Error(`只支持 8 位 RGB/RGBA、非隔行的 PNG（现在是 depth=${depth} type=${type} interlace=${interlace}）`);
  }
  const bpp = type === 6 ? 4 : 3;
  const idat = [];
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    const name = buf.subarray(off + 4, off + 8).toString('latin1');
    if (name === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const px = new Uint8Array(width * height * 4);
  const line = new Uint8Array(stride);
  const prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0;
      const b = y > 0 ? prev[x] : 0;
      const c = x >= bpp && y > 0 ? prev[x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      px[o] = line[x * bpp];
      px[o + 1] = line[x * bpp + 1];
      px[o + 2] = line[x * bpp + 2];
      px[o + 3] = bpp === 4 ? line[x * bpp + 3] : 255;
    }
    prev.set(line);
  }
  return { width, height, px };
}

// —— PNG 编码（8 位 RGBA） ——
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(name, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng(width, height, px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(px.buffer, px.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// —— 缩小：按面积平均（每个目标像素 = 它盖住的那块源像素的加权平均）——
// 颜色按不透明度加权，透明像素不参与，这样缩小后边缘不会发黑。
function downscale(src, w, h, maxSide) {
  const k = maxSide / Math.max(w, h);
  if (!(k < 1)) return { width: w, height: h, px: src };
  const nw = Math.max(1, Math.round(w * k));
  const nh = Math.max(1, Math.round(h * k));
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy0 = (y * h) / nh;
    const sy1 = ((y + 1) * h) / nh;
    for (let x = 0; x < nw; x++) {
      const sx0 = (x * w) / nw;
      const sx1 = ((x + 1) * w) / nw;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let cover = 0;
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          const wgt = wx * wy;
          const p = (sy * w + sx) * 4;
          const al = (src[p + 3] / 255) * wgt;
          r += src[p] * al;
          g += src[p + 1] * al;
          b += src[p + 2] * al;
          a += al;
          cover += wgt;
        }
      }
      if (a <= 0) continue;
      const o = (y * nw + x) * 4;
      out[o] = Math.round(r / a);
      out[o + 1] = Math.round(g / a);
      out[o + 2] = Math.round(b / a);
      out[o + 3] = Math.round((a / cover) * 255);
    }
  }
  return { width: nw, height: nh, px: out };
}

// —— 连通块（8 邻域，按 alpha 阈值） ——
function components(img, threshold) {
  const { width, height, px } = img;
  const label = new Int32Array(width * height).fill(-1);
  const list = [];
  const stack = new Int32Array(width * height);
  for (let start = 0; start < width * height; start++) {
    if (label[start] !== -1 || px[start * 4 + 3] < threshold) continue;
    const id = list.length;
    let top = 0;
    stack[top++] = start;
    label[start] = id;
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    let area = 0;
    while (top > 0) {
      const p = stack[--top];
      const x = p % width;
      const y = (p / width) | 0;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const q = ny * width + nx;
          if (label[q] !== -1 || px[q * 4 + 3] < threshold) continue;
          label[q] = id;
          stack[top++] = q;
        }
      }
    }
    list.push({ id, area, x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
  }
  return { label, list };
}

const SOLID = 128; // 判定"属于帽子"的不透明度下限
const NEAR = 3; // 主体边缘外这么多像素以内的半透明像素算作抗锯齿边，保留
const PAD = 4; // 裁剪时四周留的透明边

const img = decodePng(fs.readFileSync(input));
const { label, list } = components(img, SOLID);
const main = list
  .slice()
  .sort((a, b) => b.area - a.area)
  .slice(0, WANT);
if (main.length < WANT) console.warn(`只找到 ${main.length} 个连通块（想要 ${WANT} 个）`);

// 同一行里从左到右：先按行分堆（中心高度相差不到半个平均高度就算同一行）
const heights = main.map((c) => c.y1 - c.y0 + 1).sort((a, b) => a - b);
const rowH = heights[Math.floor(heights.length / 2)] ?? 300;
const rows = [];
for (const c of main.slice().sort((a, b) => a.cy - b.cy)) {
  const row = rows.find((r) => Math.abs(r.cy - c.cy) < rowH * 0.5);
  if (row) row.items.push(c);
  else rows.push({ cy: c.cy, items: [c] });
}
rows.sort((a, b) => a.cy - b.cy);
const ordered = rows.flatMap((r) => r.items.sort((a, b) => a.cx - b.cx));

// 离主体太远的小块（噪点）丢掉；紧挨着主体的并进来
const keep = new Uint8Array(list.length);
for (const c of ordered) keep[c.id] = 1;
let dropped = 0;
for (const c of list) {
  if (keep[c.id]) continue;
  const owner = ordered.find((m) => c.x1 >= m.x0 - NEAR && c.x0 <= m.x1 + NEAR && c.y1 >= m.y0 - NEAR && c.y0 <= m.y1 + NEAR);
  if (owner) keep[c.id] = 2;
  else if (c.area > 40) dropped++;
}

fs.mkdirSync(outDir, { recursive: true });
const { width, height, px } = img;
ordered.forEach((c, i) => {
  const x0 = Math.max(0, c.x0 - PAD);
  const y0 = Math.max(0, c.y0 - PAD);
  const x1 = Math.min(width - 1, c.x1 + PAD);
  const y1 = Math.min(height - 1, c.y1 + PAD);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x0 + x;
      const sy = y0 + y;
      const p = sy * width + sx;
      const k = label[p];
      let ok = k !== -1 && keep[k] > 0;
      if (!ok && px[p * 4 + 3] > 0) {
        // 主体外沿的抗锯齿像素：周围 NEAR 像素内有主体就算数
        for (let dy = -NEAR; dy <= NEAR && !ok; dy++) {
          const ny = sy + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -NEAR; dx <= NEAR; dx++) {
            const nx = sx + dx;
            if (nx < 0 || nx >= width) continue;
            const kk = label[ny * width + nx];
            if (kk !== -1 && keep[kk] === 1) {
              ok = true;
              break;
            }
          }
        }
      }
      if (!ok) continue;
      const o = (y * w + x) * 4;
      out[o] = px[p * 4];
      out[o + 1] = px[p * 4 + 1];
      out[o + 2] = px[p * 4 + 2];
      out[o + 3] = px[p * 4 + 3];
    }
  }
  const name = `${prefix}-${String(i + 1).padStart(2, '0')}.png`;
  const small = downscale(out, w, h, MAX_SIDE);
  fs.writeFileSync(path.join(outDir, name), encodePng(small.width, small.height, small.px));
  console.log(`${name}  ${small.width}x${small.height}  源位置 (${c.x0},${c.y0})-(${c.x1},${c.y1})  面积 ${c.area}`);
});
console.log(`共 ${ordered.length} 件；丢弃的零散小块 ${dropped} 个`);
