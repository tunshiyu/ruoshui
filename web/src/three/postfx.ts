/* 后期：泛光 + 月华散射 + 暗角 + 宣纸颗粒 + 墨金调色，最后统一做色调映射 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Quality } from "./world";

const GradeShader = {
  name: "InkGrade",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uSunVis: { value: 1 },
    uScatter: { value: 0.065 },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uGrain: { value: 0.0025 },
    uFlash: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSun;
    uniform float uSunVis;
    uniform float uScatter;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uFlash;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;

      /* 月华：朝月轮方向做径向散射，只取高亮部分 */
      vec2 dir = uSun - vUv;
      float dist = length(dir);
      if (uScatter > 0. && dist < .24) {
      vec3 acc = vec3(0.0);
      float w = 1.0;
      for (int i = 1; i <= TAPS; i++) {
        float k = float(i) / float(TAPS);
        vec3 s = texture2D(tDiffuse, vUv + dir * k * 0.86).rgb;
        float lum = dot(s, vec3(0.299, 0.587, 0.114));
        acc += min(s,vec3(1.1))*clamp(lum-.76,0.,.48)*w;
        w *= 0.9;
      }
      col += acc * uScatter * uSunVis * (1.-smoothstep(.02,.24,dist));

      }
      /* 朱砂闪 */
      col += uFlash * vec3(0.5, 0.13, 0.09) * (0.4 + 0.6 * (1.-smoothstep(.1,.9,dist)));

      /* 暗角 */
      vec2 q = vUv - 0.5;
      float v = 1.-smoothstep(.25,.92,length(q * vec2(1.,.92)));
      col *= mix(1.0 - uVignette, 1.0, v);

      /* 墨金调色：暗部偏青墨，亮部偏金 */
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col * vec3(0.9, 0.98, 1.08), col * vec3(1.07, 1.0, 0.9), smoothstep(0.04, 0.55, l));

      /* 宣纸颗粒 */
      float g = hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;
      col += g * uGrain;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
      #ifdef DIRECT_OUTPUT
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      #endif
    }`,
};

export interface Post {
  render: (dt: number, covered: number) => void;
  update: (t: number, sun: THREE.Vector2, sunVis: number) => void;
  setFlash: (v: number) => void;
  setSize: (w: number, h: number, pr: number) => void;
  economy: (v: boolean) => void;
  dispose: () => void;
}

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  quality: Quality,
): Post {
  const mobile = quality === "low";
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type:
      mobile && !renderer.extensions.has("EXT_color_buffer_float")
        ? THREE.UnsignedByteType
        : THREE.HalfFloatType,
    samples: mobile ? 0 : 4,
  });
  const grade = new ShaderPass(GradeShader);
  const uniforms = grade.uniforms;
  const shared = {
    update(t: number, sun: THREE.Vector2, sunVis: number) {
      uniforms.uTime.value = t;
      (uniforms.uSun.value as THREE.Vector2).copy(sun);
      uniforms.uSunVis.value = sunVis;
    },
    setFlash(v: number) {
      uniforms.uFlash.value = v;
    },
  };
  if (mobile) {
    // 复用月晕和灯火精灵。调色、色调映射、sRGB 转换一次写屏，省去全屏多级泛光与交换缓冲。
    grade.material.defines = { TAPS: 3, DIRECT_OUTPUT: 1 };
    grade.renderToScreen = true;
    uniforms.uGrain.value = 0.001;
    let previous = -1;
    return {
      ...shared,

      setSize(w, h, pr) {
        target.setSize(Math.floor(w * pr), Math.floor(h * pr));
        previous = -1;
      },
      render(dt, bottom) {
        if (previous !== bottom) {
          previous = bottom;
          // 离屏目标用物理像素，屏幕裁剪用 CSS 像素。投影和触控坐标仍按完整视口计算。
          const scale = renderer.getPixelRatio();
          const y = Math.floor(bottom * scale);
          target.scissorTest = y > 0;
          target.scissor.set(0, y, target.width, target.height - y);
          renderer.setScissor(
            0,
            bottom,
            Math.ceil(target.width / scale),
            Math.ceil(target.height / scale) - bottom,
          );
          renderer.setScissorTest(y > 0);
        }
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        grade.render(renderer, target, target, dt, false);
      },
      economy(v) {
        uniforms.uScatter.value = v ? 0 : 0.095;
      },
      dispose() {
        grade.dispose();
        target.dispose();
      },
    };
  }
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.24, 0.48, 1.24);
  composer.addPass(bloom);
  grade.material.defines = { TAPS: 12 };
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  return {
    ...shared,
    render: (dt) => composer.render(dt),
    setSize(w, h, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
    },
    economy(v) {
      bloom.enabled = !v;
      uniforms.uScatter.value = v ? 0 : 0.065;
    },
    dispose() {
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
    },
  };
}
