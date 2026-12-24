/*
 * RunCat Neo — 像素精灵引擎 v4
 * ------------------------------------------------------------------
 * 零图片资源。所有像素实时生成：
 *   1) 腿用 2D 反向运动学（IK）反解膝关节，保证脚永远踩在正确位置
 *   2) 手臂用显式肘/腕关键帧（IK 会让肘部反折成一团）
 *   3) Bresenham 粗线段 + 像素圆盘绘制到 RGBA 缓冲
 *   4) 金属描边：先画加粗暗边，再叠亮金本体 → 天然 1px 描边
 *   5) 叠压部件用不同色阶（躯干 base / 近侧肢体 limb / 远侧肢体 back）
 *
 * 角色：「黄金小人」。只有冲刺一态，无站立/喘息/休息。
 */
(function (global) {
  'use strict';

  /* ---------- 绘图原语 ---------- */
  function createBuffer(w, h) {
    return { w: w, h: h, data: new Uint8ClampedArray(w * h * 4) };
  }

  function px(buf, x, y, c) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= buf.w || y >= buf.h) return;
    var i = (y * buf.w + x) * 4;
    buf.data[i] = c[0]; buf.data[i + 1] = c[1]; buf.data[i + 2] = c[2];
    buf.data[i + 3] = c[3] === undefined ? 255 : c[3];
  }

  /* 粗线段：Bresenham + 方块笔刷 */
  function line(buf, x0, y0, x1, y1, w, c) {
    x0 = Math.round(x0); y0 = Math.round(y0);
    x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = x1 - x0, dy = y1 - y0;
    var steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    var off = Math.floor((w - 1) / 2);
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      var x = x0 + dx * t, y = y0 + dy * t;
      if (w <= 1) { px(buf, x, y, c); continue; }
      for (var oy = 0; oy < w; oy++) {
        for (var ox = 0; ox < w; ox++) px(buf, x + ox - off, y + oy - off, c);
      }
    }
  }

  /* 实心像素圆 */
  function disc(buf, cx, cy, r, c) {
    var ri = Math.ceil(r);
    for (var y = -ri; y <= ri; y++) {
      for (var x = -ri; x <= ri; x++) {
        if (x * x + y * y <= r * r + 0.2) px(buf, cx + x, cy + y, c);
      }
    }
  }

  /* 实心三角（头发等） */
  function tri(buf, x, y, w, h, c) {
    for (var j = 0; j < h; j++) {
      var ww = Math.max(1, Math.round(w * (1 - j / h)));
      for (var i = 0; i < ww; i++) px(buf, x + i - (ww >> 1), y - j, c);
    }
  }

  /* ---------- 调色板（金属黄金） ---------- */
  var PAL = {
    edge: [70, 41, 4, 255],       // 深褐描边
    back: [163, 108, 16, 255],   // 远侧肢体（暗金）
    base: [224, 160, 32, 255],   // 躯干本体
    limb: [247, 192, 64, 255],   // 近侧肢体：亮一档，叠压时轮廓清晰
    lite: [255, 218, 116, 255],  // 受光面
    hi:   [255, 250, 228, 255],  // 镜面高光
    sash: [112, 70, 9, 255],     // 腰带
    hair: [158, 104, 22, 255],   // 头发
    eye:  [38, 22, 2, 255]       // 眼睛
  };

  /* ---------- 骨架 ---------- */
  var FRAMES = 8;
  var SW = 40, SH = 44;
  var GROUND_Y = 39;
  var HIP = { x: 19, y: 26 };
  var SHOULDER = { x: 21, y: 15 };
  var HEAD = { x: 22.5, y: 8.5, r: 3.2 };
  var THIGH = 8, SHIN = 8;

  /*
   * 单腿 8 帧轨迹：[相对髋的水平偏移, 脚离地高度]
   * f0/f1/f2 支撑期（脚落地）→ f3 蹬伸 → f4 离地 → f5/f6 屈膝高抬 → f7 前探
   * 另一腿取 +4 帧 → 对角步态
   */
  var FOOT = [
    [7, 0], [4, 0], [0, 0], [-4, 1],
    [-7, 4], [-6, 9], [-2, 11], [4, 5]
  ];
  /*
   * 单臂 8 帧关键帧：[肘 x, 肘 y, 腕 x, 腕 y]（相对肩，y 向下为正）
   * 手臂贴身前后摆：肘始终在身体中线附近，腕前后小幅摆动
   * （大幅外甩会让手臂读成横杆，破坏剪影）
   */
  var ARM = [
    [-4, 5, -2, 8], [-3, 4, 0, 7], [-2, 3, 1, 5], [-1, 2, 2, 3],
    [0, 2, 3, 2], [1, 3, 3, 4], [1, 5, 2, 6], [-1, 6, 0, 8]
  ];
  /* 髋部起伏（向上为正）：触地最低，腾空最高 */
  var BOB = [0, 1, 2, 2, 2, 2, 2, 1];

  /* ---------- 2D IK（仅用于腿，求膝） ---------- */
  function solveKnee(hip, foot) {
    var dx = foot.x - hip.x, dy = foot.y - hip.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    var maxD = THIGH + SHIN - 0.001;
    if (d > maxD) { dx *= maxD / d; dy *= maxD / d; d = maxD; }
    if (d < 0.001) { dx = 0.001; dy = 0.001; d = 0.0014; }
    var a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
    var h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
    var ux = dx / d, uy = dy / d;
    var bx = hip.x + a * ux, by = hip.y + a * uy;
    var nx = -uy, ny = ux;
    var j1 = { x: bx + h * nx, y: by + h * ny };
    var j2 = { x: bx - h * nx, y: by - h * ny };
    /* 膝盖朝前（x 大） */
    return j1.x >= j2.x ? j1 : j2;
  }

  /* ---------- 肢体 ---------- */
  function drawLeg(buf, hip, foot, front) {
    var knee = solveKnee(hip, foot);
    var col = front ? PAL.limb : PAL.back;
    /* 脚掌朝前伸出 */
    var toe = { x: foot.x + 3, y: foot.y };
    line(buf, hip.x, hip.y, knee.x, knee.y, 5, PAL.edge);
    line(buf, knee.x, knee.y, foot.x, foot.y, 5, PAL.edge);
    line(buf, foot.x, foot.y, toe.x, toe.y, 5, PAL.edge);
    line(buf, hip.x, hip.y, knee.x, knee.y, 3, col);
    line(buf, knee.x, knee.y, foot.x, foot.y, 3, col);
    line(buf, foot.x, foot.y, toe.x, toe.y, 3, col);
    if (front) line(buf, hip.x + 1, hip.y - 1, knee.x + 1, knee.y - 1, 1, PAL.hi);
  }

  function drawArm(buf, anchor, elbow, hand, front) {
    var col = front ? PAL.limb : PAL.back;
    /* 手臂比腿细一档，避免糊成一团 */
    line(buf, anchor.x, anchor.y, elbow.x, elbow.y, 4, PAL.edge);
    line(buf, elbow.x, elbow.y, hand.x, hand.y, 4, PAL.edge);
    line(buf, anchor.x, anchor.y, elbow.x, elbow.y, 2, col);
    line(buf, elbow.x, elbow.y, hand.x, hand.y, 2, col);
    /* 拳 */
    disc(buf, hand.x, hand.y, front ? 1.8 : 1.4, front ? PAL.lite : col);
    if (front) line(buf, anchor.x + 1, anchor.y - 1, elbow.x + 1, elbow.y - 1, 1, PAL.hi);
    else disc(buf, hand.x, hand.y, 1, PAL.edge);
  }

  /* ---------- 单帧 ---------- */
  function renderFrame(index) {
    var buf = createBuffer(SW, SH);
    var f = ((index % FRAMES) + FRAMES) % FRAMES;
    var bob = BOB[f];
    var hip = { x: HIP.x, y: HIP.y - bob };
    var sh = { x: SHOULDER.x, y: SHOULDER.y - bob };
    var head = { x: HEAD.x, y: HEAD.y - bob };

    var fb = FOOT[(f + 4) % FRAMES];
    var ff = FOOT[f];
    var ab = ARM[(f + 4) % FRAMES];
    var af = ARM[f];

    /* 远侧肢体（先画 → 被躯干压住，产生纵深） */
    drawLeg(buf, hip, { x: hip.x + fb[0], y: GROUND_Y - fb[1] }, false);
    drawArm(buf,
      { x: sh.x - 2, y: sh.y + 1 },
      { x: sh.x - 2 + ab[0], y: sh.y + ab[1] },
      { x: sh.x - 2 + ab[2], y: sh.y + ab[3] }, false);

    /* 躯干：腰 → 胸 两段，梯形收窄 */
    var waist = { x: hip.x - 1, y: hip.y - 5 };
    var chest = { x: sh.x - 1, y: sh.y + 2 };
    line(buf, hip.x, hip.y, waist.x, waist.y, 6, PAL.edge);
    line(buf, waist.x, waist.y, chest.x, chest.y, 6, PAL.edge);
    line(buf, hip.x, hip.y, waist.x, waist.y, 4, PAL.base);
    line(buf, waist.x, waist.y, chest.x, chest.y, 4, PAL.base);
    /* 胸口金属反光 */
    line(buf, chest.x + 1, chest.y, chest.x + 1, chest.y + 3, 1, PAL.lite);
    /* 腰带 */
    line(buf, waist.x - 2, waist.y, waist.x + 1, waist.y, 3, PAL.sash);
    /* 肩 */
    line(buf, sh.x - 2, sh.y, sh.x + 2, sh.y, 5, PAL.edge);
    line(buf, sh.x - 2, sh.y, sh.x + 2, sh.y, 3, PAL.base);

    /* 颈 */
    line(buf, sh.x, sh.y + 1, head.x, head.y + 2, 4, PAL.edge);
    line(buf, sh.x, sh.y + 1, head.x, head.y + 2, 2, PAL.base);

    /* 头 */
    disc(buf, head.x, head.y, HEAD.r + 1.0, PAL.edge);
    disc(buf, head.x, head.y, HEAD.r, PAL.base);
    /* 头发：向后（左侧）飘，像被风阻往后压 */
    var ah = ((f % 4) < 2) ? 0 : 1;
    tri(buf, Math.round(head.x - 1 - ah), Math.round(head.y - 1), 3, 3, PAL.edge);
    tri(buf, Math.round(head.x - 1 - ah), Math.round(head.y - 1), 2, 2, PAL.hair);
    /* 眼睛：仅一个朝前的深色点 */
    px(buf, Math.round(head.x + 2), Math.round(head.y), PAL.eye);
    /* 颞侧镜面反光 */
    px(buf, Math.round(head.x - 2), Math.round(head.y - 1), PAL.hi);
    px(buf, Math.round(head.x - 2), Math.round(head.y), PAL.lite);

    /* 近侧肢体 */
    drawLeg(buf, hip, { x: hip.x + ff[0], y: GROUND_Y - ff[1] }, true);
    drawArm(buf,
      { x: sh.x + 1, y: sh.y + 1 },
      { x: sh.x + af[0], y: sh.y + af[1] },
      { x: sh.x + af[2], y: sh.y + af[3] }, true);

    return buf;
  }

  function buildFrames() {
    var out = [];
    for (var i = 0; i < FRAMES; i++) out.push(renderFrame(i));
    return out;
  }

  function frameToImageData(buf) {
    return new ImageData(new Uint8ClampedArray(buf.data), buf.w, buf.h);
  }

  global.RunCatPixel = {
    buildFrames: buildFrames,
    renderFrame: renderFrame,
    frameToImageData: frameToImageData,
    FRAMES: FRAMES, SW: SW, SH: SH, GROUND_Y: GROUND_Y
  };
})(typeof window !== 'undefined' ? window : globalThis);
