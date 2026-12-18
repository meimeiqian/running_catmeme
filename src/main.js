// 猫 meme 球：3D 小场景。
// WASD 移动（相对当前视角）、鼠标转视角、空格跳跃、黄色拖尾、障碍反弹。
// 场景（圣诞房间、白色原野）可以在右上角切换，或者按数字键。
// 角色（原版、妙脆角）可以在左上角切换，或者按 C。
// 装扮（圣诞帽等）点左上角的「装扮」按钮选；所有角色共用一套衣服，每个角色各自记自己穿的那件。
// 猫静止满 10 秒会做一遍待机动作（对应参考视频里的动作和表情），再静止 10 秒又做；任何输入都会打断。
import * as THREE from 'three';
import { BALL_RADIUS, createBall, stepBall, castCameraRay, obstacleDistance } from './physics.js';
import { Cat, CHARACTERS, bakeBodyTexture, loadImage } from './cat.js';
import { IDLE_DELAY, ACTS } from './idle.js';
import { createFace } from './face.js';
import { createTouchControls, LOOK_SPEED } from './touch.js';
import { OUTFIT_SERIES, findOutfit, buildOutfit } from './outfit.js';
import { Trail, Sparks, makeGlowTexture } from './trail.js';
import { SCENES, DEFAULT_SCENE } from './scene/index.js';
import catFaceUrl from '../assets/cat-face.png';
import bugleFaceUrl from '../assets/cat-bugle.png';
import hat01 from '../assets/hats/xmas-01.png';
import hat02 from '../assets/hats/xmas-02.png';
import hat03 from '../assets/hats/xmas-03.png';
import hat04 from '../assets/hats/xmas-04.png';
import hat05 from '../assets/hats/xmas-05.png';
import hat06 from '../assets/hats/xmas-06.png';
import hat07 from '../assets/hats/xmas-07.png';
import hat08 from '../assets/hats/xmas-08.png';
import hat09 from '../assets/hats/xmas-09.png';
import hat10 from '../assets/hats/xmas-10.png';
import hat11 from '../assets/hats/xmas-11.png';
import hat12 from '../assets/hats/xmas-12.png';

// 衣服 id → 贴图地址（面板里的缩略图也用它）
const outfitImages = {
  'xmas-01': hat01,
  'xmas-02': hat02,
  'xmas-03': hat03,
  'xmas-04': hat04,
  'xmas-05': hat05,
  'xmas-06': hat06,
  'xmas-07': hat07,
  'xmas-08': hat08,
  'xmas-09': hat09,
  'xmas-10': hat10,
  'xmas-11': hat11,
  'xmas-12': hat12,
};
const outfitTextures = new Map(); // 衣服 id → THREE.Texture

const STEP = 1 / 240;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const rand = (a, b) => a + Math.random() * (b - a);

const app = document.getElementById('app');
const canvas = document.getElementById('stage');
const stickEl = document.getElementById('stick');
const knobEl = document.getElementById('stick-knob');
const jumpEl = document.getElementById('jump');
const speedEl = document.getElementById('speed');
const lockTip = document.getElementById('lock-tip');
const failEl = document.getElementById('fail');
const sceneList = document.getElementById('scene-list');
const catList = document.getElementById('cat-list');
const rerollBtn = document.getElementById('reroll');
const outfitBtn = document.getElementById('outfit-btn');
const outfitPanel = document.getElementById('outfit-panel');
const outfitCatEl = document.getElementById('outfit-cat');
const outfitSeriesEl = document.getElementById('outfit-series');
const outfitItemsEl = document.getElementById('outfit-items');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  failEl.hidden = false;
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

// —— 动态分辨率：帧率跟不上时自动调低渲染像素比（只降不升，避免来回跳）——
const MAX_RATIO = renderer.getPixelRatio();
let warmup = 90; // 开头几帧在编译着色器，不算
let slow = 0;
function tuneQuality(dt) {
  if (warmup > 0) {
    warmup--;
    return;
  }
  if (dt <= 0 || dt > 0.25) return; // 切到后台再回来的那一帧不算
  slow = dt > 1 / 45 ? slow + 1 : Math.max(0, slow - 2);
  const ratio = renderer.getPixelRatio();
  if (slow > 45 && ratio > 0.75) {
    renderer.setPixelRatio(Math.max(0.75, ratio * 0.8));
    resize();
    slow = 0;
  }
}

// —— 场景：具体内容由 scene/ 下的场景模块提供，这里只管切换 ——
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
const view = { yaw: 0, pitch: 0.3, dist: 11, distTarget: 11, clip: Infinity, lift: 0 };
const camTarget = new THREE.Vector3(0, BALL_RADIUS, 0);

// 随机种子：网址里带 ?seed=数字 时固定布局，否则每次打开都随机
const seedParam = Number.parseInt(new URLSearchParams(window.location.search).get('seed') ?? '', 10);
let seed = Number.isFinite(seedParam) ? seedParam : Math.floor(Math.random() * 0x7fffffff);
// 调试用：?touch=1 强制显示触控界面，?rot=1 强制把界面转成横屏（平时竖着拿手机才会转）
const forceTouch = /[?&]touch=1\b/.test(window.location.search);
const forceRot = /[?&]rot=1\b/.test(window.location.search);

const instances = new Map(); // 场景实例缓存：切回来时不用重建
let current = null;

// —— 拖尾与光效 ——
const trail = new Trail(scene, { max: 128 }); // 速度更快后采样点更多，缓冲区相应加大
const sparks = new Sparks(scene);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, depthWrite: false, opacity: 0 }));
halo.scale.set(4.6, 4.6, 1);
scene.add(halo);
const glowLight = new THREE.PointLight(0xffd21a, 0, 11, 1.8);
scene.add(glowLight);

// —— 物理状态 ——
const ball = createBall();
const input = { x: 0, z: 0, jumpHeld: false, jumpPressed: false, boost: false };
const events = [];

// —— 触控（手机横屏）：左下摇杆移动、右下按钮跳跃、在画面上滑动转视角 ——
const touch = createTouchControls({
  stick: stickEl,
  knob: knobEl,
  jump: jumpEl,
  canvas,
  onLook: (dx, dy) => {
    view.yaw -= dx * LOOK_SPEED;
    view.pitch = clamp(view.pitch + dy * LOOK_SPEED, 0.04, 1.45);
  },
  onGrab: () => setOutfitPanelOpen(false),
});
let facing = 0; // 猫的朝向（0 = 面向 +Z，也就是初始相机方向）
const cats = new Map(); // 角色实例：加载时全部建好，切换时只切 visible
let cat = null; // 当前角色

// —— 待机动作：静止满 IDLE_DELAY 秒就做一遍对应参考视频里的动作和表情；任何输入或移动都会立刻打断 ——
//    做完一遍之后重新计时，所以只要一直不动，就每隔 IDLE_DELAY 秒做一次。
const TURN_TIME = 0.6; // 动作开头用这么久把脸转向镜头，之后朝向锁定（转视角不会带着猫转）
const faces = new Map(); // 角色 id → 表情覆盖层（src/face.js）
const idle = { stillFor: 0, t: -1, dropped: false };

/** 停掉待机动作：姿势收回去、表情收起、耳朵长回来，并重新开始计时。 */
function stopAct() {
  idle.t = -1;
  idle.dropped = false;
  idle.stillFor = 0;
  if (!cat) return;
  cat.setAct(null);
  cat.restoreEars();
  const face = faces.get(cat.id);
  if (face) face.clear();
}

/**
 * 每帧推进待机动作。
 * @param {number} dt
 * @param {boolean} moving 猫正在动（按着方向键 / 跳 / 不落地 / 还在滑行）
 */
function updateIdle(dt, moving) {
  if (moving) {
    stopAct();
    return;
  }
  if (idle.t < 0) {
    idle.stillFor += dt;
    if (idle.stillFor < IDLE_DELAY) return;
    if (!ACTS[cat.id]) return;
    idle.stillFor = 0;
    idle.t = 0;
    idle.dropped = false;
  }
  const act = ACTS[cat.id];
  idle.t += dt;
  if (idle.t >= act.duration) {
    stopAct(); // 做完了：再静止 IDLE_DELAY 秒又会做
    return;
  }
  const pose = act.pose(idle.t);
  cat.setAct(pose);
  const face = faces.get(cat.id);
  if (face) face.set(pose);
  if (pose.dropEars && !idle.dropped) {
    idle.dropped = true;
    cat.dropEars();
  }
  if (idle.t < TURN_TIME) facing = lerpAngle(facing, view.yaw, 1 - Math.exp(-dt * 10));
}

// —— 角色切换 ——
const catButtons = CHARACTERS.map((def) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = def.name;
  b.title = '按 C 切换角色';
  b.dataset.cat = def.id;
  b.addEventListener('click', () => {
    setCharacter(def.id);
    b.blur(); // 不留焦点：否则之后按空格跳跃会再次触发这个按钮
  });
  catList.appendChild(b);
  return b;
});

/** 切换到某个角色（id 不存在时用第一个）。身体和运动完全一样，只换外观。 */
function setCharacter(id) {
  const def = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
  const next = cats.get(def.id);
  if (!next || next === cat) return;
  stopAct(); // 换角色：待机动作不跨角色
  const prev = cat;
  if (prev) {
    prev.root.visible = false;
    prev.wear.visible = false;
  }
  cat = next;
  cat.root.visible = true;
  cat.wear.visible = true;
  // 姿态原样接过来（走到一半、滚到一半都不打断），再弹一下表示换了角色
  if (prev) {
    cat.copyState(prev);
    cat.setFacing(facing);
    cat.squash(0, 1, 0, -0.2);
  } else {
    cat.reset();
  }
  for (const b of catButtons) b.classList.toggle('on', b.dataset.cat === def.id);
  refreshOutfitPanel();
  writeHash();
}

// —— 装扮：所有角色共用一套衣服，每个角色各自记自己穿的是哪件（null = 原皮肤） ——
const outfitChoice = new Map(); // 角色 id → 衣服 id
const worn = new Map(); // "角色 id/衣服 id" → 衣服模型（同一件衣服每个角色各一份，换回来时不用重建）
let outfitSeriesId = OUTFIT_SERIES[0].id;

/** 给当前角色穿上某件衣服（id 为空或不存在就是脱下，回到原皮肤）。 */
function setOutfit(id) {
  if (!cat) return;
  const found = findOutfit(id);
  const item = found ? found.item : null;
  outfitChoice.set(cat.id, item ? item.id : null);
  if (!item) {
    cat.setOutfit(null);
  } else {
    const key = `${cat.id}/${item.id}`;
    let obj = worn.get(key);
    if (!obj) {
      obj = buildOutfit(item, { map: outfitTextures.get(item.id) });
      worn.set(key, obj);
    }
    cat.setOutfit(obj);
  }
  refreshOutfitPanel();
  writeHash();
}

/** 面板里的系列标签（只有一系列时就一个标签，以后可以加更多系列）。 */
function buildOutfitPanel() {
  outfitSeriesEl.textContent = '';
  for (const series of OUTFIT_SERIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = series.name;
    b.dataset.series = series.id;
    b.addEventListener('click', () => {
      outfitSeriesId = series.id;
      refreshOutfitPanel();
      b.blur();
    });
    outfitSeriesEl.appendChild(b);
  }
  refreshOutfitPanel();
}

/** 按当前角色、当前系列重画面板：原皮肤 + 该系列的全部衣服。 */
function refreshOutfitPanel() {
  const chosen = cat ? outfitChoice.get(cat.id) : null;
  const def = CHARACTERS.find((c) => cat && c.id === cat.id);
  outfitCatEl.textContent = def ? def.name : '';
  for (const b of outfitSeriesEl.children) b.classList.toggle('on', b.dataset.series === outfitSeriesId);
  const series = OUTFIT_SERIES.find((s) => s.id === outfitSeriesId) || OUTFIT_SERIES[0];
  outfitItemsEl.textContent = '';
  const tile = (id, name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tile';
    b.dataset.outfit = id || '';
    b.title = name;
    if (id && outfitImages[id]) {
      const img = document.createElement('img');
      img.src = outfitImages[id];
      img.alt = '';
      b.appendChild(img);
    }
    const label = document.createElement('span');
    label.textContent = name;
    b.appendChild(label);
    b.classList.toggle('on', (id || null) === (chosen || null));
    b.addEventListener('click', () => {
      setOutfit(id);
      b.blur();
    });
    outfitItemsEl.appendChild(b);
  };
  tile(null, '原皮肤');
  for (const item of series.items) tile(item.id, item.name);
}

function setOutfitPanelOpen(open) {
  outfitPanel.hidden = !open;
  outfitBtn.setAttribute('aria-expanded', String(open));
  outfitBtn.classList.toggle('on', open);
}
outfitBtn.addEventListener('click', () => {
  setOutfitPanelOpen(outfitPanel.hidden);
  outfitBtn.blur(); // 不留焦点：否则之后按空格跳跃会再次触发这个按钮
});

/** 把场景、角色和当前角色穿的衣服记在网址的 # 后面（#场景/角色/衣服），刷新后还在。 */
function writeHash() {
  if (!current) return;
  const outfit = cat ? outfitChoice.get(cat.id) : null;
  try {
    window.history.replaceState(null, '', `#${current.id}/${cat ? cat.id : CHARACTERS[0].id}${outfit ? `/${outfit}` : ''}`);
  } catch {
    /* 个别环境下不允许改地址栏，忽略 */
  }
}

// —— 场景切换 ——
const sceneButtons = SCENES.map((def, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = def.name;
  b.title = `按 ${i + 1} 切换`;
  b.dataset.scene = def.id;
  b.addEventListener('click', () => {
    setScene(def.id);
    b.blur(); // 不留焦点：否则之后按空格跳跃会再次触发这个按钮
  });
  sceneList.appendChild(b);
  return b;
});
rerollBtn.addEventListener('click', () => {
  reroll();
  rerollBtn.blur();
});

/** 把猫放回出生点，视角也回到初始位置。 */
function resetBall() {
  ball.pos.set(0, BALL_RADIUS, 0);
  ball.vel.set(0, 0, 0);
  ball.grounded = true;
  ball.jumping = false;
  ball.bounceLock = 0;
  ball.jumpBuffer = 0;
  input.jumpPressed = false;
  input.boost = false;
  movePhase = 0;
  walkKey = null;
  releasedFor = 0;
  facing = 0;
  stopAct();
  if (cat) cat.reset();
  view.yaw = 0;
  view.pitch = 0.3;
  view.dist = view.distTarget = 11;
  view.clip = Infinity;
  view.lift = 0;
  camTarget.copy(ball.pos);
  trail.samples.length = 0;
  glow = 0;
  sparkAcc = 0;
  events.length = 0;
}

/** 切换到某个场景（id 不存在时用第一个）。场景实例只创建一次，之后复用。 */
function setScene(id) {
  const def = SCENES.find((s) => s.id === id) || SCENES[0];
  let inst = instances.get(def.id);
  if (!inst) {
    inst = def.create({ aniso: renderer.capabilities.getMaxAnisotropy(), seed });
    instances.set(def.id, inst);
  }
  if (current && current !== inst) scene.remove(current.group);
  current = inst;
  scene.add(inst.group);
  scene.background = inst.background;
  scene.fog = inst.fog || null;
  resetBall();
  for (const b of sceneButtons) b.classList.toggle('on', b.dataset.scene === inst.id);
  rerollBtn.hidden = typeof inst.reseed !== 'function';
  writeHash();
}

/** 换一批随机障碍（只有支持 reseed 的场景才有这个按钮）。 */
function reroll() {
  if (!current || typeof current.reseed !== 'function') return;
  seed = Math.floor(Math.random() * 0x7fffffff);
  current.reseed(seed);
  resetBall();
}

// —— 键盘 ——
const keys = new Set();
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
// 走 / 滚靠"同一个方向键按了几次"决定：按一次只走路（恒速），松开后很快再按同一个键才开始滚
const REPRESS_WINDOW = 0.5; // 松开方向键后这么久之内再按同一个键，算"再按一次"；超过就又从走路开始
let movePhase = 0; // 0 = 还没按（站着），1 = 已按一次（走路），2 = 再按一次（滚）
let walkKey = null; // 第一次按的是哪个方向键
let releasedFor = 0; // 方向键已经松开多久了
function anyMoveKeyHeld() {
  for (const k of keys) if (MOVE_KEYS.has(k)) return true;
  return false;
}
/** 方向键按下（不含长按的自动重复）：松开后 0.5 秒内再按同一个键就是第二次。 */
function pressMove(code) {
  if (movePhase === 1 && code === walkKey && !anyMoveKeyHeld() && releasedFor <= REPRESS_WINDOW) {
    movePhase = 2; // 同一个键连按两次 → 滚
  } else if (movePhase !== 2) {
    movePhase = 1; // 第一次按、换了键、或者隔得太久 → 走路
    walkKey = code;
  }
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (MOVE_KEYS.has(e.code)) pressMove(e.code);
  keys.add(e.code);
  if (e.code === 'Space') input.jumpPressed = true;
  if (/^Digit[1-9]$/.test(e.code)) {
    const def = SCENES[Number(e.code.slice(5)) - 1];
    if (def) setScene(def.id);
  }
  if (e.code === 'KeyR') reroll();
  if (e.code === 'Escape') setOutfitPanelOpen(false);
  if (e.code === 'KeyC') {
    const i = CHARACTERS.findIndex((c) => cat && c.id === cat.id);
    setCharacter(CHARACTERS[(i + 1) % CHARACTERS.length].id);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  touch.release();
});

// —— 触控界面的启用与横屏 ——
// 手机 / 平板一开始就启用；带触摸屏的电脑等到真的用手指碰了再切（键盘和鼠标照常可用）
function enableTouch() {
  if (touch.state.on) return;
  touch.enable();
  updateLayout();
}
window.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'touch') enableTouch();
  },
  true,
);
document.addEventListener('contextmenu', (e) => {
  if (touch.state.on) e.preventDefault(); // 长按不要弹出菜单
});
document.addEventListener('gesturestart', (e) => e.preventDefault()); // iOS：不让双指缩放页面

// 第一次手指抬起时（浏览器只在这种时候才允许全屏）尝试全屏 + 锁定横屏；
// 浏览器不支持或拒绝时不用管：竖着拿手机，样式会把整个界面转成横屏。
let askedLandscape = false;
async function lockLandscape() {
  if (askedLandscape) return;
  askedLandscape = true;
  try {
    if (!document.fullscreenElement && typeof document.documentElement.requestFullscreen === 'function') {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch {
    /* 不让全屏 */
  }
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') await screen.orientation.lock('landscape');
  } catch {
    /* 不让锁定方向 */
  }
}
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') lockLandscape();
});

function readInput() {
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const sin = Math.sin(view.yaw);
  const cos = Math.cos(view.yaw);
  // 相机在目标的 (sin, cos) 方向上：前 = (-sin, -cos)，右 = (cos, -sin)
  let x = -sin * f + cos * r;
  let z = -cos * f - sin * r;
  // 触控摇杆：x 右、y 前，按推杆的幅度走（推得浅走得慢）
  const s = touch.state.stick;
  if (s.x !== 0 || s.y !== 0) {
    x = cos * s.x - sin * s.y;
    z = -sin * s.x - cos * s.y;
  }
  const l = Math.hypot(x, z);
  if (l > 1) {
    x /= l;
    z /= l;
  } else if (l < 1e-6) {
    x = 0;
    z = 0;
  }
  input.x = x;
  input.z = z;
  input.jumpHeld = keys.has('Space') || touch.state.jumpHeld;
  if (touch.state.jumpPressed) {
    input.jumpPressed = true;
    touch.state.jumpPressed = false;
  }
}

// —— 鼠标：点击画面锁定指针后直接转视角；未锁定时按住拖动也能转 ——
const LOCK_TIP = '点击画面，用鼠标控制视角（Esc 释放）';
const DRAG_TIP = '按住鼠标拖动可转动视角';
let locked = false;
let dragging = false;
canvas.addEventListener('mousedown', () => {
  if (touch.state.on) return; // 触控界面下画面上的滑动由 touch.js 接管
  dragging = true;
  setOutfitPanelOpen(false); // 点画面就收起装扮面板
});
window.addEventListener('mouseup', () => {
  dragging = false;
});
canvas.addEventListener('click', () => {
  if (touch.state.on) return;
  if (document.pointerLockElement === canvas || !canvas.requestPointerLock) {
    if (!canvas.requestPointerLock) lockTip.textContent = DRAG_TIP;
    return;
  }
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch {
    /* 指针锁定不可用时退回拖动模式 */
  }
  // 浏览器拒绝锁定指针（例如在嵌入面板里）时，提示改为拖动方式
  setTimeout(() => {
    if (document.pointerLockElement !== canvas) lockTip.textContent = DRAG_TIP;
  }, 600);
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  lockTip.textContent = LOCK_TIP;
  lockTip.classList.toggle('hidden', locked);
});
document.addEventListener('mousemove', (e) => {
  if (touch.state.on || (!locked && !dragging)) return;
  view.yaw -= e.movementX * 0.0026;
  view.pitch = clamp(view.pitch + e.movementY * 0.0026, 0.04, 1.45);
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    view.distTarget = clamp(view.distTarget * Math.exp(e.deltaY * 0.0012), 5, 26);
  },
  { passive: false },
);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function resize() {
  // 竖着拿手机时界面整体转了 90°（html.rot）：画布按界面容器自己的宽高渲染
  const w = app.clientWidth || window.innerWidth;
  const h = app.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

/** 竖着拿手机时把整个界面转成横屏显示（样式见 index.template.html 的 html.rot）。 */
function updateLayout() {
  const portrait = window.innerHeight > window.innerWidth;
  document.documentElement.classList.toggle('rot', touch.state.on && (forceRot || portrait));
  resize();
}
window.addEventListener('resize', updateLayout);
window.addEventListener('orientationchange', updateLayout);
updateLayout();

// —— 事件 → 视觉反馈 ——
const debug = { paused: false, log: [] };
function handleEvents() {
  for (const e of events) {
    if (debug.log.length < 400) debug.log.push(e);
    if (e.type === 'jump') {
      cat.squash(0, 1, 0, -0.2); // 起跳拉长
    } else if (e.type === 'land') {
      cat.squash(0, 1, 0, Math.min(0.36, 0.08 + e.speed * 0.02)); // 落地压扁
    } else if (e.type === 'bounce') {
      cat.squash(e.nx, e.ny, e.nz, Math.min(0.34, 0.1 + e.speed * 0.022)); // 沿撞击法线压扁
      const n = 6 + Math.round(Math.min(10, e.speed));
      for (let i = 0; i < n; i++) {
        sparks.emit(e.x, e.y, e.z, e.nx * rand(1, 4) + rand(-2.5, 2.5), e.ny * rand(1, 4) + rand(0.5, 3.5), e.nz * rand(1, 4) + rand(-2.5, 2.5), rand(0.3, 0.55), rand(0.3, 0.55), 0.9);
      }
    }
  }
  events.length = 0;
}

let sparkAcc = 0;
let glow = 0;

const _dir = new THREE.Vector3();
const _aim = { x: 0, y: 0, z: 1, want: 0, blocked: false };
const LIFT_STEP = 0.24; // 被挡住时每次把视角抬高这么多

/**
 * 按给定的俯仰角算镜头：方向（单位向量）和能退到的最远距离。
 * 场景带 camera 约束时（圣诞房间）：镜头不出墙、不穿吊顶——被墙挤短的水平距离用高度补回来；
 * 猫和镜头之间有障碍物时把镜头拉近，并标记 blocked。
 */
function aim(pitch) {
  const cp = Math.cos(pitch);
  const hx = Math.sin(view.yaw);
  const hz = Math.cos(view.yaw);
  _aim.x = hx * cp;
  _aim.y = Math.sin(pitch);
  _aim.z = hz * cp;
  _aim.want = view.dist;
  _aim.blocked = false;
  const c = current.camera;
  if (!c) return _aim;
  const lim = c.half - c.margin;
  let flat = view.dist * cp; // 想要的水平距离
  if (hx > 1e-6) flat = Math.min(flat, (lim - camTarget.x) / hx);
  else if (hx < -1e-6) flat = Math.min(flat, (-lim - camTarget.x) / hx);
  if (hz > 1e-6) flat = Math.min(flat, (lim - camTarget.z) / hz);
  else if (hz < -1e-6) flat = Math.min(flat, (-lim - camTarget.z) / hz);
  flat = Math.max(0, flat);
  let up = Math.sqrt(Math.max(0, view.dist * view.dist - flat * flat));
  up = Math.min(up, Math.max(0, c.height - c.margin - camTarget.y));
  const len = Math.hypot(flat, up);
  if (len > 1e-6) {
    _aim.x = (hx * flat) / len;
    _aim.y = up / len;
    _aim.z = (hz * flat) / len;
  }
  let want = len;
  const reach = want + 0.5;
  const hit = castCameraRay(current.world, camTarget.x, camTarget.y, camTarget.z, _aim.x, _aim.y, _aim.z, reach);
  if (hit < reach) {
    want = Math.max(c.minDist, hit - 0.5);
    _aim.blocked = true;
  }
  // 镜头自己也别贴到障碍物上（树叶比碰撞体略宽）
  let d = want;
  while (d > c.minDist && obstacleDistance(current.world, camTarget.x + _aim.x * d, camTarget.y + _aim.y * d, camTarget.z + _aim.z * d) < c.clear) d -= 0.4;
  _aim.want = Math.max(c.minDist, d);
  return _aim;
}

/**
 * 相机绕着猫转。圣诞房间里，猫和镜头之间有障碍物时，
 * 先试着把视角抬高、从上面看过去；实在不行才把镜头拉近。
 */
function placeCamera(dt) {
  let lift = 0;
  if (aim(view.pitch).blocked) {
    for (let k = 1; k <= 4; k++) {
      if (!aim(Math.min(1.4, view.pitch + LIFT_STEP * k)).blocked) {
        lift = LIFT_STEP * k;
        break;
      }
    }
  }
  view.lift += (lift - view.lift) * (1 - Math.exp(-dt * 7));
  if (Math.abs(lift - view.lift) < 0.002) view.lift = lift;
  const a = aim(Math.min(1.4, view.pitch + view.lift));
  _dir.set(a.x, a.y, a.z);
  const want = a.want;
  // 被挡住时立刻拉近，放开时慢慢退回去
  if (!Number.isFinite(view.clip)) view.clip = want;
  view.clip += (want - view.clip) * (1 - Math.exp(-dt * (want < view.clip ? 24 : 3)));
  const d = Math.min(want, view.clip);
  camera.position.set(camTarget.x + _dir.x * d, camTarget.y + _dir.y * d, camTarget.z + _dir.z * d);
  camera.lookAt(camTarget);
}

function updateVisuals(dt, time) {
  const speedH = Math.hypot(ball.vel.x, ball.vel.z);
  const speed = ball.vel.length();

  // 待机动作：按着方向键、在跳、还没落地、还在滑行都算"在动"
  const moving = input.x !== 0 || input.z !== 0 || input.jumpHeld || input.jumpPressed || !ball.grounded || speedH > 0.5;
  updateIdle(dt, moving);

  // 猫的朝向跟着速度方向平滑转动：走的时候面朝它，从滚动转回来时也朝向它
  if (speedH > 0.8) facing = lerpAngle(facing, Math.atan2(ball.vel.x, ball.vel.z), 1 - Math.exp(-dt * 14));
  cat.root.position.copy(ball.pos);
  cat.setFacing(facing);
  cat.update(dt, { vx: ball.vel.x, vz: ball.vel.z, grounded: ball.grounded, time, roll: input.boost });

  // 黄色拖尾：速度越快越亮
  const k = smoothstep(0.8, 5, speed);
  trail.update(dt, ball.pos, k, camera);
  glow += (k - glow) * (1 - Math.exp(-dt * 12));
  halo.position.copy(ball.pos);
  halo.material.opacity = 0.5 * glow;
  glowLight.position.copy(ball.pos);
  glowLight.intensity = 9 * glow;

  sparkAcc += dt * 34 * k;
  while (sparkAcc >= 1) {
    sparkAcc -= 1;
    sparks.emit(
      ball.pos.x + rand(-0.5, 0.5),
      ball.pos.y + rand(-0.5, 0.4),
      ball.pos.z + rand(-0.5, 0.5),
      -ball.vel.x * 0.08 + rand(-0.6, 0.6),
      -ball.vel.y * 0.08 + rand(-0.2, 0.8),
      -ball.vel.z * 0.08 + rand(-0.6, 0.6),
      rand(0.28, 0.5),
      rand(0.3, 0.62),
      0.75,
    );
  }
  sparks.update(dt);

  // 相机绕着猫转，纵向跟得慢一些，跳跃时能看出高度变化
  const kxz = 1 - Math.exp(-dt * 14);
  camTarget.x += (ball.pos.x - camTarget.x) * kxz;
  camTarget.z += (ball.pos.z - camTarget.z) * kxz;
  camTarget.y += (ball.pos.y - camTarget.y) * (1 - Math.exp(-dt * 5));
  view.dist += (view.distTarget - view.dist) * (1 - Math.exp(-dt * 12));
  placeCamera(dt);

  current.update(dt, time);
  speedEl.textContent = speed.toFixed(1);
}

let last = 0;
let acc = 0;
let time = 0;

/** 推进一帧：读输入 → 物理（固定 1/240 步长）→ 视觉。 */
function advance(dt) {
  time += dt;
  readInput();
  // 松开方向键超过一小段时间就回到"还没按"：只有连着按（松开后很快再按）才算第二次
  if (input.x === 0 && input.z === 0) {
    releasedFor += dt;
    if (releasedFor > REPRESS_WINDOW) movePhase = 0;
  } else {
    releasedFor = 0;
  }
  input.boost = movePhase === 2 || touch.state.stick.roll; // 键盘：连按两次；触控：摇杆推到外圈
  acc += dt;
  while (acc >= STEP) {
    stepBall(ball, input, STEP, current.world, events);
    input.jumpPressed = false;
    acc -= STEP;
  }
  handleEvents();
  updateVisuals(dt, time);
}

function frame(now) {
  requestAnimationFrame(frame);
  // 单帧最多推进 0.1 秒：帧率低于 10 时会变成慢动作，而不是让物理一步跨太远
  const dt = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  if (debug.paused) return;
  tuneQuality(dt);
  advance(dt);
  renderer.render(scene, camera);
}

async function init() {
  const faceUrls = { classic: catFaceUrl, bugle: bugleFaceUrl };
  const images = {};
  await Promise.all([
    ...CHARACTERS.map(async (def) => {
      images[def.id] = await loadImage(faceUrls[def.id]);
    }),
    ...Object.entries(outfitImages).map(async ([id, url]) => {
      const tex = new THREE.Texture(await loadImage(url));
      tex.colorSpace = THREE.SRGBColorSpace;
      outfitTextures.set(id, tex);
    }),
  ]);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const def of CHARACTERS) {
    const bodyTex = bakeBodyTexture(images[def.id], def.id);
    bodyTex.anisotropy = aniso;
    const c = new Cat(bodyTex, def.id);
    const face = createFace(def.id, bodyTex, aniso); // 待机动作的表情覆盖层，平时不显示
    if (face) {
      c.model.add(face.mesh);
      faces.set(def.id, face);
    }
    c.root.visible = false;
    c.wear.visible = false;
    scene.add(c.root, c.wear);
    cats.set(def.id, c);
  }
  buildOutfitPanel();
  if (forceTouch || (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches)) enableTouch();
  // 网址的 # 后面是 #场景/角色/衣服，三段都可以省略
  const [sceneId, catId, outfitId] = window.location.hash.slice(1).split('/');
  setCharacter(catId || CHARACTERS[0].id);
  setOutfit(outfitId || null);
  setScene(sceneId || DEFAULT_SCENE);
  // 调试 / 自动化测试用：paused 时由 tick(dt, n) 逐帧推进，不依赖浏览器的动画帧率
  debug.tick = (dt, n = 1) => {
    for (let i = 0; i < n; i++) advance(dt);
    renderer.render(scene, camera);
  };
  debug.reset = () => {
    resetBall();
    debug.log.length = 0;
    debug.tick(0, 1);
  };
  debug.startAct = () => {
    idle.stillFor = IDLE_DELAY; // 下一帧就开始做动作（调试 / 截图用）
  };
  window.__game = {
    ball,
    view,
    keys,
    input,
    debug,
    idle,
    faces,
    touch,
    setScene,
    setCharacter,
    setOutfit,
    reroll,
    get world() {
      return current.world;
    },
    get scene() {
      return current;
    },
    get seed() {
      return seed;
    },
    get stats() {
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio: renderer.getPixelRatio() };
    },
    get renderer() {
      return renderer;
    },
    get cat() {
      return cat;
    },
    get outfit() {
      return cat ? outfitChoice.get(cat.id) : null;
    },
    get cats() {
      return cats;
    },
    get facing() {
      return facing;
    },
  };
  last = performance.now();
  requestAnimationFrame(frame);
}

init().catch((err) => {
  console.error(err);
  failEl.textContent = `加载失败：${err.message}`;
  failEl.hidden = false;
});
