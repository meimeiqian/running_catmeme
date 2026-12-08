// 白色原野：最初的那个场景，原样保留。
// 白底、白雾、淡网格、圆形场地边界、不规则长方体障碍。
import * as THREE from 'three';
import { TUNING, createWorld } from '../physics.js';
import { BOXES } from '../level.js';

export const whiteScene = {
  id: 'white',
  name: '白色原野',
  create() {
    const group = new THREE.Group();

    group.add(new THREE.HemisphereLight(0xffffff, 0xe6dfd5, 2.0));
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
    group.add(sun);

    // 地面：本身透明，只接收阴影；再叠一层很淡的网格，方便看出移动
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: 0.13 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    group.add(ground);

    const grid = new THREE.GridHelper(400, 200, 0xe2e5e9, 0xeceef1);
    grid.position.y = 0.01;
    group.add(grid);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(TUNING.boundRadius - 0.05, TUNING.boundRadius + 0.05, 180),
      new THREE.MeshBasicMaterial({ color: 0xd3d8df }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    group.add(ring);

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
      group.add(mesh);
    });

    return {
      id: whiteScene.id,
      name: whiteScene.name,
      group,
      world: createWorld(BOXES),
      background: new THREE.Color(0xffffff),
      fog: new THREE.Fog(0xffffff, 46, 130),
      camera: null, // 不限制镜头
      update() {},
    };
  },
};
