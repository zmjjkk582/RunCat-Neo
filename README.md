# RunCat Neo — 黄金小人冲刺

> 一个自己造的"黄金小人"，永远在冲刺，永不停下。

![RunCat Neo](spritesheet.png)

不是跑猫，是跑人。而且是**金色的**。

---

## 这个项目是什么

一个**零图片资源**的像素动画引擎：角色身上的每一个像素都是代码实时算出来的。

- 骨架关键帧定义 8 帧冲刺循环（对角步态，同侧手与腿反相）
- 腿部用 **2D 反向运动学（IK）** 反解膝关节，保证脚永远踩在正确位置
- 手臂用显式肘/腕关键帧（IK 会让肘部反折成一团）
- **Bresenham 粗线段 + 像素圆盘**绘制到 RGBA 缓冲
- 金属描边：先画加粗暗边，再叠亮金本体 → 天然 1px 描边
- 叠压部件用不同色阶（躯干 / 近侧肢体 / 远侧肢体），保证轮廓不粘连

角色只有**冲刺**一种状态——没有站立，没有喘息，没有休息。

## 两种形态

### 1. 网页版（完整场景）

```bash
open index.html
```

夜色城市 + 视差楼群 + 星光 + 速度线 + 里程计。

| 控件 | 说明 |
|---|---|
| 速度 | 0.3× ~ 3× |
| 缩放 | 2× ~ 10× |
| 背景 | 0 ~ 100%（楼群浓度） |
| 残影 | 4 层拖影 |
| 帧表 | 实时查看 8 帧精灵 |

快捷键：`SPACE` 暂停 · `S` 帧表 · `R` 复位

### 2. macOS 桌面悬浮版

```bash
cd desktop && ./build.sh
open "../dist/RunCat Neo.app"
```

透明无边框置顶窗口贴在屏幕底部，**不挡鼠标事件**（`ignoresMouseEvents = true`），像真正的桌面宠物一样待在底层。

菜单栏（🐱）控制：速度 / 尺寸 / 残影 / 暂停 / 窗口置顶 / 退出。

## 文件结构

```
runcat-neo/
├── index.html              网页版（单文件，含全部渲染逻辑）
├── runner.js               像素精灵引擎（零依赖，可单独引用）
├── spritesheet.png         8 帧精灵表（导出产物）
├── export-spritesheet.js   精灵表导出工具（手写 PNG 编码器）
├── preview-frames.js       字符画预览（终端里核对姿态）
└── desktop/
    ├── RunCatNeo.swift     桌面版源码（Swift + WKWebView）
    ├── build.sh            构建脚本 → .app
    └── make-icon.js        从精灵生成应用图标
```

## 开发

```bash
# 语法检查
node --check runner.js && node --check export-spritesheet.js

# 终端里看姿态（字符画）
node preview-frames.js

# 导出精灵表 PNG
node export-spritesheet.js spritesheet.png 8

# 构建桌面版
cd desktop && ./build.sh
```

## 技术要点

**为什么用 IK 而不是手绘关键帧？**
手绘 8 帧需要保证脚始终踩在同一水平线上，帧与帧之间极易漂移。IK 从"脚应该在哪"反推膝盖位置，物理上不可能穿地或悬空。

**为什么手臂不用 IK？**
两段 IK 解有两个镜像解，肘部会随机翻到前面，视觉上变成一根横杆。显式指定肘部位置更可控。

**为什么每层用不同色？**
像素画里，同色部件叠在一起会直接"融化"。躯干 / 近侧肢体 / 远侧肢体必须落在不同明度阶上。

**帧索引为什么要做归一化？**
`Math.floor(t * fps) % FRAMES` 在 `t` 为负或 NaN 时会得到负数索引，`canvas[idx]` 返回 `undefined`，`drawImage` 直接抛错。所有取帧都必须先归一化到 `[0, FRAMES)`。

## 许可

MIT
