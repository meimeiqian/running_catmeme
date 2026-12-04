// 猫 meme 球：白底 3D 小场景。
// WASD 移动（相对当前视角）、鼠标转视角、空格跳跃、黄色拖尾、长方体障碍反弹。
import * as THREE from 'three';
import { BALL_RADIUS, TUNING, createBall, createWorld, stepBall } from './physics.js';
import { Cat, bakeBodyTexture, loadCatFace } from './cat.js';
import { Trail, Sparks, makeGlowTexture } from './trail.js';
import { BOXES } from './level.js';
import catFaceUrl from '../assets/cat-face.png';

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

const canvas = document.getElementById('stage');
const speedEl = document.getElementById('speed');
const lockTip = document.getElementById('lock-tip');
const failEl = document.getElementById('fail');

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

// —— 场景：纯白背景，远处用白雾收边 ——
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);
scene.fog = new THREE.Fog(0xffffff, 46, 130);

const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
const view = { yaw: 0, pitch: 0.3, dist: 11, distTarget: 11 };
const camTarget = new THREE.Vector3(0, BALL_RADIUS, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0xe6dfd5, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 1.25);
sun.position.set(-12, 26, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -44;
sun.shadow.camera.right = 44;
sun.shadow.camera.top = 44;
sun.shadow.camera.bottom = -44;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);

// 地面：本身透明，只接收阴影；再叠一层很淡的网格，方便看出移动
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: 0.13 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(400, 200, 0xe2e5e9, 0xeceef1);
grid.position.y = 0.01;
scene.add(grid);

const ring = new THREE.Mesh(
  new THREE.RingGeometry(TUNING.boundRadius - 0.05, TUNING.boundRadius + 0.05, 180),
  new THREE.MeshBasicMaterial({ color: 0xd3d8df }),
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.02;
scene.add(ring);

// —— 不规则长方体障碍 ——
const boxMats = [0xe9ecf0, 0xe1e5ea, 0xedf0f3].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0 }));
const edgeMat = new THREE.LineBasicMaterial({ color: 0xa9b2be });
BOXES.forEach((b, i) => {
  const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
  const mesh = new THREE.Mesh(geo, boxMats[i % boxMats.length]);
  mesh.position.set(b.x, b.h / 2, b.z);
  mesh.rotation.y = b.yaw;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
  scene.add(mesh);
});

// —— 拖尾与光效 ——
const trail = new Trail(scene, { max: 128 }); // 速度更快后采样点更多，缓冲区相应加大
const sparks = new Sparks(scene);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, depthWrite: false, opacity: 0 }));
halo.scale.set(4.6, 4.6, 1);
scene.add(halo);
const glowLight = new THREE.PointLight(0xffd21a, 0, 11, 1.8);
scene.add(glowLight);

// —— 物理状态 ——
const world = createWorld(BOXES);
const ball = createBall();
const input = { x: 0, z: 0, jumpHeld: false, jumpPressed: false };
const events = [];
let facing = 0; // 猫的朝向（0 = 面向 +Z，也就是初始相机方向）
let cat = null;

// —— 键盘 ——
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') input.jumpPressed = true;
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function readInput() {
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const sin = Math.sin(view.yaw);
  const cos = Math.cos(view.yaw);
  // 相机在目标的 (sin, cos) 方向上：前 = (-sin, -cos)，右 = (cos, -sin)
  let x = -sin * f + cos * r;
  let z = -cos * f - sin * r;
  const l = Math.hypot(x, z);
  if (l > 1e-6) {
    x /= l;
    z /= l;
  } else {
    x = 0;
    z = 0;
  }
  input.x = x;
  input.z = z;
  input.jumpHeld = keys.has('Space');
}

// —— 鼠标：点击画面锁定指针后直接转视角；未锁定时按住拖动也能转 ——
const LOCK_TIP = '点击画面，用鼠标控制视角（Esc 释放）';
const DRAG_TIP = '按住鼠标拖动可转动视角';
let locked = false;
let dragging = false;
canvas.addEventListener('mousedown', () => {
  dragging = true;
});
window.addEventListener('mouseup', () => {
  dragging = false;
});
canvas.addEventListener('click', () => {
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
  if (!locked && !dragging) return;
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
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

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

function updateVisuals(dt, time) {
  const speedH = Math.hypot(ball.vel.x, ball.vel.z);
  const speed = ball.vel.length();

  // 猫的朝向跟着速度方向平滑转动：走的时候面朝它，从滚动转回来时也朝向它
  if (speedH > 0.8) facing = lerpAngle(facing, Math.atan2(ball.vel.x, ball.vel.z), 1 - Math.exp(-dt * 14));
  cat.root.position.copy(ball.pos);
  cat.setFacing(facing);
  cat.update(dt, { vx: ball.vel.x, vz: ball.vel.z, grounded: ball.grounded, time });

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
  const cp = Math.cos(view.pitch);
  camera.position.set(
    camTarget.x + Math.sin(view.yaw) * cp * view.dist,
    camTarget.y + Math.sin(view.pitch) * view.dist,
    camTarget.z + Math.cos(view.yaw) * cp * view.dist,
  );
  camera.lookAt(camTarget);

  speedEl.textContent = speed.toFixed(1);
}

let last = 0;
let acc = 0;
let time = 0;

/** 推进一帧：读输入 → 物理（固定 1/240 步长）→ 视觉。 */
function advance(dt) {
  time += dt;
  readInput();
  acc += dt;
  while (acc >= STEP) {
    stepBall(ball, input, STEP, world, events);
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
  advance(dt);
  renderer.render(scene, camera);
}

async function init() {
  const face = await loadCatFace(catFaceUrl);
  const bodyTex = bakeBodyTexture(face);
  bodyTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  cat = new Cat(bodyTex);
  scene.add(cat.root);
  // 调试 / 自动化测试用：paused 时由 tick(dt, n) 逐帧推进，不依赖浏览器的动画帧率
  debug.tick = (dt, n = 1) => {
    for (let i = 0; i < n; i++) advance(dt);
    renderer.render(scene, camera);
  };
  debug.reset = () => {
    ball.pos.set(0, BALL_RADIUS, 0);
    ball.vel.set(0, 0, 0);
    ball.grounded = true;
    ball.jumping = false;
    ball.bounceLock = 0;
    ball.jumpBuffer = 0;
    input.jumpPressed = false;
    facing = 0;
    cat.reset();
    view.yaw = 0;
    view.pitch = 0.3;
    view.dist = view.distTarget = 11;
    camTarget.copy(ball.pos);
    trail.samples.length = 0;
    glow = 0;
    sparkAcc = 0;
    events.length = 0;
    debug.log.length = 0;
    debug.tick(0, 1);
  };
  window.__game = { ball, world, view, keys, input, debug, get cat() { return cat; }, get facing() { return facing; } };
  last = performance.now();
  requestAnimationFrame(frame);
}

init().catch((err) => {
  console.error(err);
  failEl.textContent = `加载失败：${err.message}`;
  failEl.hidden = false;
});
