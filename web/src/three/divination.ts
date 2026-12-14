/* 占卜的三维演出：铜钱、六爻、三卦牌匾、判词卷轴与朱砂印 */
import * as THREE from "three";
import type { Reading } from "../core/types";
import { createCoins, hourDial } from "./objects";
import { closeup, coinFaces, flight, tossTiming } from "./ritual";
import { plaqueTexture, scrollTexture, sealTexture, titleTexture } from "./textures";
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
  cue: (event: "land" | "seal") => void;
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
  angle: number;
  rim: THREE.MeshBasicMaterial;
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
    this.points.visible = false;
  }

  burst(x: number, y: number, z: number, n: number, color: THREE.Color, speed = 2.2): void {
    this.points.visible = true;
    this.points.geometry.attributes.aColor.needsUpdate = true;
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
    if (!this.points.visible) return;
    const drag = Math.exp(-1.6 * dt);
    let live = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 5.2 * dt;
      if (this.life[i] > 0) live = true;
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
    this.points.visible = live;
  }
}

/* ---------------- 主体 ---------------- */

export class Divination {
  readonly group = new THREE.Group();
  private readonly tweens = new Tweens();
  private readonly px = { value: 1 };
  private readonly sparks: Sparks;
  private readonly barRoot = new THREE.Group();
  private readonly barPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly barHit = new THREE.Vector3();
  private readonly coins: ReturnType<typeof createCoins>;
  private readonly clock = hourDial();
  private readonly dial = this.clock.mesh;
  private nextClockCheck = 0;
  private blend = 0;
  private idle = true;
  private inFlight = false;
  closeupScale = 1;
  private timeMode = false;
  private selected: GuaKey | null = null;
  private readonly accent = new THREE.PointLight("#ffd692", 0, 5);
  reduced = false;
  light = 0;
  preview(timeMode: boolean) {
    this.timeMode = timeMode;
    this.nextClockCheck = 0;
  }
  select(key: GuaKey | null) {
    this.selected = key;
  }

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

  constructor(
    private readonly fx: Fx,
    private readonly mobile: boolean,
  ) {
    this.coins = createCoins(mobile);
    this.group.add(this.barRoot);
    this.group.add(this.dynamic);

    this.group.add(...this.coins, this.dial, this.accent);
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
      mesh.visible = false;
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
    this.idle = false;
    this.timeMode = reading.meta.method === "time";
    if (this.timeMode) this.clock.pointTo(reading.meta.time);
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
    this.idle = true;
    this.inFlight = false;
    this.light = 0;
    this.selected = null;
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
    for (const r of this.rings) r.mesh.visible = false;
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
        color: moving ? "#ac3825" : "#aa854c",
        roughness: 0.66,
        metalness: 0.2,
        clearcoat: 0.08,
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
      { key: "ben", pos: [-3.38, 6.9, -1.75], rot: 0.19 },
      { key: "hu", pos: [0, 7.1, -2.05], rot: 0 },
      { key: "bian", pos: [3.38, 6.9, -1.75], rot: -0.19 },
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
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 2.825), mat);
      mesh.position.set(item.pos[0], item.pos[1], item.pos[2]);
      mesh.rotation.y = item.rot;
      mesh.visible = false;
      this.dynamic.add(mesh);
      const rim = new THREE.MeshBasicMaterial({ color: "#9a7446" });
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.31, 2.87, 0.115), rim);
      board.position.z = -0.064;
      mesh.add(board);
      this.plaques.push({ angle: item.rot, rim, key: item.key, mesh, mat, baseY: item.pos[1], hover: 0 });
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
    mesh.position.set(0, 4.95, 0.3);
    mesh.visible = false;
    this.dynamic.add(mesh);
    this.title = { mesh, mat, y: 4.95 };
  }

  private buildScroll(reading: Reading): void {
    const W = 1.5;
    const H = 4.4;
    const group = new THREE.Group();
    group.position.set(-3.27, 4.98, -0.32);
    group.rotation.y = 0.24;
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
  async toss(onFaces?: (index: number) => void): Promise<number> {
    const reading = this.reading;
    if (!reading || this.shown >= 6) return -1;
    const i = this.shown;
    if (reading.meta.method === "coin")
      await this.tossCoins(reading.cast.lines[i], i === 5, () => onFaces?.(i));
    else {
      this.pulseRing(0.78, GOLD, 0.64);
      this.fx.ripple(0, 0, 0.34);
      await this.tweens.wait(0.29);
    }
    if (this.reading !== reading) return -1;
    this.inFlight = false;
    this.revealBar(i);
    this.shown++;
    return i;
  }

  private tossCoins(line: number, last: boolean, onFaces: () => void): Promise<void> {
    this.inFlight = true;
    const faces = coinFaces(line, this.coinRng);
    let heard = false;
    this.coins.forEach((coin, i) => {
      const turns = 2 + Math.floor(this.coinRng() * 3);
      let landed = false;
      const animate = (k: number) => {
        const pose = flight(this.reduced ? 1 : k, i, faces[i], turns);
        coin.position.set(pose.x, pose.y, pose.z);
        coin.rotation.set(pose.spin, 0, pose.tilt);
        if (k >= 0.78 && !landed) {
          landed = true;
          if (!heard) {
            heard = true;
            this.fx.cue("land");
            this.fx.shake(0.034);
          }
          this.fx.ripple(pose.x, pose.z, 0.38);
          if (!this.reduced) this.sparks.burst(pose.x, 0.16, pose.z, 8, GOLD, 1.25);
        }
      };
      coin.visible = true;
      coin.scale.setScalar(1);
      animate(0);
      this.tweens.add({
        dur: tossTiming.flight,
        delay: i * tossTiming.stagger,
        ease: (k) => k,
        update: animate,
      });
    });
    const delay = tossTiming.flight + 2 * tossTiming.stagger;
    const dur = last ? tossTiming.finale : tossTiming.show;
    let announced = false;
    this.tweens.add({
      delay,
      dur,
      ease: (k) => k,
      update: (k) => {
        if (!announced) {
          announced = true;
          onFaces();
        }
        this.coins.forEach((coin, i) => {
          const pose = closeup(i, faces[i], this.reduced ? 0.25 : k * dur, dur, this.closeupScale);
          coin.position.set(pose.x, pose.y, pose.z);
          coin.rotation.set(pose.spin, 0, pose.tilt);
          coin.scale.setScalar(pose.scale);
          if (i === 1) this.light = pose.focus * 0.55;
        });
      },
      done: () => {
        this.light = 0;
        for (const coin of this.coins) coin.visible = false;
      },
    });
    return this.tweens.wait(delay + dur);
  }

  private revealBar(i: number): void {
    const bar = this.bars[i];
    if (!bar) return;
    bar.shown = true;
    bar.group.visible = true;
    this.tweens.add({
      dur: 0.54,
      ease: (k) => k,
      update: (k) => {
        bar.meshes.forEach((m, j) => {
          m.scale.x = Math.max(0.001, easeOutExpo(k - j * 0.075));
        });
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
    this.bars.forEach((b, i) => {
      this.tweens.add({
        dur: 0.44,
        delay: 0.055 * i,
        update: (k) => {
          b.mat.emissiveIntensity = b.base + Math.sin(k * Math.PI) * 1.24;
        },
      });
    });
    this.tweens.add({
      dur: 1.65,
      update: (k) => {
        this.light = Math.sin(Math.PI * k);
      },
    });
    await this.tweens.wait(0.41);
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
          p.mesh.rotation.y = p.angle + (this.reduced ? 0 : Math.PI * (1 - easeOutCubic(k)));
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
          this.fx.cue("seal");
          this.fx.shake(0.105);
          this.fx.flash(0.18);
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
    ring.mesh.visible = true;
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
        ring.mesh.visible = false;
      },
    });
  }

  /* ---------------- 交互 ---------------- */

  pick(raycaster: THREE.Raycaster): Pick | null {
    const objs = this.pickables.filter((p) => p.obj.visible).map((p) => p.obj);
    if (!objs.length) return null;
    const hit = raycaster.intersectObjects(objs, true)[0];
    if (!hit) {
      // 空隙也可点选，包括阴爻中央。以每爻的原始中心分界，避免悬停抬升导致跳行。
      const point = raycaster.ray.intersectPlane(this.barPlane, this.barHit);
      if (!point || Math.abs(point.x) > BAR_W / 2 + 0.16) return null;
      const index = Math.round((point.y - BASE_Y) / PITCH);
      return this.bars[index]?.shown ? { kind: "line", index } : null;
    }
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
    this.tweens.update(dt * (this.reduced ? 4 : 1));
    if (this.idle && this.timeMode && t >= this.nextClockCheck) {
      this.clock.pointTo(new Date());
      this.nextClockCheck = t + 1;
    }
    if (this.reduced) t = 0;
    this.blend = damp(this.blend, this.timeMode && this.shown < 6 ? 1 : 0, 8, dt);
    this.dial.visible = this.blend > 0.01;
    this.dial.material.opacity = this.blend * 0.93;
    if (this.timeMode && !this.reduced) this.dial.position.y = 0.084 + 0.025 * Math.sin(t * 1.4);
    if (this.idle || (!this.inFlight && !this.timeMode && this.shown === 0)) {
      this.coins.forEach((coin, i) => {
        coin.visible = this.blend < 0.995;
        // 手机上稍微抬高并放大字面，避免方孔和小字淹没在金色水纹里。
        const near = this.mobile && this.idle;
        coin.scale.setScalar(this.idle ? (near ? 1.17 : 1) * (1 - this.blend) : 0.74);
        coin.position.set(
          (i - 1) * (near ? 2.08 : 1.95),
          (near ? 0.81 : 0.655) +
            0.035 * Math.sin(t * 1.38 + i) +
            this.blend * 0.42 +
            Math.sin(this.blend * Math.PI) * 0.24,
          this.idle ? (i === 1 ? 1.62 : 1) : 3.45,
        );
        coin.rotation.set(
          (near ? 0.87 : 0.71) + (i === 1 ? 0.22 : 0),
          0.19 * (1 - i),
          0.18 * (i - 1) + 0.04 * Math.sin(t * 0.91),
        );
      });
    }
    if (this.inFlight) this.accent.position.set(-0.7, 3.6, 4.4);
    this.accent.intensity = damp(
      this.accent.intensity,
      this.selected ? 6 : this.inFlight ? this.light * 10 : 0,
      10,
      dt,
    );
    this.sparks.update(dt);

    for (let i = 0; i < this.bars.length; i++) {
      const b = this.bars[i];
      if (!b.shown) continue;
      const hovered = this.hover?.kind === "line" && this.hover.index === i;
      b.lift = damp(b.lift, hovered ? 0.16 : 0, 9, dt);
      b.group.position.y = b.y - b.drop + b.lift + Math.sin(t * 0.9 + i * 0.55) * 0.035;
      b.mat.emissiveIntensity = damp(b.mat.emissiveIntensity, b.base, 9, dt);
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
      const active = this.selected === p.key;
      const c = damp(
        p.mat.color.r,
        (this.selected && !active ? 0.44 : active ? 1.38 : 1) + p.hover * 0.24,
        8,
        dt,
      );
      p.mat.color.setRGB(c, c, c);
      p.rim.color.set(active ? 0xffd99a : 0x997246).multiplyScalar(active ? 2 : 1);
      if (active) this.accent.position.copy(p.mesh.position).addScalar(0.37);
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
