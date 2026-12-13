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
  update: (t: number, dt: number) => void;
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
      uTop: { value: new THREE.Color("#04060a") },
      uMid: { value: new THREE.Color("#0d131c") },
      uHorizon: { value: new THREE.Color("#23262c") },
      uGlow: { value: new THREE.Color("#e8c47a") },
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
        col += uGlow * pow(m, 5.0) * 0.12;
        col += uGlow * pow(m, 36.0) * 0.2;
        float n = fract(sin(dot(d.xy * 310.0 + d.z * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.012;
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
): THREE.Mesh {
  const width = 280;
  const step = 2;
  const n = Math.floor((width * 2) / step) + 1;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = -width + i * step;
    const h = base + amp * fbm1(x * freq + seed, 5) + amp * 0.22 * Math.sin(x * 0.045 + seed * 3.1);
    pos.push(x, h, z, x, -6, z);
    col.push(top.r, top.g, top.b, bottom.r, bottom.g, bottom.b);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------------- 墨湖 ---------------- */

function createLake(moonDir: THREE.Vector3, fogColor: THREE.Color, fogDensity: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#05070a") },
      uHorizon: { value: new THREE.Color("#1d2026") },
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
        float dist = length(p);
        float w = sin(p.x * 0.9 + uTime * 0.4) * 0.5 + sin(p.y * 1.3 - uTime * 0.3) * 0.5;
        vec2 m = normalize(uMoonDir.xz);
        float along = dot(p, m);
        float across = dot(p, vec2(-m.y, m.x));
        /* 月光碎在水面：一道窄长的光路，被波纹切成断续的碎金 */
        float band = exp(-across * across * 0.22) * smoothstep(-4.0, 34.0, along) * exp(-dist * 0.012);
        float dash = smoothstep(0.35, 0.9, 0.5 + 0.5 * sin(along * 3.6 - uTime * 0.9 + w * 4.0));
        float ripple = 0.55 + 0.45 * sin(across * 5.0 + uTime * 1.3 + w * 2.4);
        vec3 col = mix(uDeep, uHorizon, smoothstep(18.0, 170.0, dist));
        col += uMoonColor * band * dash * ripple * 0.3;
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -1.2;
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
  const moonPos = new THREE.Vector3(-9, 11, -62);
  const moonDir = moonPos.clone().normalize();
  const moonColor = new THREE.Color("#ffe9b8");

  group.add(createSky(moonDir));

  /* 月轮 + 光晕 */
  const glow = glowTexture();
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(7.5, 72),
    new THREE.MeshBasicMaterial({
      map: moonTexture(),
      transparent: true,
      depthWrite: false,
      fog: false,
      color: new THREE.Color(1.0, 0.96, 0.84),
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
    [11, -150, 16, 12, "#3a3f48", "#23262c"],
    [23, -118, 11, 10, "#30353e", "#1c1f25"],
    [37, -88, 7, 7.5, "#252a32", "#16191e"],
    [53, -60, 5, 5.5, "#1b1f26", "#111418"],
    [71, -38, 3.5, 4.2, "#12151a", "#0b0d10"],
  ];
  for (const [seed, z, base, amp, top, bottom] of layers) {
    group.add(ridge(seed, z, base, amp, 0.018, new THREE.Color(top), new THREE.Color(bottom)));
  }

  /* 墨湖 */
  const lake = createLake(moonDir, fogColor, fogDensity);
  group.add(lake);

  /* 云气 */
  const clouds: Array<{ mesh: THREE.Mesh; speed: number; span: number }> = [];
  const cr = rng(808);
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: inkCloudTexture(100 + i * 7),
      transparent: true,
      opacity: 0.3 + cr() * 0.25,
      depthWrite: false,
      fog: false,
      color: i % 2 === 0 ? "#d8d2c4" : "#8e97a6",
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    const z = -34 - i * 16 - cr() * 8;
    mesh.position.set(-120 + cr() * 240, 5 + cr() * 16, z);
    mesh.scale.set(70 + cr() * 70, 12 + cr() * 12, 1);
    group.add(mesh);
    clouds.push({ mesh, speed: 0.35 + cr() * 0.5, span: 190 });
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
  const dust = createDust(quality === "high" ? 700 : 380);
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
  cranes.position.set(-70, 17, -46);
  group.add(cranes);

  /* 祭台：天圆地方 */
  const altar = new THREE.Group();
  const slabMat = new THREE.MeshStandardMaterial({ color: "#1a1610", roughness: 0.82, metalness: 0.25 });
  const slab1 = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.5, 15.4), slabMat);
  slab1.position.y = -0.25;
  slab1.receiveShadow = true;
  altar.add(slab1);
  const slab2 = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.45, 17.2), slabMat);
  slab2.position.y = -0.72;
  slab2.receiveShadow = true;
  altar.add(slab2);
  const slab3 = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.5, 19.6), slabMat);
  slab3.position.y = -1.18;
  altar.add(slab3);

  const tex = altarTextures();
  const topPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(14.6, 14.6),
    new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bump,
      bumpScale: 1.6,
      roughness: 0.5,
      metalness: 0.55,
    }),
  );
  topPlate.rotation.x = -Math.PI / 2;
  topPlate.position.y = 0.004;
  topPlate.receiveShadow = true;
  altar.add(topPlate);

  const goldMat = new THREE.MeshStandardMaterial({
    color: "#d9b445",
    metalness: 1,
    roughness: 0.26,
    emissive: "#4a360c",
    emissiveIntensity: 0.7,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.34, 0.085, 12, 160), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.07;
  altar.add(ring);

  /* 四角灯 */
  const bronze = new THREE.MeshStandardMaterial({ color: "#6b5224", metalness: 0.9, roughness: 0.42 });
  const lamps: THREE.PointLight[] = [];
  const flames: THREE.Sprite[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 6.5;
      const z = sz * 6.5;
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
      flame.position.set(x, 0.98, z);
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

  const keyLight = new THREE.DirectionalLight("#ffe7b8", 1.35);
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
  pool.position.set(0, 17, 5);
  pool.target.position.set(0, 0, 0);
  group.add(pool);
  group.add(pool.target);

  return {
    group,
    moonPos,
    moonDir,
    moonColor,
    keyLight,
    update(t, dt) {
      (lake.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      const dm = dust.points.material as THREE.ShaderMaterial;
      dm.uniforms.uTime.value = t;
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > c.span) c.mesh.position.x = -c.span;
      }
      cranes.position.x += 2.4 * dt;
      if (cranes.position.x > 95) cranes.position.x = -110;
      cranes.position.y = 17 + Math.sin(t * 0.3) * 0.8;
      for (const c of craneMeshes) {
        (c.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      }
      lamps.forEach((l, i) => {
        const f = 0.86 + 0.1 * Math.sin(t * 7.3 + i * 2.1) + 0.05 * Math.sin(t * 13.7 + i * 4.3);
        l.intensity = 6 * f;
        flames[i].scale.setScalar(1.05 + 0.2 * f);
      });
      haloBig.material.opacity = 0.11 + 0.03 * Math.sin(t * 0.6);
    },
    setPixelRatio(pr) {
      dust.px.value = pr;
    },
  };
}
