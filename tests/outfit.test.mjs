// 装扮注册表的单元测试：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { OUTFIT_SERIES, findOutfit, buildOutfit } from '../src/outfit.js';

// 帽子的条纹 / 格子贴图用 canvas 画，Node 里没有 DOM：给一个只接受调用、不做事的假 canvas
const fakeCtx = new Proxy(
  {},
  {
    get: (_, key) => (key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : key === 'createPattern' ? () => ({}) : () => {}),
    set: () => true,
  },
);
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };

test('装扮按系列分类：每个系列有 id、名字和若干件衣服', () => {
  assert.ok(OUTFIT_SERIES.length >= 1);
  for (const series of OUTFIT_SERIES) {
    assert.ok(series.id && series.name, '系列要有 id 和名字');
    assert.ok(Array.isArray(series.items) && series.items.length > 0, `${series.name} 里至少有一件衣服`);
    for (const item of series.items) {
      assert.ok(item.id && item.name, '衣服要有 id 和名字');
      assert.equal(typeof item.build, 'function', `${item.name} 要有 build`);
    }
  }
});

test('衣服 id 全局唯一（网址的 # 后面靠它区分）', () => {
  const ids = OUTFIT_SERIES.flatMap((s) => s.items.map((i) => i.id));
  assert.equal(new Set(ids).size, ids.length);
  const seriesIds = OUTFIT_SERIES.map((s) => s.id);
  assert.equal(new Set(seriesIds).size, seriesIds.length);
});

test('findOutfit：按 id 找到衣服和它所属的系列；没有的 id 返回 null', () => {
  const first = OUTFIT_SERIES[0];
  const item = first.items[0];
  const found = findOutfit(item.id);
  assert.equal(found.item, item);
  assert.equal(found.series, first);
  assert.equal(findOutfit('没有这件'), null);
  assert.equal(findOutfit(''), null);
  assert.equal(findOutfit(undefined), null);
});

test('buildOutfit：每件衣服都能造出一个模型', () => {
  for (const series of OUTFIT_SERIES) {
    for (const item of series.items) {
      const obj = buildOutfit(item, {});
      assert.ok(obj && obj.isObject3D, `${item.name} 应当返回一个 Object3D`);
    }
  }
  assert.ok(buildOutfit(null).isObject3D, '没有衣服时返回一个空组');
});
