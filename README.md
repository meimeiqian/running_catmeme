# 猫 meme 球

一个纯白背景的 3D 小网页：把参考图里的猫 meme 变成一颗圆滚滚的球形猫，WASD 移动、鼠标转视角、空格跳跃。

在线试玩：<https://meimeiqian.github.io/running_catmeme/>

## 操作

| 按键 | 作用 |
| --- | --- |
| `W` `A` `S` `D` / 方向键 | 移动（相对当前视角） |
| 鼠标 | 转动视角：点击画面后直接转（`Esc` 释放）；也可以按住拖动 |
| 空格 | 跳跃，按住跳得更高 |
| 滚轮 | 拉近 / 拉远 |

## 特点

- **球形猫**：参考图投影成身体正面的贴图，配立体耳朵、四肢和尾巴；起跳、落地、撞墙时会挤压形变。
- **走与滚**：速度 0–10 时直立着走，超过 10 整只猫像球一样滚起来（耳朵、四肢、尾巴收进身体），速度上限 25。
- **黄色光效拖尾**：移动时身后拖出一条短时长的黄色光带，越快越亮。
- **不规则长方体障碍**：可以跳过去，也可以落在顶面上。
- **碰撞反弹**：撞到障碍物或场地边界时，按速度的大小和方向反弹。

## 运行

直接双击 `index.html` 即可。它是单个自包含文件，脚本和贴图都内嵌在里面，不需要联网。

想改代码的话（需要 Node.js 20 及以上）：

```bash
npm install
npm run build   # 重新生成 index.html
npm test        # 单元测试
npm run serve   # 本地预览 http://127.0.0.1:8765/
```

## 目录结构

```
index.html              成品：单文件网页（由 npm run build 生成）
src/
  main.js               场景、键盘鼠标输入、相机、拖尾与光效
  cat.js                球形猫：贴图烘焙、耳朵 / 四肢 / 尾巴、走与滚的切换、挤压形变
  physics.js            物理：移动、跳跃、球与长方体的碰撞反弹（纯逻辑，可单独测试）
  trail.js              黄色拖尾与光点
  level.js              障碍物布局
  index.template.html   页面模板
assets/
  cat.png               原始参考图
  cat-face.png          贴图源（由参考图放大并重建透明通道得到）
tests/                  单元测试（node --test）
tools/serve.mjs         本地预览服务器
build.mjs               用 esbuild 打包并内联成单个 HTML
```

## 常用调整

- 速度上限、加速度、反弹力度：`src/physics.js` 里的 `TUNING`
- 走与滚的切换速度：`src/cat.js` 顶部的 `ROLL_START`、`ROLL_STOP`
- 障碍物：`src/level.js`
