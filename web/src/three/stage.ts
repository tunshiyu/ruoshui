/* 舞台：渲染器、相机运镜、鼠标/触控交互、状态机 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Reading } from "../core/types";
import { Divination, type Fx, type GuaKey, type Pick } from "./divination";
import { createPost, type Post } from "./postfx";
import { clamp, damp, rng } from "./util";
import { createWater, type WaterHandle } from "./water";
import { createWorld, type Quality, type World } from "./world";

export type Phase = "idle" | "casting" | "revealing" | "result";

export interface StageEvents {
  onPhase?: (phase: Phase) => void;
  onLine?: (index: number, total: number) => void;
  onHover?: (pick: Pick | null) => void;
  onSelect?: (key: GuaKey | null) => void;
}

export interface StageOptions {
  quality?: Quality;
  events: StageEvents;
}

interface Rig {
  az: number;
  pol: number;
  rad: number;
  azT: number;
  polT: number;
  radT: number;
  target: THREE.Vector3;
  targetT: THREE.Vector3;
}

const FOG_COLOR = new THREE.Color("#161a20");
const FOG_DENSITY = 0.0058;

export class Stage3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 900);
  private readonly world: World;
  private readonly water: WaterHandle;
  private readonly divination: Divination;
  private readonly post: Post;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
  private readonly tmp = new THREE.Vector3();
  private readonly sun = new THREE.Vector2(0.5, 0.5);
  private readonly rig: Rig;
  private readonly rand = rng(2026);
  private readonly quality: Quality;

  private phase: Phase = "idle";
  private method: "coin" | "time" = "coin";
  private busy = false;
  private time = 0;
  private last = 0;
  private raf = 0;
  private lastFrame = 0;
  private reduced = false;
  private flash = 0;
  private shakeAmt = 0;
  private sunVis = 1;
  private baseRad = 14.5;
  private disposed = false;
  private selected: GuaKey | null = null;
  private lastRipple = 0;
  private idleRipple = 0;
  private dragging = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private downAt = 0;
  private moved = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly opts: StageOptions,
  ) {
    this.quality = opts.quality ?? "high";
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = this.quality === "high";
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;

    this.scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
    this.scene.background = FOG_COLOR;

    /* 金属需要环境反射：用一个中性的程序化环境贴图 */
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    pmrem.dispose();

    this.world = createWorld(this.quality, FOG_COLOR, FOG_DENSITY);
    this.scene.add(this.world.group);

    this.water = createWater({
      radius: 5.2,
      size: this.quality === "high" ? 1024 : 512,
      multisample: this.quality === "high" ? 4 : 0,
      fogColor: FOG_COLOR,
      fogDensity: FOG_DENSITY,
    });
    this.water.setMoon(this.world.moonDir, this.world.moonColor);
    this.scene.add(this.water.mesh);

    const fx: Fx = {
      ripple: (x, z, strength) => this.water.addRipple(x, z, strength, this.time),
      shake: (amount) => {
        this.shakeAmt = Math.max(this.shakeAmt, amount);
      },
      flash: (amount) => {
        this.flash = Math.max(this.flash, amount);
      },
    };
    this.divination = new Divination(fx);
    this.scene.add(this.divination.group);

    this.post = createPost(renderer, this.scene, this.camera, this.quality);

    this.rig = {
      az: -0.9,
      pol: 0.62,
      rad: 30,
      azT: 0,
      polT: 1.36,
      radT: this.baseRad,
      target: new THREE.Vector3(0, 3, 0),
      targetT: new THREE.Vector3(0, 3, 0),
    };

    this.bind();
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    this.reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    document.addEventListener("visibilitychange", this.onVisibility);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  /* ---------------- 对外接口 ---------------- */

  setReading(reading: Reading, question: string): void {
    this.method = reading.meta.method;
    this.divination.setReading(reading, question);
    this.selected = null;
    this.opts.events.onSelect?.(null);
    this.rig.azT = 0;
    this.rig.polT = 1.36;
    this.rig.radT = this.baseRad;
    this.rig.targetT.set(0, 3, 0);
    this.setPhase("casting");
  }

  /** 掷下一爻；六爻成后自动进入揭示与落印 */
  async toss(): Promise<void> {
    if (this.phase !== "casting" || this.busy) return;
    this.busy = true;
    try {
      const index = await this.divination.toss();
      if (index >= 0) this.opts.events.onLine?.(index, 6);
      if (this.divination.linesShown >= 6) {
        this.setPhase("revealing");
        await this.divination.reveal();
        if (!this.disposed) this.setPhase("result");
      }
    } finally {
      this.busy = false;
    }
  }

  reset(): void {
    this.divination.clear();
    this.selected = null;
    this.opts.events.onSelect?.(null);
    this.rig.azT = 0;
    this.rig.polT = 1.36;
    this.rig.radT = this.baseRad;
    this.rig.targetT.set(0, 3, 0);
    this.setPhase("idle");
  }

  selectGua(key: GuaKey | null): void {
    this.selected = key;
    if (!key) {
      this.rig.azT = 0;
      this.rig.radT = this.baseRad;
      this.rig.targetT.set(0, 2.3, 0);
      this.opts.events.onSelect?.(null);
      return;
    }
    const side = key === "ben" ? -1 : key === "bian" ? 1 : 0;
    this.rig.azT = side * 0.42;
    this.rig.polT = 1.3;
    this.rig.radT = 10.5;
    this.rig.targetT.set(side * 3.2, key === "hu" ? 5.6 : 3.4, -1);
    this.opts.events.onSelect?.(key);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const pr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : this.quality === "high" ? 2 : 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height, pr);
    this.world.setPixelRatio(pr);
    this.divination.setPixelRatio(pr);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const aspect = width / height;
    this.baseRad = aspect < 0.75 ? 21 : aspect < 1.15 ? 17 : 14.5;
    if (this.phase === "idle" || this.phase === "casting") this.rig.radT = this.baseRad;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.unbind();
    this.divination.dispose();
    this.water.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }

  /* ---------------- 状态 ---------------- */

  private setPhase(phase: Phase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    this.canvas.style.cursor = phase === "casting" ? "pointer" : "grab";
    this.opts.events.onPhase?.(phase);
  }

  /* ---------------- 交互 ---------------- */

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.dragging = true;
      this.downAt = performance.now();
      this.moved = 0;
    } else if (this.pointers.size === 2) {
      this.pinchDist = this.pinch();
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const rec = this.pointers.get(e.pointerId);
    if (rec) {
      const dx = e.clientX - rec.x;
      const dy = e.clientY - rec.y;
      rec.x = e.clientX;
      rec.y = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.pointers.size === 2) {
        const d = this.pinch();
        if (this.pinchDist > 0 && d > 0) {
          this.rig.radT = clamp((this.rig.radT * this.pinchDist) / d, 7, 26);
        }
        this.pinchDist = d;
        return;
      }
      if (this.dragging && this.moved > 6) {
        this.rig.azT -= dx * 0.0052;
        this.rig.polT = clamp(this.rig.polT - dy * 0.004, 0.5, 1.45);
        return;
      }
    }
    this.hoverAt(e.clientX, e.clientY);
    this.rippleAt(e.clientX, e.clientY, 0.14);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    const wasClick =
      this.pointers.size === 0 && this.moved <= 6 && performance.now() - this.downAt < 500 && this.dragging;
    this.dragging = this.pointers.size > 0;
    if (wasClick) this.click(e.clientX, e.clientY);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.rig.radT = clamp(this.rig.radT * Math.exp(e.deltaY * 0.0011), 7, 26);
  };

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private bind(): void {
    const c = this.canvas;
    c.addEventListener("pointerdown", this.onPointerDown);
    c.addEventListener("pointermove", this.onPointerMove);
    c.addEventListener("pointerup", this.onPointerUp);
    c.addEventListener("pointercancel", this.onPointerUp);
    c.addEventListener("wheel", this.onWheel, { passive: false });
    c.addEventListener("contextmenu", this.onContextMenu);
  }

  private unbind(): void {
    const c = this.canvas;
    c.removeEventListener("pointerdown", this.onPointerDown);
    c.removeEventListener("pointermove", this.onPointerMove);
    c.removeEventListener("pointerup", this.onPointerUp);
    c.removeEventListener("pointercancel", this.onPointerUp);
    c.removeEventListener("wheel", this.onWheel);
    c.removeEventListener("contextmenu", this.onContextMenu);
  }

  private pinch(): number {
    const p = [...this.pointers.values()];
    if (p.length < 2) return 0;
    return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }

  private setPointer(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private hoverAt(clientX: number, clientY: number): void {
    this.setPointer(clientX, clientY);
    const pick = this.divination.pick(this.raycaster);
    this.divination.setHover(pick);
    this.canvas.style.cursor = pick ? "pointer" : this.phase === "casting" ? "pointer" : "grab";
    this.opts.events.onHover?.(pick);
  }

  private rippleAt(clientX: number, clientY: number, strength: number): void {
    const now = performance.now();
    if (now - this.lastRipple < 120) return;
    this.setPointer(clientX, clientY);
    const hit = this.raycaster.ray.intersectPlane(this.waterPlane, this.tmp);
    if (!hit) return;
    if (Math.hypot(hit.x, hit.z) > 5.15) return;
    this.lastRipple = now;
    this.water.addRipple(hit.x, hit.z, strength, this.time);
  }

  private click(clientX: number, clientY: number): void {
    this.setPointer(clientX, clientY);
    const pick = this.divination.pick(this.raycaster);
    if (pick?.kind === "gua") {
      this.selectGua(this.selected === pick.key ? null : pick.key);
      return;
    }
    /* 梅花时间卦由时间成卦，不接受点击掷钱 */
    if (this.phase === "casting" && this.method === "coin") {
      void this.toss();
      return;
    }
    this.rippleAt(clientX, clientY, 0.45);
  }

  private readonly onVisibility = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      return;
    }
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  /* ---------------- 主循环 ---------------- */

  private readonly frame = (now: number): void => {
    if (this.disposed || document.hidden) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    /* 降低动态偏好：约 5fps，且停掉空闲漂移与自发涟漪 */
    if (this.reduced && now - this.lastFrame < 190) return;
    this.lastFrame = now;
    const dt = Math.min(0.2, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    const t = this.time;

    /* 空闲时水面自己呼吸 */
    if (!this.reduced) this.idleRipple -= dt;
    if (!this.reduced && this.idleRipple <= 0) {
      this.idleRipple = 3.0 + this.rand() * 3.2;
      const a = this.rand() * Math.PI * 2;
      const r = this.rand() * 4.2;
      this.water.addRipple(Math.cos(a) * r, Math.sin(a) * r, 0.08, t);
    }

    /* 相机 */
    const rig = this.rig;
    if (!this.dragging && !this.reduced && this.phase !== "casting") rig.azT += dt * 0.035;
    rig.az = damp(rig.az, rig.azT, 3.2, dt);
    rig.pol = damp(rig.pol, rig.polT, 3.2, dt);
    rig.rad = damp(rig.rad, rig.radT, 2.4, dt);
    rig.target.x = damp(rig.target.x, rig.targetT.x, 2.6, dt);
    rig.target.y = damp(rig.target.y, rig.targetT.y, 2.6, dt);
    rig.target.z = damp(rig.target.z, rig.targetT.z, 2.6, dt);

    const sp = Math.sin(rig.pol);
    this.camera.position.set(
      rig.target.x + rig.rad * sp * Math.sin(rig.az),
      rig.target.y + rig.rad * Math.cos(rig.pol),
      rig.target.z + rig.rad * sp * Math.cos(rig.az),
    );
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * 0.5;
      this.camera.position.x += (this.rand() - 0.5) * s;
      this.camera.position.y += (this.rand() - 0.5) * s;
      this.camera.position.z += (this.rand() - 0.5) * s;
      this.shakeAmt = damp(this.shakeAmt, 0, 6, dt);
    }
    this.camera.lookAt(rig.target);

    /* 世界与占卜 */
    this.world.update(t, dt);
    this.water.update(t);
    this.divination.update(t, dt);

    /* 月轮屏幕坐标 → 散射 */
    this.tmp.copy(this.world.moonPos).project(this.camera);
    this.sun.set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
    const vis = this.tmp.z < 1 && Math.abs(this.tmp.x) < 1.5 && Math.abs(this.tmp.y) < 1.5 ? 1 : 0;
    this.sunVis = damp(this.sunVis, vis, 4, dt);
    this.flash = damp(this.flash, 0, 2.6, dt);
    this.post.setFlash(this.flash * 0.55);
    this.water.setGlow(this.flash * 0.6);
    this.post.update(t, this.sun, this.sunVis);

    this.post.composer.render(dt);
  };
}
