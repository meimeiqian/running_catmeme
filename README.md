# 猫 meme 球

一个 3D 小网页：把参考图里的猫 meme 变成一颗圆滚滚的球形猫，WASD 移动、鼠标转视角、空格跳跃。场景可以在网页里切换：圣诞房间、白色原野；角色也可以切换：原版、妙脆角。

在线试玩：<https://meimeiqian.github.io/running_catmeme/>

## 操作

| 按键 | 作用 |
| --- | --- |
| `W` `A` `S` `D` / 方向键 | 移动（相对当前视角） |
| 鼠标 | 转动视角：点击画面后直接转（`Esc` 释放）；也可以按住拖动 |
| 空格 | 跳跃，按住跳得更高 |
| 滚轮 | 拉近 / 拉远 |
| `1` `2` 或右上角按钮 | 切换场景 |
| `R` 或右上角「换一批」 | 给圣诞房间换一批随机障碍 |
| `C` 或左上角按钮 | 切换角色（原版 / 妙脆角） |

## 场景

- **圣诞房间**（默认）：木地板、地毯、挂着灯串和花环的墙、壁炉、窗外雪夜、墙角的大圣诞树和扶手椅。原来的长方体障碍按位置随机换成圣诞树和礼物盒（单个、堆叠、圆形），每次打开都不一样；网址加 `?seed=数字` 可以固定布局。
- **白色原野**：最初的那个场景，原样保留：白底、淡网格、圆形场地、不规则长方体障碍。

## 角色

- **原版**（默认）：原来的猫 meme，棕色的毛，圆角锥形的猫耳。
- **妙脆角**：同一只球形猫，身体和运动（走、滚、跳、挤压）完全一样；换成参考图里的灰白小猫，耳朵是两只立体的妙脆角。

两个角色在加载时都建好，切换时只换外观，姿态原样接过来：走到一半、滚到一半切换都不会打断。

当前场景和角色记在网址的 `#` 后面（`#christmas/bugle`、`#white/classic`），刷新后还在。

## 特点

- **球形猫**：参考图投影成身体正面的贴图，配立体耳朵、四肢和尾巴；起跳、落地、撞墙时会挤压形变。
- **走与滚**：速度 0–10 时直立着走，超过 10 整只猫像球一样滚起来（耳朵、四肢、尾巴收进身体），速度上限 25。
- **黄色光效拖尾**：移动时身后拖出一条短时长的黄色光带，越快越亮。
- **碰撞反弹**：撞到障碍物或场地边界时，按速度的大小和方向反弹；礼物盒可以跳上去。
- **镜头**：圣诞房间里镜头不会穿墙、被障碍物挡住时会自动抬高视角；帧率跟不上时自动降低渲染分辨率。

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
  main.js               场景与角色切换、键盘鼠标输入、相机、拖尾与光效
  cat.js                球形猫：角色外观表、贴图烘焙、耳朵 / 四肢 / 尾巴、走与滚的切换、挤压形变
  physics.js            物理：移动、跳跃、球与长方体 / 圆柱体的碰撞反弹（纯逻辑，可单独测试）
  trail.js              黄色拖尾与光点
  level.js              障碍物布局：原始长方体、房间固定装饰、按种子随机生成的圣诞道具
  scene/
    index.js            场景注册表
    christmas.js        圣诞房间场景
    white.js            白色原野场景
    room.js             房间：地板、墙、吊顶、壁炉、窗、门、灯串等
    props.js            圣诞树、礼物盒模型
    textures.js         运行时画出来的贴图（木地板、墙面、包装纸等）
    geo.js              建模小工具
  index.template.html   页面模板
assets/
  cat.png               原始参考图
  cat-face.png          贴图源（由参考图放大并重建透明通道得到）
  cat-bugle.png         妙脆角角色的参考图（运行时把图上的妙脆角抹掉，耳朵由 3D 模型来做）
tests/                  单元测试（node --test）
tools/serve.mjs         本地预览服务器
build.mjs               用 esbuild 打包并内联成单个 HTML
```

## 常用调整

- 速度上限、加速度、反弹力度：`src/physics.js` 里的 `TUNING`
- 走与滚的切换速度：`src/cat.js` 顶部的 `ROLL_START`、`ROLL_STOP`
- 原始长方体障碍：`src/level.js` 里的 `BOXES`
- 圣诞房间的大小、壁炉、墙角大树：`src/level.js` 里的 `ROOM`
- 圣诞树 / 礼物盒的比例：`src/level.js` 里的 `makeProp`

## 新增一个场景

1. 在 `src/scene/` 下新建一个模块，导出 `{ id, name, create(ctx) }`。`create` 返回：

   ```js
   {
     id, name,
     group,        // THREE.Group：场景里的全部模型和灯光
     world,        // createWorld(碰撞体, 边界) 的返回值
     background,   // scene.background
     fog,          // scene.fog，可以是 null
     camera,       // 镜头约束；null 表示不限制。房间：{ half, height, margin, minDist, clear }
     update(dt, time),
     reseed(seed), // 可选：换一批随机布局（右上角会出现「换一批」按钮）
   }
   ```

   `ctx` 是 `{ aniso, seed }`。

2. 在 `src/scene/index.js` 的 `SCENES` 里加上它。右上角会多出一个按钮，数字键也自动多一个。

`src/scene/christmas.js` 和 `src/scene/white.js` 可以直接当模板。

## 新增一个角色

1. 把参考图放进 `assets/`，在 `src/main.js` 里导入，并在 `faces` 里登记。
2. 在 `src/cat.js` 的 `LOOKS` 里加一项：脸在球面上的投影位置（`face`）、轮廓处的淡出范围（`fade`）、毛色（`body` / `patch` / `stripe` / `patches`）、描边色（`outline`）、耳朵类型（`ears`）、贴图源预处理（`prepare`）。
3. 在 `src/cat.js` 的 `CHARACTERS` 里加上它，左上角会多出一个按钮。

`classic` 和 `bugle` 可以直接当模板。身体和运动是共用的，角色之间只有外观不同。
