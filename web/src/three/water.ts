/* 明镜：祭台中央的水面。
 * 用 Reflector 做真实的平面反射，再叠加程序化涟漪（鼠标划过、钱币落水、印章震动）。 */
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { waterFlowTexture, waterNormalTexture } from "./textures";

export const MAX_RIPPLES = 10;

const VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec3 vWorld;
void main() {
  vUv = textureMatrix * vec4(position, 1.0);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform float uTime;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform vec3 uDeep;
uniform vec3 uTint;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uReflect;
uniform float uFocus;
uniform float uGlow;
uniform sampler2D tNormal;
uniform sampler2D tFlow;
uniform float uNormalStrength;
uniform float uFlowStrength;
varying vec4 vUv;
varying vec3 vWorld;

#ifdef MOBILE_WATER
// 直接计算涟漪高度及其径向导数，避免每个片元重复求三次水面高度。
vec3 wave(vec2 p, vec4 r) {
  float age = uTime - r.z;
  if (age < 0.0 || age > 3.8 || r.w <= 0.0) return vec3(0.);
  vec2 diff = p - r.xy;
  float d = length(diff);
  float x = d - age * 1.25;
  if (abs(x) > 1.65) return vec3(0.);
  vec2 f = vec2(x, x + .55);
  vec2 freq = vec2(9., 11.);
  vec2 rate = vec2(3.2, 5.4);
  vec2 env = vec2(1., .34) * exp(-f * f * rate - vec2(age * 1.05 + d * .18)) * (r.w * .8);
  vec2 h = env * cos(freq * f);
  vec2 slope = (-2. * rate * f - .18) * h - freq * env * sin(freq * f);
  return vec3(h.x + h.y, diff * ((slope.x + slope.y) / max(d, .001)));
}
#else
float rippleH(vec2 p, vec4 r, float t) {
  float age = t - r.z;
  if (age < 0.0 || age > 3.8 || r.w <= 0.0) return 0.0;
  float d = length(p - r.xy);
  float front = age * 1.25;
  float x = d - front;
  /* 主波峰：窄高斯包络 + 单周期余弦，不再是一整片连续正弦带 */
  float crest = exp(-x * x * 3.2) * cos(x * 9.0);
  /* 拖尾：稍弱、稍慢的第二道环，制造自然衰减 */
  float xt = d - (front - 0.55);
  float trail = exp(-xt * xt * 5.4) * cos(xt * 11.0) * 0.34;
  float decay = exp(-age * 1.05) * exp(-d * 0.18);
  return (crest + trail) * decay * r.w * 0.8;
}

float ambientH(vec2 p, float t) {
  /* 只留极小振幅的高频扰动，避免整片水面出现连在一起的波纹 */
  float h = 0.0;
  h += sin(p.x * 6.3 + t * 1.7) * 0.0016;
  h += sin(p.y * 7.9 - t * 1.4) * 0.0013;
  h += sin((p.x + p.y) * 11.7 + t * 2.2) * 0.0008;
  h += sin((p.x - p.y) * 15.1 - t * 2.8) * 0.0005;
  return h;
}

float height(vec2 p, float t) {
  float h = ambientH(p, t);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) h += rippleH(p, uRipples[i], t);
  return h;
}

#endif

void main() {
  vec2 p = vWorld.xz;
  #ifdef MOBILE_WATER
  vec3 surface = vec3(0.);
  for (int i = 0; i < 5; i++) surface += wave(p, uRipples[i]);
  float h0 = surface.x;
  vec2 slopeRipple = -surface.yz - .01 * cos(p * vec2(6.3, 7.9) + uTime * vec2(1.7, -1.4));
  #else
  float e = 0.07;
  float h0 = height(p, uTime);
  float hx = height(p + vec2(e, 0.0), uTime);
  float hz = height(p + vec2(0.0, e), uTime);
  vec3 nRipple = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));
  vec2 slopeRipple = nRipple.xz / max(nRipple.y, 0.28);

  #endif
  float dist = length(cameraPosition - vWorld);
  float nearFade = 1.-smoothstep(3.,24.,dist);

  /* 流动场：低频方向 + 碎浪通道 */
  vec3 flowTex = texture2D(tFlow, p * 0.075 + vec2(uTime * 0.006, -uTime * 0.004)).rgb;
  vec2 flow = flowTex.rg * 2.0 - 1.0;

  /* 双层法线：不同尺度、不同流速；第二层被流动场轻微扰动 */
  vec2 uvA = p * 0.09 + vec2(uTime * 0.012, uTime * 0.008);
  vec2 uvB = p * 0.16 - vec2(uTime * 0.009, -uTime * 0.014);
  uvB += flow * 0.06 * uFlowStrength;
  vec3 nA = texture2D(tNormal, uvA).xyz * 2.0 - 1.0;
  vec3 nB = texture2D(tNormal, uvB).xyz * 2.0 - 1.0;
  vec2 slopeWater = (nA.xy + nB.xy * 0.8) * uNormalStrength * nearFade;

  vec2 slope = slopeWater*(1.-.78*uFocus) + slopeRipple*.39;
  vec3 n = normalize(vec3(slope.x, 1.0, slope.y));

  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 3.4);
  float slopeMag = length(n.xz);

  /* 反射：主采样 + 一次垂直方向的弱采样，得到轻微粗糙感，镜面不再死板 */
  vec4 uv = vUv;
  uv.xy += n.xz * 0.075 * uv.w;
  vec3 refl = texture2DProj(tDiffuse, uv).rgb;
  vec4 uv2 = vUv;
  uv2.xy += n.zx * 0.06 * uv2.w;
  refl = mix(refl, texture2DProj(tDiffuse, uv2).rgb, 0.34) * color * uReflect;

  vec3 L = normalize(uMoonDir);
  vec3 H = normalize(L + V);
  float ndh = max(dot(n, H), 0.0);
  float spec = pow(ndh, 340.0) * .45;
  float sheen = pow(ndh, 26.0) * 0.07;

  /* 波纹斜面接光：哪里倾斜，哪里泛起一线碎金 */
  float crest = pow(clamp(slopeMag * 3.2, 0.0, 1.0), 1.7) * 0.09;

  /* 细碎星芒：只在高光区、以很低密度闪烁 */
  float sparkle = smoothstep(0.94, 1.0, flowTex.b) * fres * 0.1;

  vec3 base = mix(uDeep, uTint, 0.14 + clamp(h0 * 5.0, -0.08, 0.24));
  vec3 col = mix(base, refl, clamp(0.24 + fres * 0.61, 0.0, 0.9));
  col += uMoonColor * (spec + sheen + crest + sparkle);
  float streak = sin(p.y*32.+flow.y*12.+sin(p.x*11.+uTime)*2.+uTime*1.1);
  float path = exp(-pow(abs(p.x+flow.x*.46),2.)*2.)*(.07+.26*smoothstep(.62,1.,streak));
  col += uMoonColor*(path*(1.-.6*uFocus)*(.6-.09*p.y)+.06*max(h0,0.)+uGlow*exp(-dot(p,p)*.13));

  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

export interface WaterOptions {
  radius: number;
  size: number;
  multisample: number;
  mobile: boolean;
  fogColor: THREE.Color;
  fogDensity: number;
}

export interface WaterHandle {
  mesh: Reflector;
  addRipple: (x: number, z: number, strength: number, time: number) => void;
  update: (time: number, focus: number, clock: number, interval?: number) => void;
  invalidate: () => void;
  setMoon: (dir: THREE.Vector3, color: THREE.Color) => void;
  setGlow: (v: number) => void;
  dispose: () => void;
}

export function createWater(opts: WaterOptions): WaterHandle {
  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  const normalMap = waterNormalTexture(256);
  const flowMap = waterFlowTexture(128);
  const shader = {
    name: "WaterMirror",
    uniforms: {
      color: { value: new THREE.Color(0xffffff) },
      tDiffuse: { value: null as THREE.Texture | null },
      textureMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uRipples: { value: ripples },
      uDeep: { value: new THREE.Color("#0e2632") },
      uTint: { value: new THREE.Color("#306275") },
      uMoonDir: { value: new THREE.Vector3(-0.3, 0.4, -0.85).normalize() },
      uMoonColor: { value: new THREE.Color("#ffe9b8") },
      uFogColor: { value: opts.fogColor.clone() },
      uFogDensity: { value: opts.fogDensity },
      uReflect: { value: 0.92 },
      uFocus: { value: 0 },
      uGlow: { value: 0 },
      tNormal: { value: normalMap },
      tFlow: { value: flowMap },
      uNormalStrength: { value: 0.27 },
      uFlowStrength: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: opts.mobile ? `#define MOBILE_WATER\n${FRAG}` : FRAG,
  };

  const mesh = new Reflector(new THREE.CircleGeometry(opts.radius, 96), {
    clipBias: 0.003,
    textureWidth: opts.size,
    textureHeight: opts.size,
    multisample: opts.multisample,
    shader,
  });
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;

  const uniforms = (mesh.material as THREE.ShaderMaterial).uniforms;
  const slots = uniforms.uRipples.value as THREE.Vector4[];
  let cursor = 0;
  let next = 0;
  let refresh = true;
  if (opts.mobile) {
    // 缓存的是平面倒影，表面法线、水波和高光仍逐帧绘制。
    // 水镜先写深度，避免遮挡区的石台和湖面重复着色。
    mesh.renderOrder = -5;
    mesh.getRenderTarget().texture.type = THREE.UnsignedByteType;
    const reflect = mesh.onBeforeRender;
    mesh.onBeforeRender = (...args) => {
      if (refresh) reflect.apply(mesh, args);
    };
  }

  return {
    mesh,
    addRipple(x, z, strength, time) {
      slots[cursor].set(x, z, time, strength);
      cursor = (cursor + 1) % (opts.mobile ? 5 : MAX_RIPPLES);
      next = 0;
    },
    invalidate() {
      next = 0;
    },
    update(time, focus, clock, interval = 0) {
      refresh = clock >= next - 0.001;
      if (refresh) next = clock + interval;
      uniforms.uFocus.value = focus;
      uniforms.uTime.value = time;
    },
    setMoon(dir, color) {
      (uniforms.uMoonDir.value as THREE.Vector3).copy(dir);
      (uniforms.uMoonColor.value as THREE.Color).copy(color);
    },
    setGlow(v) {
      uniforms.uGlow.value = v;
    },
    dispose() {
      uniforms.tNormal.value.dispose();
      uniforms.tFlow.value.dispose();
      mesh.geometry.dispose();
      normalMap.dispose();
      flowMap.dispose();
      mesh.dispose();
    },
  };
}
