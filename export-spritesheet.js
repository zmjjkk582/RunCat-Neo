/*
 * 离线工具：把 8 帧渲染成 PNG 精灵表，用于人工/视觉核对造型。
 * 零依赖：手写 PNG 编码（Node 内置 zlib）。
 * 用法: node export-spritesheet.js [out.png] [scale]
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------- 最小 PNG 编码器 ---------- */
function crc32(buf) {
  let c, table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------- 载入引擎 ---------- */
const src = fs.readFileSync(path.join(__dirname, 'runner.js'), 'utf8');
const g = { ImageData: class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } } };
new Function('globalThis', src)(g);

const P = g.RunCatPixel;
const frames = P.buildFrames();
const scale = parseInt(process.argv[3] || '8', 10);
const outPath = process.argv[2] || path.join(__dirname, 'spritesheet.png');

/* 精灵表布局：8 帧横排 + 地面线 + 底部留白 */
const pad = 4;
const cellW = (P.SW + pad) * scale, cellH = (P.SH + pad) * scale;
const W = cellW * P.FRAMES, H = cellH;
const out = Buffer.alloc(W * H * 4, 0);

/* 背景：深色棋盘格，便于看清描边 */
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const c = (((x >> 3) + (y >> 3)) & 1) ? 40 : 28;
    out[i] = c; out[i + 1] = c; out[i + 2] = c + 6; out[i + 3] = 255;
  }
}

frames.forEach((buf, fi) => {
  const ox = fi * cellW + (pad >> 1) * scale, oy = (pad >> 1) * scale;
  for (let y = 0; y < buf.h; y++) {
    for (let x = 0; x < buf.w; x++) {
      const s = (y * buf.w + x) * 4;
      if (buf.data[s + 3] === 0) continue;
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const dx = ox + x * scale + sx, dy = oy + y * scale + sy;
          if (dx >= W || dy >= H) continue;
          const d = (dy * W + dx) * 4;
          out[d] = buf.data[s]; out[d + 1] = buf.data[s + 1];
          out[d + 2] = buf.data[s + 2]; out[d + 3] = buf.data[s + 3];
        }
      }
    }
  }
  /* 地面参考线 */
  const gy = oy + P.GROUND_Y * scale;
  for (let x = 0; x < cellW; x++) {
    const dx = fi * cellW + x;
    if (dx >= W) continue;
    for (let k = 0; k < scale; k++) {
      const d = ((gy + k) * W + dx) * 4;
      if (d + 3 < out.length) { out[d] = 70; out[d + 1] = 90; out[d + 2] = 120; out[d + 3] = 255; }
    }
  }
});

fs.writeFileSync(outPath, encodePNG(W, H, out));
console.log('wrote', outPath, W + 'x' + H, 'scale=' + scale);
