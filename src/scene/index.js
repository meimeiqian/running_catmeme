// 场景注册表。
//
// 每个场景是一个 { id, name, create(ctx) } 模块，create 返回：
//   {
//     id, name,
//     group,          // THREE.Group：场景里的全部模型和灯光
//     world,          // 物理世界（createWorld 的返回值）
//     background,     // scene.background
//     fog,            // scene.fog（可为 null）
//     camera,         // 镜头约束；null 表示不限制
//     update(dt, time),
//     reseed?(seed),  // 可选：换一批随机布局
//   }
// ctx: { aniso, seed }
//
// 新增场景：照着 christmas.js / white.js 写一个模块，加进 SCENES 即可，
// 右上角的按钮和数字键会自动多出一个。
import { christmasScene } from './christmas.js';
import { whiteScene } from './white.js';

export const SCENES = [christmasScene, whiteScene];

export const DEFAULT_SCENE = christmasScene.id;
