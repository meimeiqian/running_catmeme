// 触控操作（手机横屏）：左下角摇杆移动、右下角按钮跳跃、在画面上滑动转视角。
// 竖着拿手机时，样式会把整个界面顺时针转 90°（html.rot），这里把屏幕上的位移换回界面自己的方向。
// 前半部分是纯计算，不依赖 DOM，可以直接在 Node 里做单元测试。

/** 摇杆的参数（比例都是"推出去的距离 ÷ 摇杆能推到的最大距离"）。 */
export const STICK = {
  radius: 42, // 摇杆能推到的最大距离（像素）；实际按底座大小算，这个只是兜底
  dead: 0.16, // 推不到这个比例算没动
  rollOn: 0.92, // 推到外圈：开始滚（对应键盘上"连按两次同一个方向键"）
  rollOff: 0.78, // 往回松到内圈才算不滚，免得手指停在边界上来回抖
};

/** 滑动转视角：手指每移动 1 像素，视角转多少弧度。 */
export const LOOK_SPEED = 0.0052;

/**
 * 摇杆向量。dx / dy 是手指相对摇杆中心的偏移（界面坐标，y 向下）。
 * 返回 { x, y, k }：x 右为正、y 前（屏幕上方）为正，长度 0–1；k 是推出去的比例（没去掉死区）。
 */
export function stickVector(dx, dy, radius = STICK.radius) {
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-6) || !(radius > 0)) return { x: 0, y: 0, k: 0 };
  const k = Math.min(1, d / radius);
  if (k < STICK.dead) return { x: 0, y: 0, k };
  const m = (k - STICK.dead) / (1 - STICK.dead); // 死区之外从 0 平滑涨到 1
  return { x: (dx / d) * m, y: (-dy / d) * m, k };
}

/** 推杆比例 k 时是不是在滚；wasRolling 是上一刻的状态，用来给"开始 / 停止"加回差。 */
export function isRolling(k, wasRolling = false) {
  return k >= STICK.rollOn || (wasRolling && k >= STICK.rollOff);
}

/**
 * 屏幕上一小段位移 → 界面自己的位移。
 * 竖着拿手机时界面整体顺时针转了 90°：屏幕的"下"是界面的"右"，屏幕的"右"是界面的"上"。
 */
export function localDelta(dx, dy, rotated) {
  // 用 0 - dx 而不是 -dx：位移为 0 时结果是 0 而不是 -0（严格比较时两者不相等）
  return rotated ? { x: dy, y: 0 - dx } : { x: dx, y: dy };
}

/**
 * 接上界面上的摇杆、跳跃按钮和画面滑动。每一根手指按 pointerId 分开记，
 * 所以左手推摇杆的同时右手可以滑动转视角、另一根手指按跳跃。
 * @param {object} o
 * @param {HTMLElement} o.stick 摇杆底座
 * @param {HTMLElement} o.knob 摇杆的圆头
 * @param {HTMLElement} o.jump 跳跃按钮
 * @param {HTMLElement} o.canvas 画面：在上面滑动就是转视角
 * @param {(dx: number, dy: number) => void} o.onLook 视角转动（界面自己的位移，像素）
 * @param {() => void} [o.onGrab] 手指按到画面上（用来收起装扮面板）
 */
export function createTouchControls({ stick, knob, jump, canvas, onLook, onGrab }) {
  const state = {
    on: false, // 触控界面是否已启用（启用后样式才显示摇杆和按钮）
    stick: { x: 0, y: 0, roll: false }, // 摇杆：x 右、y 前，长度 0–1；roll 为真表示推到外圈
    jumpHeld: false,
    jumpPressed: false,
  };
  let stickId = null;
  let lookId = null;
  let lookX = 0;
  let lookY = 0;

  const rotated = () => document.documentElement.classList.contains('rot');
  /** 圆头能推出去多远：底座半径减圆头半径。 */
  const travel = () => (stick.clientWidth - knob.offsetWidth) / 2 || STICK.radius;
  const capture = (el, id) => {
    try {
      el.setPointerCapture(id);
    } catch {
      /* 个别环境下抓不住手指，不影响：手指本来就在这个元素上 */
    }
  };

  // —— 摇杆 ——
  function moveStick(e) {
    const r = stick.getBoundingClientRect();
    const d = localDelta(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), rotated());
    const radius = travel();
    const v = stickVector(d.x, d.y, radius);
    state.stick = { x: v.x, y: v.y, roll: isRolling(v.k, state.stick.roll) };
    const dist = Math.hypot(d.x, d.y);
    const k = dist > radius ? radius / dist : 1; // 圆头跟着手指走，但不出底座
    knob.style.transform = `translate(${((d.x * k).toFixed(1))}px, ${((d.y * k).toFixed(1))}px)`;
    stick.classList.toggle('roll', state.stick.roll);
  }
  function endStick(e) {
    if (e.pointerId !== stickId) return;
    stickId = null;
    state.stick = { x: 0, y: 0, roll: false };
    knob.style.transform = '';
    stick.classList.remove('on', 'roll');
  }
  stick.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    e.preventDefault();
    stickId = e.pointerId;
    capture(stick, e.pointerId);
    stick.classList.add('on');
    moveStick(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) moveStick(e);
  });
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);
  stick.addEventListener('lostpointercapture', endStick);

  // —— 跳跃：按下就跳，按住跳得更高 ——
  function endJump() {
    state.jumpHeld = false;
    jump.classList.remove('on');
  }
  jump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    capture(jump, e.pointerId);
    state.jumpPressed = true;
    state.jumpHeld = true;
    jump.classList.add('on');
  });
  jump.addEventListener('pointerup', endJump);
  jump.addEventListener('pointercancel', endJump);
  jump.addEventListener('lostpointercapture', endJump);

  // —— 画面上滑动：转视角 ——
  function endLook(e) {
    if (e.pointerId === lookId) lookId = null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!state.on || lookId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    lookId = e.pointerId;
    lookX = e.clientX;
    lookY = e.clientY;
    capture(canvas, e.pointerId);
    if (onGrab) onGrab();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    const d = localDelta(e.clientX - lookX, e.clientY - lookY, rotated());
    lookX = e.clientX;
    lookY = e.clientY;
    onLook(d.x, d.y);
  });
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);
  canvas.addEventListener('lostpointercapture', endLook);

  return {
    state,
    /** 启用触控界面（显示摇杆和按钮，并接管画面上的滑动）。 */
    enable() {
      if (state.on) return;
      state.on = true;
      document.documentElement.classList.add('touch');
    },
    /** 切到后台 / 失焦时把所有手指都松开，免得回来时猫还在自己走。 */
    release() {
      stickId = null;
      lookId = null;
      state.stick = { x: 0, y: 0, roll: false };
      state.jumpHeld = false;
      state.jumpPressed = false;
      knob.style.transform = '';
      stick.classList.remove('on', 'roll');
      jump.classList.remove('on');
    },
  };
}
