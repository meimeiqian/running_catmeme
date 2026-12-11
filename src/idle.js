// 待机动作：猫静止满 IDLE_DELAY 秒后，把对应参考视频里的动作和表情做一遍；
// 做完（或被任何输入打断）之后再静止 IDLE_DELAY 秒，又会再做一遍。
// 这里只有时间线和姿势计算，不碰渲染，方便单元测试。
//
// 姿势（pose）里的量：
//   lean    绕脚下地面点左右倾斜的角度（弧度，正 = 往猫自己的左边倒）
//   squash  竖直方向的压扁 / 拉长（正 = 压扁，负 = 拉长），以脚下的地面点为锚点
//   lift    离地高度（跳起来时用）
//   earFlat 飞机耳的程度（0–1）
//   paws    两只前爪撑地的程度（0–1）
//   dropEars 妙脆角起跳时让耳朵掉下去（只在腾空那一段为真）
//   mouth   原版嘴张开的程度（0 闭嘴，1 张大）
//   squint / blush  妙脆角：眯眼 / 腮红

/** 静止多少秒后开始做动作。 */
export const IDLE_DELAY = 10;

function smooth(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// —— 原版（参考视频 8 秒）：飞机耳、怒目、两只前爪撑地，嘴跟着「将大局逆转吧！开！开！」快速张合 ——
// [开始, 结束, 张开程度]：按视频里嘴部暗区的大小逐帧量出来的（0 闭嘴，0.5 半张，1 张大）
const CLASSIC_MOUTH = [
  [0.0, 0.86, 1],
  [0.86, 0.9, 0.5],
  [0.9, 1.6, 0],
  [1.6, 1.64, 0.5],
  [1.64, 2.34, 1],
  [2.34, 2.5, 0.5],
  [2.5, 3.04, 0],
  [3.04, 3.06, 0.5],
  [3.06, 3.26, 1],
  [3.26, 3.36, 0.5],
  [3.36, 3.54, 1],
  [3.54, 3.6, 0.3],
  [3.6, 3.94, 0.5],
  [3.94, 4.2, 1],
  [4.2, 4.3, 0.5],
  [4.3, 4.5, 1],
  [4.5, 4.64, 0],
  [4.64, 5.04, 1],
  [5.04, 5.14, 0],
  [5.14, 5.96, 1],
  [5.96, 6.04, 0.5],
  [6.04, 6.7, 0],
  [6.7, 6.74, 0.5],
  [6.74, 7.44, 1],
  [7.44, 7.6, 0.5],
  [7.6, 7.9, 0],
];
const CLASSIC_DURATION = 7.9;

function classicMouth(t) {
  for (const [a, b, v] of CLASSIC_MOUTH) if (t >= a && t < b) return v;
  return 0;
}

function classicPose(t) {
  // 身体跟着嘴动：张嘴时微挺、闭嘴时下沉。取最近 0.2 秒的平均，免得身体一下一下地抖
  let body = 0;
  for (let i = 0; i < 6; i++) body += classicMouth(Math.max(0, t - i * 0.035));
  body /= 6;
  // 开头结尾各用一小段时间把耳朵放平 / 竖回来、前爪撑开 / 收回
  const edge = Math.min(smooth(0, 0.16, t), 1 - smooth(CLASSIC_DURATION - 0.24, CLASSIC_DURATION, t));
  return {
    lean: 0,
    squash: (0.03 - 0.085 * body) * edge,
    lift: 0,
    earFlat: edge,
    paws: edge,
    mouth: classicMouth(t) * smooth(0, 0.1, t), // 视频第一帧嘴就是张着的，这里留 0.1 秒从闭嘴张开
  };
}

// —— 妙脆角（参考视频 18 秒）：嘴巴不动；眼睛在「黑圆大眼」和「弯弧眯眼」之间瞬间切换；
//    身体像果冻一样一压一弹、左右摇摆；跳起来摇头；两次腮红 + 持续眯眼 + 更大摆幅 ——
// 每一拍：[开始, 结束, 类型, 选项]
//   bounce 原地一压一弹        sway 像果冻一样左右摇（左倾拉长弹起、右倾压扁拉宽）
//   jump   压扁蓄力 → 拉长腾空、空中摇头 → 落地压扁弹回（air = 腾空多久）
const BUGLE_BEATS = [
  [0.0, 0.62, 'jump', { air: 0.36, dropEars: true }], // 视频一开头就在半空，这里补上蓄力和落地
  [0.62, 1.5, 'bounce'],
  [1.5, 2.45, 'sway', { squint: true }],
  [2.45, 3.55, 'bounce'],
  [3.55, 4.5, 'sway'],
  [4.5, 5.65, 'bounce'],
  [5.65, 6.75, 'jump', { air: 0.72 }],
  [6.75, 7.85, 'bounce'],
  [7.85, 8.9, 'sway', { squint: true, blush: true, big: true }],
  [8.9, 9.95, 'bounce'],
  [9.95, 10.95, 'sway', { squint: true }],
  [10.95, 12.1, 'bounce'],
  [12.1, 13.2, 'sway'],
  [13.2, 14.3, 'bounce'],
  [14.3, 15.5, 'jump', { air: 0.72 }],
  [15.5, 16.55, 'bounce'],
  [16.55, 17.7, 'sway', { squint: true, blush: true, big: true }],
];
const BUGLE_DURATION = 17.7;
const SWAY_PERIOD = 0.29; // 摇摆的周期（秒）：视频里量出来约 0.29 秒一个来回
const BOUNCE_PERIOD = 0.6; // 一压一弹的周期（秒）
const CROUCH = 0.14; // 起跳前压扁蓄力的时间

function buglePose(t) {
  const beat = BUGLE_BEATS.find(([a, b]) => t >= a && t < b) || BUGLE_BEATS[BUGLE_BEATS.length - 1];
  const [a, b, kind, opt = {}] = beat;
  const u = t - a;
  const len = b - a;
  // 每一拍开头结尾都平滑地进 / 出，不会在拍与拍之间跳变
  const env = Math.min(smooth(0, 0.12, u), 1 - smooth(len - 0.14, len, u));
  const p = { lean: 0, squash: 0, lift: 0, squint: !!opt.squint, blush: !!opt.blush, dropEars: false };
  if (kind === 'bounce') {
    p.squash = 0.05 * env * Math.cos((u / BOUNCE_PERIOD) * Math.PI * 2);
  } else if (kind === 'sway') {
    const w = Math.sin((u / SWAY_PERIOD) * Math.PI * 2) * env;
    p.lean = (opt.big ? 0.26 : 0.12) * w; // 腮红那两段摆幅更大
    p.squash = (opt.big ? -0.09 : -0.055) * w; // 左倾拉长、右倾压扁
    p.lift = 0.05 * Math.max(0, w); // 左倾时弹起来一点
  } else if (u < CROUCH) {
    p.squash = 0.2 * Math.sin((u / CROUCH) * Math.PI * 0.5);
  } else if (u < CROUCH + opt.air) {
    const v = (u - CROUCH) / opt.air;
    const arc = Math.sin(v * Math.PI);
    p.lift = 0.5 * arc;
    // 蓄力时的压扁在离地后很快放开，空中拉长，落地前又压回去（和落地那一段接得上）
    p.squash = 0.2 * (1 - smooth(0, 0.3, v)) - 0.16 * arc + 0.2 * smooth(0.75, 1, v);
    p.lean = 0.2 * Math.sin(v * Math.PI * 6) * arc; // 空中摇头
    p.dropEars = !!opt.dropEars;
  } else {
    const w = u - CROUCH - opt.air;
    p.squash = 0.2 * Math.exp(-w * 9) * Math.cos(w * 22) * env; // 落地压扁，再弹两下；这一拍结束时收干净
  }
  return p;
}

/** 各角色的动作：时长（秒）和每一帧的姿势。 */
export const ACTS = {
  classic: { duration: CLASSIC_DURATION, pose: classicPose },
  bugle: { duration: BUGLE_DURATION, pose: buglePose },
};
