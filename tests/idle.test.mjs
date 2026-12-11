// 待机动作时间线的单元测试：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_DELAY, ACTS } from '../src/idle.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/** 在整段动作里每隔 step 秒取一帧。 */
function sample(id, step = 1 / 240) {
  const act = ACTS[id];
  const frames = [];
  for (let t = 0; t < act.duration; t += step) frames.push({ t, pose: act.pose(t) });
  return frames;
}

test('静止 10 秒后开始做动作', () => {
  assert.equal(IDLE_DELAY, 10);
});

test('两个角色各有一套动作，时长和参考视频一致（8 秒 / 18 秒）', () => {
  assert.deepEqual(Object.keys(ACTS).sort(), ['bugle', 'classic']);
  assert.ok(near(ACTS.classic.duration, 7.9));
  assert.ok(near(ACTS.bugle.duration, 17.7));
});

test('原版：嘴按实测时间线张合，飞机耳 + 前爪撑地贯穿整段动作', () => {
  const act = ACTS.classic;
  const mouth = (t) => act.pose(t).mouth;
  assert.equal(mouth(0), 0, '从闭嘴开始张开');
  assert.equal(mouth(0.5), 1, '0–0.86 秒：张大');
  assert.equal(mouth(1.2), 0, '0.90–1.60 秒：闭');
  assert.equal(mouth(2.0), 1, '1.64–2.34 秒：张大');
  assert.equal(mouth(2.75), 0, '2.50–3.04 秒：闭');
  assert.equal(mouth(3.15), 1);
  assert.equal(mouth(3.45), 1);
  assert.equal(mouth(3.75), 0.5, '3.60–3.94 秒：半张');
  assert.equal(mouth(6.3), 0, '6.04–6.70 秒：闭');
  assert.equal(mouth(7.0), 1, '6.74–7.44 秒：张大');
  assert.ok(mouth(act.duration - 0.01) < 0.05, '做完时闭上');
  // 嘴张开的总时长和闭嘴的总时长大致各占一半（"开！开！"）
  const frames = sample('classic', 1 / 60);
  const open = frames.filter((f) => f.pose.mouth > 0.75).length / frames.length;
  assert.ok(open > 0.4 && open < 0.65, `张大嘴的占比 ${open}`);
  for (const { t, pose } of frames) {
    assert.equal(pose.lean, 0, '原版不左右摇');
    assert.equal(pose.lift, 0, '原版不跳');
    assert.ok(pose.earFlat >= 0 && pose.earFlat <= 1);
    assert.ok(pose.paws >= 0 && pose.paws <= 1);
  }
  assert.equal(act.pose(0.5).earFlat, 1, '中段耳朵完全压平');
  assert.equal(act.pose(0.5).paws, 1, '中段前爪撑地');
  assert.ok(act.pose(0).earFlat < 0.01 && act.pose(0).paws < 0.01, '开头从正常姿态进');
  assert.ok(act.pose(act.duration - 0.001).earFlat < 0.01, '结尾收回正常姿态');
  // 身体跟着嘴动：张嘴时挺起来、闭嘴时沉下去
  assert.ok(act.pose(0.6).squash < 0, '张嘴时拉长');
  assert.ok(act.pose(1.3).squash > 0, '闭嘴时压扁');
});

test('妙脆角：嘴巴不动；弹跳 / 摇摆 / 起跳交替；两次腮红 + 眯眼 + 大摆幅', () => {
  const act = ACTS.bugle;
  const frames = sample('bugle', 1 / 60);
  for (const { pose } of frames) assert.equal(pose.mouth, undefined, '嘴巴不动');
  // 腮红只在两段里出现，且都伴着眯眼
  const blush = frames.filter((f) => f.pose.blush);
  assert.ok(blush.length > 0);
  const spans = [];
  for (const f of blush) {
    const last = spans[spans.length - 1];
    if (last && f.t - last[1] < 0.05) last[1] = f.t;
    else spans.push([f.t, f.t]);
  }
  assert.equal(spans.length, 2, `腮红两段：${JSON.stringify(spans)}`);
  assert.ok(spans[0][0] > 7.5 && spans[0][0] < 8.2, `第一次腮红约 7.9 秒：${spans[0][0]}`);
  assert.ok(spans[1][0] > 16.2 && spans[1][0] < 16.9, `第二次腮红约 16.6 秒：${spans[1][0]}`);
  for (const f of blush) assert.ok(f.pose.squint, '腮红时眯眼');
  // 眼睛只在"黑圆大眼"和"眯眼"之间瞬间切换（只有 0 / 1 两种状态）
  for (const { pose } of frames) assert.equal(typeof pose.squint, 'boolean');
  const squint = frames.filter((f) => f.pose.squint).length / frames.length;
  assert.ok(squint > 0.2 && squint < 0.5, `眯眼的占比 ${squint}`);
  // 摇摆：左倾时拉长并弹起、右倾时压扁；腮红那两段摆幅更大（只看摇摆那几拍，起跳时摇头不算）
  let maxLean = 0;
  let maxBig = 0;
  for (const { pose } of frames) {
    if (pose.lift > 0.1) continue;
    if (pose.blush) maxBig = Math.max(maxBig, Math.abs(pose.lean));
    else maxLean = Math.max(maxLean, Math.abs(pose.lean));
  }
  assert.ok(maxLean > 0.08 && maxLean < 0.16, `普通摇摆幅度 ${maxLean}`);
  assert.ok(maxBig > 0.2 && maxBig < 0.32, `腮红摇摆幅度 ${maxBig}`);
  const sway = frames.filter((f) => f.pose.lift < 0.1); // 摇摆和弹跳那几拍（起跳时摇头不算）
  const left = sway.find((f) => f.pose.lean > 0.1);
  const right = sway.find((f) => f.pose.lean < -0.1);
  assert.ok(left && right, '左右都摇到');
  assert.ok(left.pose.squash < 0 && left.pose.lift > 0, '左倾：拉长、弹起');
  assert.ok(right.pose.squash > 0 && right.pose.lift === 0, '右倾：压扁、贴地');
  // 起跳三次：压扁蓄力 → 腾空（空中摇头）→ 落地压扁
  const air = frames.filter((f) => f.pose.lift > 0.2);
  const jumps = [];
  for (const f of air) {
    const last = jumps[jumps.length - 1];
    if (last && f.t - last[1] < 0.1) last[1] = f.t;
    else jumps.push([f.t, f.t]);
  }
  assert.equal(jumps.length, 3, `起跳三次：${JSON.stringify(jumps)}`);
  assert.ok(Math.max(...air.map((f) => f.pose.lift)) > 0.45, '跳得起来');
  const shake = air.filter((f) => Math.abs(f.pose.lean) > 0.1).length;
  assert.ok(shake > 20, `空中摇头：${shake} 帧`);
});

test('妙脆角：只有第一次起跳时耳朵掉落，整套动作结束前一直是"耳朵不在头上"的状态', () => {
  const act = ACTS.bugle;
  const drop = sample('bugle', 1 / 240).filter((f) => f.pose.dropEars);
  assert.ok(drop.length > 0);
  assert.ok(drop[0].t > 0.1 && drop[0].t < 0.2, `起跳后离地时开始掉：${drop[0].t}`);
  assert.ok(drop[drop.length - 1].t < 0.6, '只在第一次起跳的腾空阶段');
  // 掉落的这段时间里确实在腾空
  for (const f of drop) assert.ok(f.pose.lift > 0);
});

test('姿势连续：相邻两帧之间不会跳变（1/240 秒一步）', () => {
  for (const id of ['classic', 'bugle']) {
    const frames = sample(id, 1 / 240);
    let worst = { d: 0 };
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1].pose;
      const b = frames[i].pose;
      for (const k of ['lean', 'squash', 'lift', 'earFlat', 'paws']) {
        const d = Math.abs((b[k] || 0) - (a[k] || 0));
        if (d > worst.d) worst = { d, k, t: frames[i].t };
      }
    }
    assert.ok(worst.d < 0.05, `${id} 在 ${worst.t?.toFixed(3)} 秒处 ${worst.k} 一步变了 ${worst.d}`);
  }
});

test('动作的开头和结尾都从正常站姿进出', () => {
  for (const id of ['classic', 'bugle']) {
    const act = ACTS[id];
    for (const pose of [act.pose(0), act.pose(act.duration - 1e-6)]) {
      for (const k of ['lean', 'squash', 'lift', 'earFlat', 'paws']) assert.ok(Math.abs(pose[k] || 0) < 1e-3, `${id} ${k} = ${pose[k]}`);
    }
  }
});
