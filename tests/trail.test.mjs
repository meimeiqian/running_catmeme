// 拖尾几何的回归测试：采样点数为 0 / 1 / 多个时都不能越界。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Trail } from '../src/trail.js';

function makeCamera() {
  const cam = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 400);
  cam.position.set(0, 4, 11);
  cam.lookAt(0, 1, 0);
  cam.updateMatrixWorld();
  return cam;
}

function makeTrail(max = 12) {
  const trail = new Trail(new THREE.Scene(), { max, life: 0.45, width: 0.95 });
  return { trail, cam: makeCamera(), head: new THREE.Vector3(0, 1, 0) };
}

test('静止时没有拖尾', () => {
  const { trail, cam, head } = makeTrail();
  for (let i = 0; i < 10; i++) trail.update(1 / 60, head, 0, cam);
  assert.equal(trail.mesh.geometry.drawRange.count, 0);
});

test('只有 1 个采样点时正常生成（曾在此处越界）', () => {
  const { trail, cam, head } = makeTrail();
  trail.update(1 / 60, head, 1, cam); // 产生第 1 个采样点
  trail.update(1 / 60, head, 1, cam); // 头 + 1 个采样点
  assert.equal(trail.samples.length, 1);
  assert.equal(trail.mesh.geometry.drawRange.count, 6);
  for (let i = 0; i < trail.positions.length; i++) assert.ok(Number.isFinite(trail.positions[i]));
});

test('连续移动时采样点增加，停下后在存活时间内消失', () => {
  const { trail, cam, head } = makeTrail();
  for (let i = 0; i < 40; i++) {
    head.z -= 10 / 60;
    trail.update(1 / 60, head, 1, cam);
  }
  assert.ok(trail.samples.length > 5);
  assert.ok(trail.samples.length <= trail.max - 1);
  assert.equal(trail.mesh.geometry.drawRange.count, trail.samples.length * 6);
  for (let i = 0; i < 60; i++) trail.update(1 / 60, head, 0, cam);
  assert.equal(trail.samples.length, 0);
  assert.equal(trail.mesh.geometry.drawRange.count, 0);
});

test('采样点不会超过缓冲区容量', () => {
  const { trail, cam, head } = makeTrail(6);
  for (let i = 0; i < 200; i++) {
    head.x += 0.05;
    trail.update(1 / 120, head, 1, cam);
  }
  assert.ok(trail.samples.length <= 5);
  assert.equal(trail.mesh.geometry.drawRange.count, trail.samples.length * 6);
});

test('正对相机运动时退化为屏幕横向光带，不产生 NaN', () => {
  const { trail, cam, head } = makeTrail();
  for (let i = 0; i < 20; i++) {
    head.z += 10 / 60; // 朝相机方向
    trail.update(1 / 60, head, 1, cam);
  }
  for (let i = 0; i < trail.positions.length; i++) assert.ok(Number.isFinite(trail.positions[i]));
});
