/*
 * 生成应用图标：取第 1 帧黄金小人，径向渐变背景 + 金属光晕。
 * 用法: node make-icon.js [out.png] [size]
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------- PNG 编码 ---------- */
function crc32(buf) {
  let c, t = [];
  for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = t[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const l = Buffer.alloc(4); l.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
  return Buffer.concat([l, td, c]);
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------- 载入引擎 ---------- */
const root = path.dirname(__dirname);
const src = fs.readFileSync(path.join(root, 'runner.js'), 'utf8');
const g = { ImageData: class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } } };
new Function('globalThis', src)(g);
const P = g.RunCatPixel;

/* ---------- 渲染 ---------- */
const size = parseInt(process.argv[3] || '1024', 10);
const out = Buffer.alloc(size * size * 4, 0);
const buf = P.renderFrame(0);

/* 背景：深蓝 → 紫金径向渐变 + 地面 */
const cx = size / 2, cy = size * 0.52;
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const dx = (x - cx) / (size * 0.62), dy = (y - cy) / (size * 0.62);
    const r = Math.sqrt(dx * dx + dy * dy);
    /* 深蓝紫底 + 中心暖金光晕 */
    let R = 16 + 60 * Math.max(0, 1 - r * 1.5);
    let G = 18 + 40 * Math.max(0, 1 - r * 1.5);
    let B = 40 + 12 * Math.max(0, 1 - r * 1.5);
    /* 地面 */
    if (y > size * 0.84) { R = 10; G = 11; B = 18; }
    out[i] = R; out[i + 1] = G; out[i + 2] = B; out[i + 3] = 255;
  }
}

/* 角色：居中放大贴上 */
const sc = Math.floor(size * 0.72 / P.SH);
const dw = P.SW * sc, dh = P.SH * sc;
const ox = Math.round((size - dw) / 2), oy = Math.round(size * 0.88 - P.GROUND_Y * sc);
for (let y = 0; y < P.SH; y++) {
  for (let x = 0; x < P.SW; x++) {
    const s = (y * P.SW + x) * 4;
    if (buf.data[s + 3] === 0) continue;
    for (let sy = 0; sy < sc; sy++) {
      for (let sx = 0; sx < sc; sx++) {
        const dx = ox + x * sc + sx, dy = oy + y * sc + sy;
        if (dx < 0 || dy < 0 || dx >= size || dy >= size) continue;
        const d = (dy * size + dx) * 4;
        out[d] = buf.data[s]; out[d + 1] = buf.data[s + 1]; out[d + 2] = buf.data[s + 2];
        out[d + 3] = buf.data[s + 3];
      }
    }
  }
}

const outPath = process.argv[2] || path.join(root, 'dist', 'icon.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, encodePNG(size, size, out));
console.log('wrote', outPath, size + 'x' + size);
