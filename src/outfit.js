// 装扮：按系列分类，一套衣服所有角色共用；每个角色各自记自己穿的是哪一件。
//
// 每个系列是 { id, name, items }，每件衣服是 { id, name, build(ctx) }：
//   build(ctx) 返回一个 THREE.Object3D，挂在猫的装扮挂点（cat.wearSoft：头顶，跟着身体压扁 / 拉长，滚动时收起来）上；
//   ctx.map 是这件衣服的贴图（main.js 按衣服 id 传进来），不用贴图的纯 3D 衣服可以忽略它。
// 衣服 id 全局唯一，网址的 # 后面用它记录当前角色穿的是哪件。
import * as THREE from 'three';
import { xmasHat } from './hats.js';

export const OUTFIT_SERIES = [
  {
    id: 'xmas-hat',
    name: '圣诞帽',
    items: [
      { id: 'xmas-01', name: '经典红帽', build: xmasHat(1) },
      { id: 'xmas-02', name: '冬青红帽', build: xmasHat(2) },
      { id: 'xmas-03', name: '铃铛条纹帽', build: xmasHat(3) },
      { id: 'xmas-04', name: '驯鹿角帽', build: xmasHat(4) },
      { id: 'xmas-05', name: '雪花帽', build: xmasHat(5) },
      { id: 'xmas-06', name: '蝴蝶结绒球帽', build: xmasHat(6) },
      { id: 'xmas-07', name: '精灵帽', build: xmasHat(7) },
      { id: 'xmas-08', name: '绿结铃铛帽', build: xmasHat(8) },
      { id: 'xmas-09', name: '圣诞树帽', build: xmasHat(9) },
      { id: 'xmas-10', name: '格纹蝴蝶结帽', build: xmasHat(10) },
      { id: 'xmas-11', name: '拐杖糖帽', build: xmasHat(11) },
      { id: 'xmas-12', name: '姜饼人帽', build: xmasHat(12) },
    ],
  },
];

/** 按 id 找衣服；找不到（或者没穿）返回 null。 */
export function findOutfit(id) {
  if (!id) return null;
  for (const series of OUTFIT_SERIES) {
    for (const item of series.items) {
      if (item.id === id) return { series, item };
    }
  }
  return null;
}

/** 造出某件衣服的模型（没有 build 的衣服返回一个空组，不会报错）。 */
export function buildOutfit(item, ctx = {}) {
  return item && typeof item.build === 'function' ? item.build(ctx) : new THREE.Group();
}
