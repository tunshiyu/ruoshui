/* 世界：夜空、月轮、层峦、墨湖、云气、金尘、鹤影、祭台与灯火 */
import * as THREE from "three";
import { altarTextures, glowTexture, inkCloudTexture, moonTexture } from "./textures";
import { fbm1, rng, TAU } from "./util";

export type Quality = "high" | "low";

export interface World {
  group: THREE.Group;
  moonPos: THREE.Vector3;
  moonDir: THREE.Vector3;
  moonColor: THREE.Color;
  keyLight: THREE.DirectionalLight;
  update: (t: number, dt: number, focus: number, reveal: number, economy: boolean) => void;
  setPixelRatio: (pr: number) => void;
}

/* ---------------- 夜空 ---------------- */

function createSky(moonDir: THREE.Vector3): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color("#080F17") },
      uMid: { value: new THREE.Color("#132c44") },
      uHorizon: { value: new THREE.Color("#6d91a0") },
      uGlow: { value: new THREE.Color("#b8d6e1") },
      uMoonDir: { value: moonDir.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uMoonDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.25, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.26, h));
        col = mix(col, uTop, smoothstep(0.18, 0.85, h));
        float m = max(dot(d, normalize(uMoonDir)), 0.0);
        col += uGlow * pow(m, 8.0) * 0.035;
        col += uGlow * pow(m, 72.0) * 0.24;
        float n = fract(sin(dot(d.xy * 310.0 + d.z * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.001;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(420, 40, 20), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------------- 层峦 ---------------- */

function ridge(
  seed: number,
  z: number,
  base: number,
  amp: number,
  freq: number,
  top: THREE.Color,
  bottom: THREE.Color,
  mobile: boolean,
): THREE.Mesh {
  const width = 280;
  const step = 0.18;
  const random = rng(seed);
  const greens: number[] = [];
  // 峰线错落，脊上落松，三角面片合并绘制
  const pine = (x: number, y: number, h: number) => {
    const lean = (random() - 0.5) * h * 0.32;
    greens.push(x - h * 0.03, y, z, x + h * 0.03, y, z, x + lean, y + h, z);
    for (let j = 0; j < 5; j++) {
      const v = 0.21 + j * 0.14;
      const ax = x + lean * v;
      const size = h * (1 - v) * (0.18 + 0.21 * random());
      greens.push(
        ax - size,
        y + h * v,
        z,
        ax + size * 0.9,
        y + h * (v + 0.02),
        z,
        ax + lean * 0.16,
        y + h * (v + 0.32),
        z,
      );
    }
  };
  const n = Math.floor((width * 2) / step) + 1;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = -width + i * step;
    // 保持正面山脊细节。两侧远出默认视野的部分只在旋转时出现，稀疏采样。
    if (mobile && Math.abs(x) > Math.max(86, -z * 0.8) && i % 6 !== 0 && i < n - 1) continue;
    const u = x / (-z + 15);
    const shift = Math.sin(seed * 0.8) * 0.082;
    const valley = 1 - Math.exp(-(((u + shift) / 0.37) ** 2));
    const long = fbm1(x * freq * 2.5 + seed, 6);
    const height = base * 0.68 + amp * (0.72 + long * 1.23 + fbm1(x * 0.25 + seed, 5) * 0.33);
    const h = Math.max(
      -0.58,
      height * (0.055 + 0.94 * valley) +
        amp * (0.07 * fbm1(x * 0.65 + seed, 5) + 0.085 * Math.sin(u * 17 + seed)),
    );
    if (seed >= 53 && Math.abs(x) < 85 && Math.abs(u) > 0.17 && random() > 0.34)
      pine(x, h - 0.12, 0.14 + random() ** 2 * 0.85);
    const light = 0.88 + 0.12 * fbm1(x * 0.16 + seed, 4);
    pos.push(x, h, z, x, -6, z);
    col.push(top.r * light, top.g * light, top.b * light, bottom.r, bottom.g, bottom.b);
    if (i < n - 1) {
      const a = pos.length / 3 - 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }),
  );
  if (greens.length) {
    const pines = new THREE.BufferGeometry();
    pines.setAttribute("position", new THREE.Float32BufferAttribute(greens, 3));
    mesh.add(
      new THREE.Mesh(
        pines,
        new THREE.MeshBasicMaterial({
          color: top.clone().multiplyScalar(0.81),
          side: THREE.DoubleSide,
          fog: false,
        }),
      ),
    );
  }
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------------- 墨湖 ---------------- */

function createLake(moonDir: THREE.Vector3, fogColor: THREE.Color, fogDensity: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#0b1d2b") },
      uHorizon: { value: new THREE.Color("#486575") },
      uMoonDir: { value: moonDir.clone() },
      uMoonColor: { value: new THREE.Color("#ffe2a8") },
      uFogColor: { value: fogColor.clone() },
      uFogDensity: { value: fogDensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uHorizon;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz;
        if(p.y < -38.)discard;
        float dist = length(p);
        float w = sin(p.x * 0.9 + uTime * 0.4) * 0.5 + sin(p.y * 1.3 - uTime * 0.3) * 0.5;
        vec2 m = normalize(uMoonDir.xz);
        float along = dot(p, m);
        float across = dot(p, vec2(-m.y, m.x));
        /* 月光碎在水面：一道窄长的光路，被波纹切成断续的碎金 */
        float band = exp(-across * across / (1.4 + dist*.22)) * smoothstep(-4.0, 18.0, along);
        float micro=sin(4.*p.x+cos(2.4*p.y+uTime*.5))+sin(11.8*p.y+sin(p.x*7.+uTime*.6));
        float dash = smoothstep(.23, .91, .5 + .5 * sin(along * 4.2 - uTime * .9 + w * 4.0+micro*.64));
        float ripple = 0.55 + 0.45 * sin(across * 5.0 + uTime * 1.3 + w * 2.4);
        vec3 col = mix(uDeep, uHorizon, smoothstep(18.0, 170.0, dist));
        float sway = sin(p.y*5.+sin(p.x*1.6+uTime*.45)+w*3.);
        col += vec3(.072,.116,.144)*(.51+.09*sway+.19*w+.09*micro)*smoothstep(3.,32.,dist);
        col += uMoonColor * band * (.05+dash*(.08+ripple)*.62)* (1.-smoothstep(36.,62.,dist));
        col *= .62+.38*exp(-abs(across)*.08);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.62;
  return mesh;
}

/* ---------------- 金尘 ---------------- */

function createDust(count: number): { points: THREE.Points; px: { value: number } } {
  const r = rng(4242);
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = r() * TAU;
    const rad = 1 + r() * 11;
    pos[i * 3] = Math.cos(a) * rad;
    pos[i * 3 + 1] = r() * 9;
    pos[i * 3 + 2] = Math.sin(a) * rad;
    phase[i] = r();
    size[i] = 0.5 + r() * 1.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const px = { value: 1 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uTime: { value: 0 }, uPx: px, uColor: { value: new THREE.Color("#f2cf7a") } },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uPx;
      varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * 0.05 + aPhase;
        p.y = mod(p.y + t * 7.0, 9.0) + 0.15;
        p.x += sin(t * 3.1 + aPhase * 6.28) * 0.4;
        p.z += cos(t * 2.6 + aPhase * 4.1) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPx * 26.0 / max(-mv.z, 0.1);
        vA = 0.25 + 0.75 * (0.5 + 0.5 * sin(uTime * 1.7 + aPhase * 40.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(uColor * a * vA, a * vA);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, px };
}

/* ---------------- 鹤影 ---------------- */

function createCrane(): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  const v = [
    /* 身 */
    0.95, 0, 0, -0.1, 0, 0.13, -0.95, 0, 0, 0.95, 0, 0, -0.95, 0, 0, -0.1, 0, -0.13,
    /* 左翼 */
    0.2, 0, 0, -0.45, 0, 1.7, -0.1, 0, 0.1,
    /* 右翼 */
    0.2, 0, 0, -0.1, 0, -0.1, -0.45, 0, -1.7,
    /* 颈 */
    0.95, 0, 0, 1.5, 0.12, 0, 0.7, 0, 0.08,
  ];
  geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uTime: { value: 0 }, uPhase: { value: 0 }, uColor: { value: new THREE.Color("#07090c") } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPhase;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 5.2 + uPhase) * abs(p.z) * 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------------- 组装 ---------------- */

export function createWorld(quality: Quality, fogColor: THREE.Color, fogDensity: number): World {
  const group = new THREE.Group();
  const moonPos = new THREE.Vector3(0, 13.2, -76);
  const moonDir = moonPos.clone().normalize();
  const moonColor = new THREE.Color("#ffe9b8");

  group.add(createSky(moonDir));

  /* 月轮 + 光晕 */
  const glow = glowTexture();
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(6.35, 72),
    new THREE.MeshBasicMaterial({
      map: moonTexture(quality === "low" ? 256 : 512),
      transparent: true,
      depthWrite: false,
      fog: false,
      color: new THREE.Color(1.46, 1.42, 1.33),
    }),
  );
  moon.position.copy(moonPos);
  moon.lookAt(0, 3, 0);
  group.add(moon);

  const haloBig = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glow,
      color: "#ffd99a",
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  haloBig.position.copy(moonPos);
  haloBig.scale.setScalar(40);
  group.add(haloBig);

  const haloSmall = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glow,
      color: "#fff0cc",
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  haloSmall.position.copy(moonPos);
  haloSmall.scale.setScalar(20);
  group.add(haloSmall);

  /* 层峦 */
  const layers: Array<[number, number, number, number, string, string]> = [
    [11, -150, 16, 20, "#507186", "#92b2bd"],
    [23, -118, 10, 18, "#2e4c65", "#7796a3"],
    [37, -88, 5, 12, "#203950", "#5d788a"],
    [53, -60, 3, 7, "#142939", "#375569"],
    [71, -38, 1, 4.8, "#091725", "#233f50"],
  ];
  for (const [seed, z, base, amp, top, bottom] of layers) {
    group.add(
      ridge(seed, z, base, amp, 0.018, new THREE.Color(top), new THREE.Color(bottom), quality === "low"),
    );
  }

  /* 墨湖 */
  const lake = createLake(moonDir, fogColor, fogDensity);
  group.add(lake);
  // 山脚的雾带把远岸和湖面接起来
  const fogBank = new THREE.Mesh(
    new THREE.PlaneGeometry(230, 12),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;void main(){
       float y=v.y-.42+.028*sin(v.x*124.)+.016*sin(v.x*54.);
       float fog=exp(-y*y*47.)*(.33+.15*sin(v.x*68.));
       gl_FragColor=vec4(.17,.26,.32,fog);
    }`,
    }),
  );
  fogBank.position.set(0, 0.32, -34);
  group.add(fogBank);

  /* 云气 */
  const clouds: Array<{ mesh: THREE.Mesh; speed: number; span: number }> = [];
  const cr = rng(808);
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: inkCloudTexture(100 + i * 7),
      transparent: true,
      opacity: 0.16 + cr() * 0.23,
      depthWrite: false,
      fog: false,
      color: i % 2 === 0 ? "#d8d2c4" : "#8e97a6",
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    const z = -34 - i * 16 - cr() * 8;
    mesh.position.set(-120 + cr() * 240, 1 + cr() * 8, z);
    mesh.scale.set(70 + cr() * 70, 6 + cr() * 8, 1);
    group.add(mesh);
    clouds.push({ mesh, speed: 0.12 + cr() * 0.32, span: 190 });
  }

  /* 星 */
  const sr = rng(1717);
  const starPos = new Float32Array(520 * 3);
  for (let i = 0; i < 520; i++) {
    const a = sr() * TAU;
    const y = 0.12 + sr() * 0.88;
    const rad = Math.sqrt(1 - y * y);
    starPos[i * 3] = Math.cos(a) * rad * 380;
    starPos[i * 3 + 1] = y * 380;
    starPos[i * 3 + 2] = Math.sin(a) * rad * 380;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      color: "#e9dfc6",
      size: 1.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      fog: false,
    }),
  );
  stars.frustumCulled = false;
  group.add(stars);

  /* 金尘 */
  const dust = createDust(quality === "high" ? 270 : 110);
  group.add(dust.points);

  /* 鹤 */
  const cranes = new THREE.Group();
  const craneMeshes: THREE.Mesh[] = [];
  const formation: Array<[number, number, number]> = [
    [0, 0, 0],
    [-3.2, 0.7, 2.2],
    [-3.4, -0.5, -2.2],
    [-6.6, 1.2, 4.4],
    [-6.9, -0.9, -4.4],
    [-10, 1.6, 6.6],
    [-10.4, -1.3, -6.6],
  ];
  formation.forEach(([x, y, z], i) => {
    const c = createCrane();
    c.position.set(x, y, z);
    c.scale.setScalar(1.5);
    (c.material as THREE.ShaderMaterial).uniforms.uPhase.value = i * 1.3;
    cranes.add(c);
    craneMeshes.push(c);
  });
  cranes.position.set(-39, 9, -46);
  group.add(cranes);

  /* 祭台：天圆地方 */
  const altar = new THREE.Group();
  const slabMat = new THREE.MeshStandardMaterial({ color: "#1a1610", roughness: 0.82, metalness: 0.25 });
  // 同心石阶，让水镜的外缘与湖面相接
  for (let i = 0; i < 3; i++) {
    const slab = new THREE.Mesh(
      new THREE.CylinderGeometry(7.31 + 0.14 * i, 7.44 + 0.14 * i, 0.25, 128, 1, quality === "low"),
      slabMat,
    );
    slab.position.y = -0.13 - 0.25 * i;
    slab.receiveShadow = true;
    altar.add(slab);
  }

  const tex = altarTextures();
  const topPlate = new THREE.Mesh(
    quality === "low" ? new THREE.RingGeometry(5.1, 7.3, 128) : new THREE.CircleGeometry(7.3, 144),
    new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bump,
      bumpScale: 0.42,
      roughness: 0.5,
      metalness: 0.31,
      emissiveMap: quality === "low" ? tex.map : null,
      emissive: quality === "low" ? "#787066" : "#000000",
    }),
  );
  if (quality === "low") topPlate.renderOrder = -3;
  topPlate.rotation.x = -Math.PI / 2;
  topPlate.position.y = 0.004;
  topPlate.receiveShadow = true;
  altar.add(topPlate);

  const goldMat = new THREE.MeshStandardMaterial({
    color: "#d8b878",
    metalness: quality === "low" ? 0.58 : 1,
    roughness: 0.26,
    emissive: "#4a360c",
    emissiveIntensity: quality === "low" ? 1.35 : 0.7,
  });
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(5.34, 0.047, quality === "low" ? 6 : 12, quality === "low" ? 112 : 160),
    goldMat,
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.07;
  altar.add(ring);

  /* 四角灯 */
  const bronze = new THREE.MeshStandardMaterial({
    color: "#6b5224",
    metalness: quality === "low" ? 0.52 : 0.9,
    roughness: 0.42,
    emissive: quality === "low" ? "#312110" : "#000000",
  });
  const lamps: THREE.PointLight[] = [];
  const flames: THREE.Sprite[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      if (sz === 1) continue;
      const x = sx * 5.9;
      const z = sz * 3.85;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.56, 18), bronze);
      foot.position.set(x, 0.28, z);
      foot.castShadow = true;
      altar.add(foot);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.26, 0.2, 22), bronze);
      bowl.position.set(x, 0.64, z);
      altar.add(bowl);
      const flame = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glow,
          color: "#ffb866",
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      );
      flame.position.set(x, 1.03, z);
      const wick = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.5, 0.8) }),
      );
      wick.position.copy(flame.position);
      wick.scale.set(1, 2.35, 1);
      altar.add(wick);
      flame.scale.setScalar(1.2);
      altar.add(flame);
      flames.push(flame);
      const light = new THREE.PointLight("#ffa24d", 6, 20, 2);
      light.position.set(x, 1.1, z);
      altar.add(light);
      lamps.push(light);
    }
  }
  group.add(altar);

  /* 光 */
  const hemi = new THREE.HemisphereLight("#8fa3c4", "#1a140c", 0.8);
  group.add(hemi);

  const keyLight = new THREE.DirectionalLight("#ffe7b8", 1.65);
  keyLight.position.copy(moonDir).multiplyScalar(42);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(quality === "high" ? 2048 : 1024, quality === "high" ? 2048 : 1024);
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 90;
  keyLight.shadow.camera.left = -11;
  keyLight.shadow.camera.right = 11;
  keyLight.shadow.camera.top = 11;
  keyLight.shadow.camera.bottom = -11;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.03;
  group.add(keyLight);
  group.add(keyLight.target);

  const fill = new THREE.DirectionalLight("#9db4d8", 0.75);
  fill.position.set(6, 9, 16);
  group.add(fill);

  /* 月华如练：一束自上而下的柔光罩住祭台 */
  const pool = new THREE.SpotLight("#ffe2b0", 15, 48, 0.62, 0.9, 1.3);
  pool.position.set(-4, 17, 5);
  pool.target.position.set(0, 0, 0);
  group.add(pool);
  group.add(pool.target);

  return {
    group,
    moonPos,
    moonDir,
    moonColor,
    keyLight,
    update(t, dt, focus, reveal, economy) {
      pool.intensity = 40 + focus * 26 + reveal * 230;
      fill.intensity = (quality === "low" ? 1.28 : 0.95) + focus * 0.18;
      hemi.intensity = 0.98 - focus * 0.24;
      dust.points.geometry.setDrawRange(0, economy ? 60 : quality === "high" ? 270 : 110);
      (lake.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      const dm = dust.points.material as THREE.ShaderMaterial;
      dm.uniforms.uTime.value = t;
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > c.span) c.mesh.position.x = -c.span;
      }
      cranes.position.x += 1.5 * dt;
      if (cranes.position.x > 95) cranes.position.x = -110;
      cranes.position.y = 9 + Math.sin(t * 0.3) * 0.8;
      for (const c of craneMeshes) {
        (c.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      }
      lamps.forEach((l, i) => {
        const f = 0.86 + 0.1 * Math.sin(t * 7.3 + i * 2.1) + 0.05 * Math.sin(t * 13.7 + i * 4.3);
        l.intensity = 6 * f;
        flames[i].scale.setScalar(1.05 + 0.2 * f);
      });
      haloBig.material.opacity = 0.076 + 0.01 * Math.sin(t * 0.6);
    },
    setPixelRatio(pr) {
      dust.px.value = pr;
    },
  };
}
