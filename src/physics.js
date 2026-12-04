// 纯物理逻辑：球体的移动、跳跃、与长方体的碰撞反弹。
// 不依赖渲染层，可以直接在 Node 里做单元测试。
import { Vector3 } from 'three';

export const BALL_RADIUS = 1;

export const TUNING = {
  gravity: 30,
  maxSpeed: 25, // 水平最大速度（单位/秒）
  accel: 40, // 有输入时的加速度
  friction: 40, // 无输入时的减速度
  airControl: 0.75, // 空中操控系数
  jumpSpeed: 11.5, // 起跳初速度
  holdBoostTime: 0.2, // 起跳后这段时间内按住空格，重力减弱 → 跳得更高
  holdGravity: 0.55,
  jumpCut: 0.6, // 上升途中松开空格，上升速度乘以该系数 → 小跳
  jumpBuffer: 0.14, // 落地前提前按下的缓冲时间
  wallRestitution: 0.9, // 撞到侧面：法向速度的保留比例（越大弹得越远）
  wallBounceMin: 3.0, // 法向速度低于它就不反弹，只贴墙滑行
  floorRestitution: 0.32, // 落地/落在顶面：小幅回弹
  floorBounceMin: 5.0,
  bounceLock: 0.22, // 反弹后短暂削弱操控，让反弹看得见
  boundRadius: 34, // 场地半径
};

const UP = new Vector3(0, 1, 0);

export function createBall() {
  return {
    pos: new Vector3(0, BALL_RADIUS, 0),
    vel: new Vector3(),
    grounded: true,
    jumping: false,
    jumpTime: 0,
    jumpBuffer: 0,
    bounceLock: 0,
  };
}

/**
 * @param {{x:number,z:number,w:number,h:number,d:number,yaw:number}[]} boxes
 * yaw 为绕 Y 轴的旋转（弧度），w/d 是水平方向尺寸，h 是高度。
 */
export function createWorld(boxes) {
  return {
    boxes: boxes.map((b) => ({
      x: b.x,
      y: b.h / 2,
      z: b.z,
      hx: b.w / 2,
      hy: b.h / 2,
      hz: b.d / 2,
      cos: Math.cos(b.yaw),
      sin: Math.sin(b.yaw),
    })),
    boundRadius: TUNING.boundRadius,
  };
}

const _n = new Vector3();

/** 把球沿法线 n 推出 pen 的距离，并按法向速度决定是反弹还是贴住。 */
function resolveContact(ball, n, pen, events, wantJump) {
  const T = TUNING;
  ball.pos.addScaledVector(n, pen);
  const vn = ball.vel.dot(n);
  if (vn >= 0) return; // 正在离开表面
  const speed = -vn;
  const floorLike = n.y > 0.7;
  const e = floorLike ? T.floorRestitution : T.wallRestitution;
  const minBounce = floorLike ? T.floorBounceMin : T.wallBounceMin;
  // 落地时如果马上要起跳（按住或刚按下空格），就不回弹，直接进入下一次跳跃
  const bounce = speed >= minBounce && !(floorLike && wantJump);
  if (bounce) {
    // 反弹：法向速度反向并按恢复系数缩放，切向速度不变
    ball.vel.addScaledVector(n, (1 + e) * speed);
    if (!floorLike) {
      const k = Math.min(1, speed / T.maxSpeed);
      ball.bounceLock = Math.max(ball.bounceLock, T.bounceLock * (0.4 + 0.6 * k));
    }
  } else {
    ball.vel.addScaledVector(n, speed); // 只去掉法向分量
    if (floorLike) ball.grounded = true;
  }
  if (bounce || (floorLike && speed >= minBounce)) {
    events.push({
      type: floorLike ? 'land' : 'bounce',
      speed,
      nx: n.x,
      ny: n.y,
      nz: n.z,
      x: ball.pos.x - n.x * BALL_RADIUS,
      y: ball.pos.y - n.y * BALL_RADIUS,
      z: ball.pos.z - n.z * BALL_RADIUS,
    });
  }
}

/** 球与一个（仅绕 Y 轴旋转的）长方体求交。 */
function collideBox(ball, box, events, wantJump) {
  const R = BALL_RADIUS;
  const dx = ball.pos.x - box.x;
  const dy = ball.pos.y - box.y;
  const dz = ball.pos.z - box.z;
  // 世界 → 盒子局部
  const lx = dx * box.cos - dz * box.sin;
  const lz = dx * box.sin + dz * box.cos;
  const cx = Math.max(-box.hx, Math.min(box.hx, lx));
  const cy = Math.max(-box.hy, Math.min(box.hy, dy));
  const cz = Math.max(-box.hz, Math.min(box.hz, lz));
  let nx = lx - cx;
  let ny = dy - cy;
  let nz = lz - cz;
  const d2 = nx * nx + ny * ny + nz * nz;
  if (d2 >= R * R) return;
  let pen;
  if (d2 > 1e-12) {
    const dist = Math.sqrt(d2);
    nx /= dist;
    ny /= dist;
    nz /= dist;
    pen = R - dist;
  } else {
    // 球心已在盒子内部：沿穿透最浅的轴推出
    const px = box.hx - Math.abs(lx);
    const py = box.hy - Math.abs(dy);
    const pz = box.hz - Math.abs(lz);
    nx = 0;
    ny = 0;
    nz = 0;
    if (py <= px && py <= pz) {
      ny = dy >= 0 ? 1 : -1;
      pen = R + py;
    } else if (px <= pz) {
      nx = lx >= 0 ? 1 : -1;
      pen = R + px;
    } else {
      nz = lz >= 0 ? 1 : -1;
      pen = R + pz;
    }
  }
  // 盒子局部 → 世界
  _n.set(nx * box.cos + nz * box.sin, ny, -nx * box.sin + nz * box.cos);
  resolveContact(ball, _n, pen, events, wantJump);
}

/**
 * 推进一个物理步长。
 * input: { x, z, jumpHeld, jumpPressed }，x/z 是世界坐标下的期望方向（单位向量或 0）。
 * events: 追加 { type: 'jump' | 'land' | 'bounce', ... }。
 */
export function stepBall(ball, input, dt, world, events) {
  const T = TUNING;
  ball.bounceLock = Math.max(0, ball.bounceLock - dt);
  ball.jumpBuffer = Math.max(0, ball.jumpBuffer - dt);
  if (input.jumpPressed) ball.jumpBuffer = T.jumpBuffer;

  // —— 跳跃 ——
  if (ball.grounded && (input.jumpHeld || ball.jumpBuffer > 0)) {
    ball.vel.y = T.jumpSpeed;
    ball.grounded = false;
    ball.jumping = true;
    ball.jumpTime = 0;
    ball.jumpBuffer = 0;
    events.push({ type: 'jump' });
  }
  if (ball.jumping && !input.jumpHeld) {
    if (ball.vel.y > 0) ball.vel.y *= T.jumpCut;
    ball.jumping = false;
  }

  // —— 重力 ——
  let g = T.gravity;
  if (ball.jumping && input.jumpHeld && ball.vel.y > 0 && ball.jumpTime < T.holdBoostTime) {
    g *= T.holdGravity;
  }
  ball.vel.y -= g * dt;
  ball.jumpTime += dt;

  // —— 水平操控 ——
  const ctrl = ball.bounceLock > 0 ? 0.12 : 1;
  const hasInput = input.x !== 0 || input.z !== 0;
  if (hasInput) {
    const rate = T.accel * (ball.grounded ? 1 : T.airControl) * ctrl;
    const tx = input.x * T.maxSpeed;
    const tz = input.z * T.maxSpeed;
    const ddx = tx - ball.vel.x;
    const ddz = tz - ball.vel.z;
    const dist = Math.hypot(ddx, ddz);
    const step = rate * dt;
    if (dist <= step) {
      ball.vel.x = tx;
      ball.vel.z = tz;
    } else {
      ball.vel.x += (ddx / dist) * step;
      ball.vel.z += (ddz / dist) * step;
    }
  } else {
    const rate = T.friction * (ball.grounded ? 1 : 0.25) * ctrl;
    const sp = Math.hypot(ball.vel.x, ball.vel.z);
    if (sp > 1e-9) {
      const ns = Math.max(0, sp - rate * dt);
      ball.vel.x *= ns / sp;
      ball.vel.z *= ns / sp;
    }
  }

  // —— 积分 + 碰撞 ——
  ball.pos.addScaledVector(ball.vel, dt);
  ball.grounded = false;
  const wantJump = input.jumpHeld || ball.jumpBuffer > 0;

  if (ball.pos.y < BALL_RADIUS) {
    resolveContact(ball, UP, BALL_RADIUS - ball.pos.y, events, wantJump);
  }
  const boxes = world.boxes;
  for (let i = 0; i < boxes.length; i++) collideBox(ball, boxes[i], events, wantJump);

  const lim = world.boundRadius - BALL_RADIUS;
  const r = Math.hypot(ball.pos.x, ball.pos.z);
  if (r > lim) {
    _n.set(-ball.pos.x / r, 0, -ball.pos.z / r);
    resolveContact(ball, _n, r - lim, events, wantJump);
  }
}
