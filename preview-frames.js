/* 离线预览：把 8 帧渲染成字符画，人工核对姿态是否合理 */
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'runner.js'), 'utf8');
const sandbox = { globalThis: {} };
sandbox.globalThis.ImageData = class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } };
// runner.js 尾部 attach 到 globalThis（node 下 globalThis 即 window 的替代）
new Function('globalThis', src)(sandbox.globalThis);

const P = sandbox.globalThis.RunCatPixel;
const frames = P.buildFrames();
const ramp = ' .:-=+*#%@';

frames.forEach((buf, i) => {
  console.log('--- frame ' + i + ' ---');
  for (let y = 0; y < buf.h; y++) {
    let row = '';
    for (let x = 0; x < buf.w; x++) {
      const o = (y * buf.w + x) * 4;
      if (buf.data[o + 3] === 0) { row += ' '; continue; }
      const lum = (buf.data[o] * 0.4 + buf.data[o + 1] * 0.4 + buf.data[o + 2] * 0.2) / 255;
      row += ramp[Math.min(9, Math.floor(lum * 10))];
    }
    console.log(row.replace(/\s+$/, ''));
  }
});
