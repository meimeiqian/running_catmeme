// 黄色拖尾：沿球心轨迹的相机朝向光带 + 柔光粒子。
import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec3 par; // x: 年龄 0(头)→1(尾), y: 侧向 -1/1, z: 强度
varying vec3 vPar;
void main() {
  vPar = par;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uEdge;
varying vec3 vPar;
void main() {
  float d = abs(vPar.y);
  float fade = pow(1.0 - vPar.x, 1.3);
  float glow = pow(1.0 - d, 1.8);
  float core = smoothstep(0.6, 0.1, d);
  vec3 col = mix(uEdge, uCore, core);
  gl_FragColor = vec4(col, glow * (0.45 + 0.55 * core) * fade * vPar.z);
}`;

const _t = new THREE.Vector3();
const _c = new THREE.Vector3();
const _s = new THREE.Vector3();
const _right = new THREE.Vector3();

export class Trail {
  constructor(scene, { max = 80, life = 0.45, width = 0.95 } = {}) {
    this.max = max;
    this.life = life; // 拖尾存活的秒数
    this.width = width;
    this.samples = []; // { x, y, z, t, k }，最旧在前
    this.time = 0;

    this.positions = new Float32Array(max * 2 * 3);
    this.pars = new Float32Array(max * 2 * 3);
    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.parAttr = new THREE.BufferAttribute(this.pars, 3).setUsage(THREE.DynamicDrawUsage);
    const index = [];
    for (let i = 0; i < max - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('par', this.parAttr);
    geo.setIndex(index);
    geo.setDrawRange(0, 0);

    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        // 颜色直接按显示用的 sRGB 数值写入（着色器里不做色彩空间转换）
        uniforms: { uCore: { value: new THREE.Vector3(1.0, 0.8, 0.0) }, uEdge: { value: new THREE.Vector3(1.0, 0.91, 0.36) } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /**
   * @param head 球心（世界坐标）
   * @param intensity 0..1，当前速度对应的发光强度
   */
  update(dt, head, intensity, camera) {
    this.time += dt;
    const now = this.time;
    const s = this.samples;
    while (s.length && now - s[0].t > this.life) s.shift();

    if (intensity > 0.03) {
      const last = s[s.length - 1];
      if (!last || (head.x - last.x) ** 2 + (head.y - last.y) ** 2 + (head.z - last.z) ** 2 > 0.0025) {
        s.push({ x: head.x, y: head.y, z: head.z, t: now, k: intensity });
        if (s.length > this.max - 1) s.shift();
      }
    }

    const n = s.length;
    if (n === 0) {
      this.mesh.geometry.setDrawRange(0, 0);
      return;
    }

    const count = n + 1; // 头 + 采样点（由新到旧）
    const pos = this.positions;
    const par = this.pars;
    camera.getWorldDirection(_c);
    _right.setFromMatrixColumn(camera.matrixWorld, 0);
    const at = (idx) => (idx === 0 ? head : s[n - idx]); // 第 idx 个点（0 = 头）

    for (let i = 0; i < count; i++) {
      let x;
      let y;
      let z;
      let age;
      let k;
      if (i === 0) {
        x = head.x;
        y = head.y;
        z = head.z;
        age = 0;
        k = intensity;
      } else {
        const q = s[n - i];
        x = q.x;
        y = q.y;
        z = q.z;
        age = Math.min(1, (now - q.t) / this.life);
        k = q.k;
      }
      // 切线：从前一个（更新的）点指向后一个（更旧的）点
      const a = at(Math.max(0, i - 1));
      const b = at(Math.min(count - 1, i + 1));
      _t.set(a.x - b.x, a.y - b.y, a.z - b.z);
      // 侧向 = 切线 × 视线方向，让光带始终正对相机
      _c.set(camera.position.x - x, camera.position.y - y, camera.position.z - z);
      _s.crossVectors(_t, _c);
      const sl = _s.length();
      if (sl > 1e-6) _s.multiplyScalar(1 / sl);
      else _s.copy(_right);
      // 背对相机跑开时，光带会夹在相机和球之间挡住猫脸：按"远离相机"的程度淡出
      const tl = _t.length();
      const away = tl > 1e-6 ? _t.dot(_c) / (tl * _c.length()) : 0;
      const vis = Math.min(1, Math.max(0, (away + 0.9) / 0.55));
      k *= vis * vis * (3 - 2 * vis);

      const hw = this.width * Math.pow(1 - age, 0.7) * (0.5 + 0.5 * k);
      const o = i * 6;
      pos[o] = x - _s.x * hw;
      pos[o + 1] = y - _s.y * hw;
      pos[o + 2] = z - _s.z * hw;
      pos[o + 3] = x + _s.x * hw;
      pos[o + 4] = y + _s.y * hw;
      pos[o + 5] = z + _s.z * hw;
      par[o] = age;
      par[o + 1] = -1;
      par[o + 2] = k;
      par[o + 3] = age;
      par[o + 4] = 1;
      par[o + 5] = k;
    }

    this.posAttr.needsUpdate = true;
    this.parAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (count - 1) * 6);
  }
}

/** 柔光圆点贴图：中心亮黄，向外渐隐。 */
export function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 226, 70, 1)');
  g.addColorStop(0.3, 'rgba(255, 214, 20, 0.8)');
  g.addColorStop(0.65, 'rgba(255, 205, 0, 0.25)');
  g.addColorStop(1, 'rgba(255, 200, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 拖尾与撞击时飘散的黄色光点。 */
export class Sparks {
  constructor(scene, count = 80) {
    const tex = makeGlowTexture();
    this.pool = [];
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false;
      scene.add(sp);
      this.pool.push({ sp, life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 1, alpha: 1 });
    }
    this.next = 0;
  }

  emit(x, y, z, vx, vy, vz, life, size, alpha = 0.8) {
    const p = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    p.sp.position.set(x, y, z);
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = p.max = life;
    p.size = size;
    p.alpha = alpha;
    p.sp.visible = true;
  }

  update(dt) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sp.visible = false;
        continue;
      }
      const t = p.life / p.max;
      p.vy -= 3 * dt;
      p.sp.position.x += p.vx * dt;
      p.sp.position.y += p.vy * dt;
      p.sp.position.z += p.vz * dt;
      const sc = p.size * (0.4 + 0.6 * t);
      p.sp.scale.set(sc, sc, 1);
      p.sp.material.opacity = p.alpha * t * (2 - t);
    }
  }
}
