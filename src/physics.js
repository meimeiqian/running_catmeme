// 纯物理逻辑：球体的移动、跳跃、与长方体 / 圆柱体的碰撞反弹。
// 不依赖渲染层，可以直接在 Node 里做单元测试。
import { Vector3 } from 'three';

export const BALL_RADIUS = 1;

export const TUNING = {
  gravity: 30,
  maxSpeed: 20, // 滚起来时的最高速度（单位/秒）
  walkSpeed: 12, // 按一次方向键时的走路速度：走到这个速度就不再变快，也不会滚
  accel: 10, // 走路时的加速度：约 1.2 秒走到走路速度
  rollAccel: 60, // 滚起来（再按一次方向键）时的加速度：很快冲到最高速度
  friction: 40, // 无输入时的减速度（往回按、滚完再按住时也用它收住速度）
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
  boundRadius: 34, // 圆形场地的半径（原始的白色场景）
  roomHalf: 34, // 方形房间的半边长（圣诞房间）：四面墙到房间中心的距离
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
 * @param {Array} colliders 障碍物列表：
 *   { type: 'box', x, z, w, h, d, yaw, y0? }  仅绕 Y 轴旋转的长方体（y0 是底面高度，默认 0）
 *   { type: 'cyl', x, z, r, y0, y1 }           竖直圆柱（圣诞树的每层叶子、花盆、圆形礼盒）
 *   不带 type 的按长方体处理。
 * @param {{type:'circle'|'square', size:number}} bound 场地边界：圆形（半径）或方形（半边长）。
 */
export function createWorld(colliders = [], bound = { type: 'circle', size: TUNING.boundRadius }) {
  const boxes = [];
  const cylinders = [];
  for (const c of colliders) {
    if (c.type === 'cyl') {
      cylinders.push({ x: c.x, z: c.z, r: c.r, y0: c.y0 ?? 0, y1: c.y1 });
    } else {
      const y0 = c.y0 ?? 0;
      boxes.push({
        x: c.x,
        y: y0 + c.h / 2,
        z: c.z,
        hx: c.w / 2,
        hy: c.h / 2,
        hz: c.d / 2,
        cos: Math.cos(c.yaw || 0),
        sin: Math.sin(c.yaw || 0),
      });
    }
  }
  return { boxes, cylinders, bound: { type: bound.type, size: bound.size } };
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

/** 球与一个竖直圆柱（底面 y0、顶面 y1）求交。 */
function collideCylinder(ball, c, events, wantJump) {
  const R = BALL_RADIUS;
  const dx = ball.pos.x - c.x;
  const dz = ball.pos.z - c.z;
  const d = Math.hypot(dx, dz);
  const y = ball.pos.y;
  const ux = d > 1e-9 ? dx / d : 1;
  const uz = d > 1e-9 ? dz / d : 0;
  let pen;
  if (d < c.r && y > c.y0 && y < c.y1) {
    // 球心在圆柱内部：沿穿透最浅的方向推出
    const pr = c.r - d;
    const pt = c.y1 - y;
    // 往下推的前提是球能放到圆柱下面：落地的圆柱（y0 < 半径）下面没有空间
    const pb = c.y0 >= R ? y - c.y0 : Infinity;
    if (pt <= pr && pt <= pb) {
      _n.set(0, 1, 0);
      pen = R + pt;
    } else if (pr <= pb) {
      _n.set(ux, 0, uz);
      pen = R + pr;
    } else {
      _n.set(0, -1, 0);
      pen = R + pb;
    }
  } else {
    // 圆柱上离球心最近的点
    const k = d < c.r ? d : c.r;
    const nx = ball.pos.x - (c.x + ux * k);
    const nz = ball.pos.z - (c.z + uz * k);
    const ny = y - (y < c.y0 ? c.y0 : y > c.y1 ? c.y1 : y);
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 >= R * R) return;
    if (d2 > 1e-12) {
      const dist = Math.sqrt(d2);
      _n.set(nx / dist, ny / dist, nz / dist);
      pen = R - dist;
    } else if (y >= c.y1) {
      _n.set(0, 1, 0); // 正好贴在顶面上
      pen = R;
    } else {
      _n.set(ux, 0, uz); // 正好贴在侧面上
      pen = R;
    }
  }
  resolveContact(ball, _n, pen, events, wantJump);
}

/**
 * 测试 / 调试用：(x, y, z) 到最近障碍物表面的距离（在障碍物内部为负）。
 */
export function obstacleDistance(world, x, y, z) {
  let best = Infinity;
  const boxes = world.boxes;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const qx = Math.abs(dx * b.cos - dz * b.sin) - b.hx;
    const qy = Math.abs(y - b.y) - b.hy;
    const qz = Math.abs(dx * b.sin + dz * b.cos) - b.hz;
    const ox = Math.max(qx, 0);
    const oy = Math.max(qy, 0);
    const oz = Math.max(qz, 0);
    const d = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0);
    if (d < best) best = d;
  }
  const cyls = world.cylinders;
  for (let i = 0; i < cyls.length; i++) {
    const c = cyls[i];
    const qr = Math.hypot(x - c.x, z - c.z) - c.r;
    const qy = Math.max(c.y0 - y, y - c.y1);
    const or = Math.max(qr, 0);
    const oy = Math.max(qy, 0);
    const d = Math.sqrt(or * or + oy * oy) + Math.min(Math.max(qr, qy), 0);
    if (d < best) best = d;
  }
  return best;
}

/**
 * 测试 / 调试用：半径为 BALL_RADIUS 的球放在 (x, y, z) 时，陷进障碍物的深度（没有陷进去则为 0）。
 */
export function spherePenetration(world, x, y, z) {
  return Math.max(0, BALL_RADIUS - obstacleDistance(world, x, y, z));
}

/** 射线与长方体（已变换到局部坐标）求交：返回进入的距离，不相交返回 Infinity。 */
function rayBox(px, py, pz, dx, dy, dz, hx, hy, hz) {
  let t0 = 0;
  let t1 = Infinity;
  const axes = [
    [px, dx, hx],
    [py, dy, hy],
    [pz, dz, hz],
  ];
  for (let i = 0; i < 3; i++) {
    const p = axes[i][0];
    const d = axes[i][1];
    const h = axes[i][2];
    if (Math.abs(d) < 1e-9) {
      if (p < -h || p > h) return Infinity;
    } else {
      let a = (-h - p) / d;
      let b = (h - p) / d;
      if (a > b) {
        const t = a;
        a = b;
        b = t;
      }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return Infinity;
    }
  }
  return t0;
}

/** 射线与竖直圆柱求交（px/pz 是相对圆柱轴心的坐标）：返回进入的距离，不相交返回 Infinity。 */
function rayCylinder(px, py, pz, dx, dy, dz, r, y0, y1) {
  let best = Infinity;
  const a = dx * dx + dz * dz;
  if (a > 1e-12) {
    const b = px * dx + pz * dz;
    const c = px * px + pz * pz - r * r;
    const disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t >= 0) {
        const y = py + dy * t;
        if (y >= y0 && y <= y1) best = t;
      }
    }
  }
  if (Math.abs(dy) > 1e-9) {
    // 穿过顶面
    const t = (y1 - py) / dy;
    if (t >= 0) {
      const x = px + dx * t;
      const z = pz + dz * t;
      if (x * x + z * z <= r * r && t < best) best = t;
    }
  }
  return best;
}

/**
 * 相机用：从 (ox, oy, oz) 沿单位方向 (dx, dy, dz) 射出，
 * 返回最近碰到障碍物的距离；没碰到任何东西则返回 maxDist。
 */
export function castCameraRay(world, ox, oy, oz, dx, dy, dz, maxDist) {
  let best = maxDist;
  const boxes = world.boxes;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const px = ox - b.x;
    const pz = oz - b.z;
    const t = rayBox(
      px * b.cos - pz * b.sin,
      oy - b.y,
      px * b.sin + pz * b.cos,
      dx * b.cos - dz * b.sin,
      dy,
      dx * b.sin + dz * b.cos,
      b.hx,
      b.hy,
      b.hz,
    );
    if (t < best) best = t;
  }
  const cyls = world.cylinders;
  for (let i = 0; i < cyls.length; i++) {
    const c = cyls[i];
    const t = rayCylinder(ox - c.x, oy, oz - c.z, dx, dy, dz, c.r, c.y0, c.y1);
    if (t < best) best = t;
  }
  return best;
}

/**
 * 推进一个物理步长。
 * input: { x, z, jumpHeld, jumpPressed, boost }，x/z 是世界坐标下的期望方向（单位向量或 0），
 *        boost 为真时目标速度是 maxSpeed，否则是 walkSpeed。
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
    // 按一次方向键只走到 walkSpeed（恒速走）；input.boost（再按一次方向键）才冲向最高速度
    const boost = !!input.boost;
    const top = boost ? T.maxSpeed : T.walkSpeed;
    const sp = Math.hypot(ball.vel.x, ball.vel.z);
    const along = ball.vel.x * input.x + ball.vel.z * input.z; // 当前速度在输入方向上的分量
    // 往回按、或者刚滚完速度还在走路速度以上：按减速度收住；否则按加速度提速（滚起来时用更快的那个）
    const base = along < 0 || (!boost && sp > top) ? T.friction : boost ? T.rollAccel : T.accel;
    const rate = base * (ball.grounded ? 1 : T.airControl) * ctrl;
    const tx = input.x * top;
    const tz = input.z * top;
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
  const cyls = world.cylinders;
  for (let i = 0; i < cyls.length; i++) collideCylinder(ball, cyls[i], events, wantJump);

  // 障碍物可能把球往下压（例如从下面顶到悬空的树叶层），地面要在最后再保证一次
  if (ball.pos.y < BALL_RADIUS) {
    resolveContact(ball, UP, BALL_RADIUS - ball.pos.y, events, wantJump);
  }

  // —— 场地边界 ——
  const lim = world.bound.size - BALL_RADIUS;
  if (world.bound.type === 'circle') {
    const r = Math.hypot(ball.pos.x, ball.pos.z);
    if (r > lim) {
      _n.set(-ball.pos.x / r, 0, -ball.pos.z / r);
      resolveContact(ball, _n, r - lim, events, wantJump);
    }
  } else {
    if (ball.pos.x > lim) resolveContact(ball, _n.set(-1, 0, 0), ball.pos.x - lim, events, wantJump);
    else if (ball.pos.x < -lim) resolveContact(ball, _n.set(1, 0, 0), -lim - ball.pos.x, events, wantJump);
    if (ball.pos.z > lim) resolveContact(ball, _n.set(0, 0, -1), ball.pos.z - lim, events, wantJump);
    else if (ball.pos.z < -lim) resolveContact(ball, _n.set(0, 0, 1), -lim - ball.pos.z, events, wantJump);
  }
}
