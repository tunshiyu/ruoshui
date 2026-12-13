/* 占卜的三维演出：铜钱、六爻、三卦牌匾、判词卷轴与朱砂印 */
import * as THREE from "three";
import type { Reading } from "../core/types";
import { coinFaceTexture, plaqueTexture, scrollTexture, sealTexture, titleTexture } from "./textures";
import {
  clamp,
  damp,
  disposeTree,
  easeInCubic,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  lerp,
  rng,
  TAU,
  Tweens,
} from "./util";

export type GuaKey = "ben" | "hu" | "bian";
export type Pick = { kind: "line"; index: number } | { kind: "gua"; key: GuaKey };

/** 舞台提供的副作用：涟漪、镜头震动、朱砂闪 */
export interface Fx {
  ripple: (x: number, z: number, strength: number) => void;
  shake: (amount: number) => void;
  flash: (amount: number) => void;
}

interface BarState {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  mat: THREE.MeshPhysicalMaterial;
  base: number;
  y: number;
  drop: number;
  lift: number;
  moving: boolean;
  shown: boolean;
}

interface PlaqueState {
  key: GuaKey;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseY: number;
  hover: number;
}

const GOLD = new THREE.Color("#f2cf7a");
const CINNABAR = new THREE.Color("#e0563f");
const BAR_W = 3.4;
const BAR_H = 0.2;
const BAR_D = 0.66;
const BAR_GAP = 0.5;
const PITCH = 0.62;
const BASE_Y = 0.95;
const YAO_POS = ["初", "二", "三", "四", "五", "上"];

export function lineName(value: number, index: number): string {
  const num = value === 7 || value === 9 ? "九" : "六";
  if (index === 0) return `初${num}`;
  if (index === 5) return `上${num}`;
  return `${num}${YAO_POS[index]}`;
}

export function lineKind(value: number): string {
  return value === 9 ? "老阳 · 动" : value === 7 ? "少阳" : value === 6 ? "老阴 · 动" : "少阴";
}

/* ---------------- 火花粒子 ---------------- */

class Sparks {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly alpha: Float32Array;
  private readonly col: Float32Array;
  private cursor = 0;

  constructor(
    private readonly count: number,
    px: { value: number },
  ) {
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.col = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uPx: px },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute vec3 aColor;
        uniform float uPx;
        varying float vA;
        varying vec3 vC;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uPx * 34.0 * (0.35 + aAlpha) / max(-mv.z, 0.1);
          vA = aAlpha;
          vC = aColor;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying vec3 vC;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, r) * vA;
          gl_FragColor = vec4(vC * a, a);
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  burst(x: number, y: number, z: number, n: number, color: THREE.Color, speed = 2.2): void {
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      const a = Math.random() * TAU;
      const up = 0.4 + Math.random() * 0.9;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * s;
      this.vel[i * 3 + 1] = up * s;
      this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.maxLife[i] = 0.5 + Math.random() * 0.8;
      this.life[i] = this.maxLife[i];
      this.col[i * 3] = color.r;
      this.col[i * 3 + 1] = color.g;
      this.col[i * 3 + 2] = color.b;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 5.2 * dt;
      const drag = Math.exp(-1.6 * dt);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = clamp(this.life[i] / this.maxLife[i]);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
  }
}

/* ---------------- 主体 ---------------- */

export class Divination {
  readonly group = new THREE.Group();
  private readonly tweens = new Tweens();
  private readonly px = { value: 1 };
  private readonly sparks: Sparks;
  private readonly barRoot = new THREE.Group();
  private readonly coins: THREE.Mesh[] = [];
  private readonly rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private readonly dynamic = new THREE.Group();
  private bars: BarState[] = [];
  private plaques: PlaqueState[] = [];
  private title: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; y: number } | null = null;
  private scroll: { group: THREE.Group; mat: THREE.MeshBasicMaterial; roller: THREE.Mesh } | null = null;
  private seal: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } | null = null;
  private pickables: Array<{ obj: THREE.Object3D; pick: Pick }> = [];
  private hover: Pick | null = null;
  private reading: Reading | null = null;
  private question = "";
  private shown = 0;
  private ringCursor = 0;
  private readonly coinRng = rng(31337);

  constructor(private readonly fx: Fx) {
    this.group.add(this.barRoot);
    this.group.add(this.dynamic);

    /* 三枚铜钱：正面「字」、背面「花」，落地朝上决定阴阳 */
    const side = new THREE.MeshStandardMaterial({ color: "#8a6a2c", metalness: 1, roughness: 0.36 });
    const zi = new THREE.MeshStandardMaterial({
      map: coinFaceTexture("zi"),
      metalness: 0.85,
      roughness: 0.42,
    });
    const hua = new THREE.MeshStandardMaterial({
      map: coinFaceTexture("hua"),
      metalness: 0.85,
      roughness: 0.42,
    });
    const coinGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.075, 48);
    for (let i = 0; i < 3; i++) {
      const coin = new THREE.Mesh(coinGeo, [side, zi, hua]);
      coin.visible = false;
      coin.castShadow = true;
      this.coins.push(coin);
      this.group.add(coin);
    }

    /* 冲击波环 */
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: GOLD,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.0, 128), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.06;
      this.rings.push({ mesh, mat });
      this.group.add(mesh);
    }

    this.sparks = new Sparks(220, this.px);
    this.group.add(this.sparks.points);
  }

  get linesShown(): number {
    return this.shown;
  }

  setPixelRatio(pr: number): void {
    this.px.value = pr;
  }

  /* ---------------- 重建 ---------------- */

  setReading(reading: Reading, question: string): void {
    this.clear();
    this.reading = reading;
    this.question = question;
    this.shown = 0;
    this.buildBars(reading);
    this.buildPlaques(reading);
    this.buildTitle(reading);
    this.buildScroll(reading);
  }

  clear(): void {
    this.tweens.clear();
    this.hover = null;
    this.reading = null;
    this.shown = 0;
    for (const b of this.bars) {
      this.barRoot.remove(b.group);
      disposeTree(b.group);
    }
    this.bars = [];
    disposeTree(this.dynamic);
    this.dynamic.clear();
    this.plaques = [];
    this.title = null;
    this.scroll = null;
    this.seal = null;
    this.pickables = [];
    for (const c of this.coins) c.visible = false;
    for (const r of this.rings) r.mat.opacity = 0;
  }

  private buildBars(reading: Reading): void {
    const lines = reading.cast.lines;
    for (let i = 0; i < 6; i++) {
      const value = lines[i];
      const yang = value === 7 || value === 9;
      const moving = value === 6 || value === 9;
      const group = new THREE.Group();
      const y = BASE_Y + i * PITCH;
      group.position.set(0, y, 0);
      group.visible = false;
      const mat = new THREE.MeshPhysicalMaterial({
        color: "#9c8a5c",
        roughness: 0.5,
        metalness: 0.2,
        clearcoat: 0.3,
        clearcoatRoughness: 0.45,
        emissive: moving ? "#b8392a" : "#c9a227",
        emissiveIntensity: moving ? 0.32 : 0.08,
      });
      const meshes: THREE.Mesh[] = [];
      if (yang) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(BAR_W, BAR_H, BAR_D), mat);
        mesh.scale.x = 0.001;
        meshes.push(mesh);
        group.add(mesh);
      } else {
        const w = (BAR_W - BAR_GAP) / 2;
        const geoR = new THREE.BoxGeometry(w, BAR_H, BAR_D);
        geoR.translate(w / 2, 0, 0);
        const geoL = new THREE.BoxGeometry(w, BAR_H, BAR_D);
        geoL.translate(-w / 2, 0, 0);
        const right = new THREE.Mesh(geoR, mat);
        right.position.x = BAR_GAP / 2;
        right.scale.x = 0.001;
        const left = new THREE.Mesh(geoL, mat);
        left.position.x = -BAR_GAP / 2;
        left.scale.x = 0.001;
        meshes.push(right, left);
        group.add(right, left);
      }
      this.barRoot.add(group);
      this.bars.push({
        group,
        meshes,
        mat,
        base: moving ? 0.32 : 0.08,
        y,
        drop: 0,
        lift: 0,
        moving,
        shown: false,
      });
      this.pickables.push({ obj: group, pick: { kind: "line", index: i } });
    }
  }

  private buildPlaques(reading: Reading): void {
    const layout: Array<{ key: GuaKey; pos: [number, number, number]; rot: number }> = [
      { key: "ben", pos: [-5.6, 5.9, -2.6], rot: 0.5 },
      { key: "hu", pos: [0, 7.1, -2.8], rot: 0 },
      { key: "bian", pos: [4.8, 5.9, -2.6], rot: -0.5 },
    ];
    for (const item of layout) {
      const card = reading.guas.find((g) => g.key === item.key);
      if (!card) continue;
      const mat = new THREE.MeshBasicMaterial({
        map: plaqueTexture(card),
        transparent: true,
        opacity: 0,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.62), mat);
      mesh.position.set(item.pos[0], item.pos[1], item.pos[2]);
      mesh.rotation.y = item.rot;
      mesh.visible = false;
      this.dynamic.add(mesh);
      this.plaques.push({ key: item.key, mesh, mat, baseY: item.pos[1], hover: 0 });
      this.pickables.push({ obj: mesh, pick: { kind: "gua", key: item.key } });
    }
  }

  private buildTitle(reading: Reading): void {
    const mat = new THREE.MeshBasicMaterial({
      map: titleTexture(reading.ben.name, `本卦 · ${reading.verdict.word}`),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.5), mat);
    mesh.position.set(0, 5.2, 0.3);
    mesh.visible = false;
    this.dynamic.add(mesh);
    this.title = { mesh, mat, y: 5.2 };
  }

  private buildScroll(reading: Reading): void {
    const W = 1.5;
    const H = 4.4;
    const group = new THREE.Group();
    group.position.set(-4.9, 5.0, 1.0);
    group.rotation.y = 0.62;
    const mat = new THREE.MeshBasicMaterial({
      map: scrollTexture(reading.verdict.word, reading.verdict.sub, this.question),
      transparent: true,
      opacity: 0,
      color: new THREE.Color("#d6cab0"),
      fog: false,
    });
    const geo = new THREE.PlaneGeometry(W, H);
    geo.translate(0, -H / 2, 0);
    const paper = new THREE.Mesh(geo, mat);
    paper.scale.y = 0.001;
    group.add(paper);

    const gold = new THREE.MeshStandardMaterial({
      color: "#d9b445",
      metalness: 1,
      roughness: 0.3,
      emissive: "#4a360c",
      emissiveIntensity: 0.6,
    });
    const rollerGeo = new THREE.CylinderGeometry(0.07, 0.07, W + 0.24, 14);
    rollerGeo.rotateZ(Math.PI / 2);
    const top = new THREE.Mesh(rollerGeo, gold);
    group.add(top);
    const roller = new THREE.Mesh(rollerGeo, gold);
    group.add(roller);
    group.visible = false;
    this.dynamic.add(group);
    this.scroll = { group, mat, roller };

    const sealMat = new THREE.MeshBasicMaterial({
      map: sealTexture(reading.verdict.word),
      transparent: true,
      opacity: 0,
      fog: false,
    });
    const seal = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), sealMat);
    seal.position.set(-0.3, -H + 0.75, 1.4);
    seal.scale.setScalar(2.4);
    seal.visible = false;
    group.add(seal);
    this.seal = { mesh: seal, mat: sealMat };
  }

  /* ---------------- 演出 ---------------- */

  /** 掷第 n 爻：铜钱起落 → 落水 → 爻线由中心向两端画开 */
  async toss(): Promise<number> {
    const reading = this.reading;
    if (!reading || this.shown >= 6) return -1;
    const i = this.shown;
    if (reading.meta.method === "coin") await this.tossCoins(reading.cast.lines[i]);
    /* 时间卦不掷钱：用真实时间等一拍，慢设备上也不会被动画帧率拖住 */ else
      await new Promise<void>((r) => window.setTimeout(r, 280));
    this.revealBar(i);
    this.shown++;
    return i;
  }

  private tossCoins(line: number): Promise<void> {
    return new Promise((resolve) => {
      const ziCount = clamp(line - 6, 0, 3);
      const faces: Array<"zi" | "hua"> = [0, 1, 2].map((j) => (j < ziCount ? "zi" : "hua"));
      /* 打乱顺序，避免总是同一枚朝上 */
      for (let k = faces.length - 1; k > 0; k--) {
        const j = Math.floor(this.coinRng() * (k + 1));
        const t = faces[k];
        faces[k] = faces[j];
        faces[j] = t;
      }
      let landed = 0;
      this.coins.forEach((coin, idx) => {
        const start = new THREE.Vector3(-0.9 + idx * 0.9, 3.5, 5.4);
        const land = new THREE.Vector3(-1.05 + idx * 1.05, 0.1, 1.9);
        const finalRot = faces[idx] === "zi" ? 0 : Math.PI;
        const spins = 4 + Math.floor(this.coinRng() * 3);
        const delay = idx * 0.09;
        coin.visible = true;
        coin.scale.setScalar(1);
        coin.position.copy(start);
        this.tweens.add({
          dur: 1.05,
          delay,
          ease: (k) => k,
          update: (k) => {
            const kk = easeOutCubic(k);
            coin.position.x = lerp(start.x, land.x, kk);
            coin.position.z = lerp(start.z, land.z, kk);
            coin.position.y = lerp(start.y, land.y, kk) + 4 * 1.5 * kk * (1 - kk);
            coin.rotation.x = finalRot + (1 - kk) * spins * TAU;
            coin.rotation.z = (1 - kk) * 0.9 * Math.sin(k * 18);
          },
          done: () => {
            this.fx.ripple(land.x, land.z, 0.45);
            this.sparks.burst(land.x, 0.15, land.z, 12, GOLD, 1.8);
            if (landed === 0) this.fx.shake(0.06);
            landed++;
            if (landed < 3) return;
            /* 三钱落定：稍停，再让爻线生长，随后铜钱沉入水中 */
            void this.tweens.wait(0.34).then(() => {
              this.tweens.add({
                dur: 0.5,
                ease: (k) => k,
                update: (k) => {
                  coin.visible = true;
                  for (const c of this.coins) {
                    c.scale.setScalar(Math.max(0.001, 1 - easeInCubic(k)));
                    c.position.y = 0.1 - k * 0.12;
                  }
                },
                done: () => {
                  for (const c of this.coins) c.visible = false;
                  resolve();
                },
              });
            });
          },
        });
      });
    });
  }

  private revealBar(i: number): void {
    const bar = this.bars[i];
    if (!bar) return;
    bar.shown = true;
    bar.group.visible = true;
    this.tweens.add({
      dur: 0.85,
      ease: (k) => k,
      update: (k) => {
        const s = easeOutExpo(k);
        for (const m of bar.meshes) m.scale.x = Math.max(0.001, s);
        bar.drop = 0.4 * (1 - easeOutBack(k));
        bar.mat.emissiveIntensity = bar.base + (1 - k) * 1.3;
      },
      done: () => {
        bar.drop = 0;
        bar.mat.emissiveIntensity = bar.base;
      },
    });
    this.fx.ripple(0, 0.25, 0.26);
    this.sparks.burst(0, bar.y, 0.2, 10, GOLD, 1.4);
    this.pulseRing(0.55, GOLD, 0.9);
  }

  /** 六爻成卦后：题字 → 三卦牌匾 → 卷轴展开 → 落印 */
  async reveal(): Promise<void> {
    if (!this.reading) return;
    await this.tweens.wait(0.45);
    if (this.title) {
      const t = this.title;
      t.mesh.visible = true;
      this.tweens.add({
        dur: 1.1,
        ease: (k) => k,
        update: (k) => {
          t.mat.opacity = easeOutCubic(k);
          t.mesh.scale.setScalar(lerp(0.82, 1, easeOutBack(k)));
        },
      });
    }
    await this.tweens.wait(0.5);
    this.plaques.forEach((p, idx) => {
      p.mesh.visible = true;
      this.tweens.add({
        dur: 0.9,
        delay: idx * 0.16,
        ease: (k) => k,
        update: (k) => {
          p.mat.opacity = easeOutCubic(k);
          p.mesh.scale.setScalar(lerp(0.8, 1, easeOutBack(k)));
        },
      });
    });
    await this.tweens.wait(0.75);
    if (this.scroll) {
      const s = this.scroll;
      s.group.visible = true;
      const H = 4.4;
      this.tweens.add({
        dur: 1.15,
        ease: (k) => k,
        update: (k) => {
          const kk = easeOutCubic(k);
          s.mat.opacity = Math.min(1, kk * 1.6);
          const paper = s.group.children[0] as THREE.Mesh;
          paper.scale.y = Math.max(0.001, kk);
          s.roller.position.y = -H * kk;
        },
      });
    }
    await this.tweens.wait(1.25);
    await this.stamp();
  }

  private stamp(): Promise<void> {
    return new Promise((resolve) => {
      const seal = this.seal;
      if (!seal) {
        resolve();
        return;
      }
      seal.mesh.visible = true;
      const targetZ = 0.03;
      const targetScale = 1;
      this.tweens.add({
        dur: 0.3,
        ease: (k) => k,
        update: (k) => {
          const kk = easeInCubic(k);
          seal.mesh.position.z = lerp(1.4, targetZ, kk);
          seal.mesh.scale.setScalar(lerp(2.4, targetScale, kk));
          seal.mat.opacity = kk;
        },
        done: () => {
          seal.mesh.position.z = targetZ;
          seal.mesh.scale.setScalar(targetScale);
          seal.mat.opacity = 1;
          this.fx.shake(0.45);
          this.fx.flash(1);
          this.fx.ripple(0, 0, 0.8);
          this.pulseRing(1.25, CINNABAR, 1.3);
          const wp = new THREE.Vector3();
          seal.mesh.getWorldPosition(wp);
          this.sparks.burst(wp.x, wp.y, wp.z, 46, CINNABAR, 3.1);
          this.tweens.add({
            dur: 0.5,
            ease: (k) => k,
            update: (k) => {
              seal.mesh.scale.setScalar(1 + 0.08 * Math.sin(k * Math.PI));
            },
            done: () => resolve(),
          });
        },
      });
    });
  }

  private pulseRing(strength: number, color: THREE.Color, dur: number): void {
    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    ring.mat.color.copy(color);
    this.tweens.add({
      dur,
      ease: (k) => k,
      update: (k) => {
        const s = 0.5 + k * 5.4 * strength;
        ring.mesh.scale.set(s, s, 1);
        ring.mat.opacity = (1 - k) * 0.75 * Math.min(1, strength);
      },
      done: () => {
        ring.mat.opacity = 0;
      },
    });
  }

  /* ---------------- 交互 ---------------- */

  pick(raycaster: THREE.Raycaster): Pick | null {
    const objs = this.pickables.filter((p) => p.obj.visible).map((p) => p.obj);
    if (!objs.length) return null;
    const hit = raycaster.intersectObjects(objs, true)[0];
    if (!hit) return null;
    let node: THREE.Object3D | null = hit.object;
    while (node) {
      const found = this.pickables.find((p) => p.obj === node);
      if (found) return found.pick;
      node = node.parent;
    }
    return null;
  }

  setHover(pick: Pick | null): void {
    this.hover = pick;
  }

  update(t: number, dt: number): void {
    this.tweens.update(dt);
    this.sparks.update(dt);

    for (let i = 0; i < this.bars.length; i++) {
      const b = this.bars[i];
      if (!b.shown) continue;
      const hovered = this.hover?.kind === "line" && this.hover.index === i;
      b.lift = damp(b.lift, hovered ? 0.16 : 0, 9, dt);
      b.group.position.y = b.y - b.drop + b.lift + Math.sin(t * 0.9 + i * 0.55) * 0.035;
      if (b.moving) {
        b.mat.emissiveIntensity = Math.max(
          b.mat.emissiveIntensity,
          b.base + 0.2 * (0.5 + 0.5 * Math.sin(t * 3 + i)),
        );
      }
      if (hovered) b.mat.emissiveIntensity = Math.max(b.mat.emissiveIntensity, b.base + 0.45);
    }

    for (const p of this.plaques) {
      const hovered = this.hover?.kind === "gua" && this.hover.key === p.key;
      p.hover = damp(p.hover, hovered ? 1 : 0, 9, dt);
      p.mesh.position.y = p.baseY + Math.sin(t * 0.7 + p.baseY) * 0.06 + p.hover * 0.12;
      const c = 1 + p.hover * 0.3;
      p.mat.color.setRGB(c, c, c);
    }

    if (this.title) {
      this.title.mesh.position.y = this.title.y + Math.sin(t * 0.8) * 0.05;
    }
  }

  dispose(): void {
    this.clear();
    disposeTree(this.group);
  }
}
