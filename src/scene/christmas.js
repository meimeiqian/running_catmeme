// 圣诞场景：一间挂着灯串的圣诞房间。
// 木地板、四面墙（壁炉、窗、门、搁板）、墙角的大圣诞树；原来的长方体障碍按种子随机换成圣诞树和礼物盒。
import * as THREE from 'three';
import { TUNING, createWorld } from '../physics.js';
import { ROOM, createLevel, roomColliders } from '../level.js';
import { createTextures } from './textures.js';
import { createPropMaterials, buildProps } from './props.js';
import { buildRoom } from './room.js';

function disposeGeometries(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
  });
}

export const christmasScene = {
  id: 'christmas',
  name: '圣诞房间',
  create({ aniso = 1, seed = 1 } = {}) {
    const textures = createTextures(aniso);
    const mats = createPropMaterials(textures);
    const group = new THREE.Group();

    // —— 灯光：暖色环境光 + 一盏斜上方的主光 ——
    // 强度和白色场景一样，猫的亮度基本不变，只是整体偏暖；壁炉的火光在 room.js 里。
    group.add(new THREE.HemisphereLight(0xfff3e0, 0xb98d62, 2.0));
    const sun = new THREE.DirectionalLight(0xfff0d8, 1.25);
    sun.position.set(-14, 30, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -50;
    sun.shadow.camera.right = 50;
    sun.shadow.camera.top = 50;
    sun.shadow.camera.bottom = -50;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    group.add(sun);

    const room = buildRoom({ textures, mats });
    group.add(room.group);

    // —— 随机障碍：位置沿用原始布局，种类由种子决定 ——
    const fixed = roomColliders();
    let props = null;
    let world = null;
    let level = null;
    function layout(s) {
      if (props) {
        group.remove(props);
        disposeGeometries(props);
      }
      level = createLevel(s);
      props = buildProps(level.props, mats);
      group.add(props);
      world = createWorld([...fixed, ...level.colliders], { type: 'square', size: TUNING.roomHalf });
    }
    layout(seed);

    return {
      id: christmasScene.id,
      name: christmasScene.name,
      group,
      get world() {
        return world;
      },
      get level() {
        return level; // 当前的随机布局（调试 / 测试用）
      },
      background: new THREE.Color(0x241812),
      fog: null,
      // 镜头留在房间里，并且不会钻进障碍物
      camera: { half: ROOM.half, height: ROOM.height, margin: 0.9, minDist: 2.6, clear: 0.7 },
      update(dt, time) {
        room.update(dt, time);
      },
      /** 换一批随机障碍（只重建道具，房间不动）。 */
      reseed(s) {
        layout(s);
      },
    };
  },
};
