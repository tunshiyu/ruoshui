/* 舞台：渲染器、相机运镜、鼠标/触控交互、状态机 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Reading } from "../core/types";
import { Divination, type Fx, type GuaKey, type Pick as StagePick } from "./divination";
import { coveredHeight, desktopRatio, FrameBudget, MobileBudget, mobileRatio } from "./mobile";
import { createPost, type Post } from "./postfx";
import { composition, type StageLayout, TossGate } from "./ritual";
import { clamp, damp, disposeTree, rng } from "./util";
import { createWater, type WaterHandle } from "./water";
import { createWorld, type Quality, type World } from "./world";

export type Phase = "idle" | "casting" | "revealing" | "result";

export interface StageEvents {
  onReady: () => void;
  onError: () => void;
  onPhase?: (phase: Phase) => void;
  onCue?: (cue: "coin" | "land" | "seal") => void;
  onBusy?: (busy: boolean) => void;
  onFaces?: (index: number) => void;
  onLine?: (index: number, total: number) => void;
  onHover?: (pick: StagePick | null) => void;
  onSelect?: (key: GuaKey | null) => void;
}

export interface StageOptions {
  dpr: number;
  layout: StageLayout;
  hidden: boolean;
  reduced: boolean;
  quality?: Quality;
  events: StageEvents;
}

export type StagePointer = Pick<
  PointerEvent,
  "type" | "pointerId" | "pointerType" | "clientX" | "clientY" | "timeStamp"
>;
export type StageCommand =
  | ["resize", StageLayout, number]
  | ["motion", boolean]
  | ["hidden", boolean]
  | ["pointer", StagePointer]
  | ["wheel", number]
  | ["restore"]
  | ["ripple"]
  | ["select", GuaKey | null]
  | ["preview", boolean, boolean, boolean]
  | ["reading", Reading, string]
  | ["reset"]
  | ["toss"];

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

const FOG_COLOR = new THREE.Color("#172D35");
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
  private readonly gate = new TossGate();
  private time = 0;
  private last = 0;
  private raf = 0;
  private readonly budget = new FrameBudget();
  private reduced = false;
  private flash = 0;
  private shakeAmt = 0;
  private sunVis = 1;
  private layout: StageLayout = { width: 1, height: 1, panelWidth: 0, panelHeight: 0, stacked: false };
  private view = composition(this.layout, "idle");
  private offset = new THREE.Vector2();
  private mouse = new THREE.Vector2();
  private focus = 0;
  private focused = false;
  private movedView = false;
  private economy = false;
  private slow = 0;
  private ambient = 0;
  private readonly env?: THREE.WebGLRenderTarget;
  private readonly mobile?: MobileBudget;
  private blocked = false;
  private lastViewChange = 0;
  private phaseStart = 0;
  private preparing = false;
  private hidden = false;
  private started = false;
  private nextShadow = 0;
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
    private readonly canvas: HTMLCanvasElement | OffscreenCanvas,
    private readonly opts: StageOptions,
  ) {
    this.quality = opts.quality ?? "high";
    if (this.quality === "low") this.mobile = new MobileBudget();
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
    renderer.shadowMap.autoUpdate = false;
    this.renderer = renderer;

    this.scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
    this.scene.background = FOG_COLOR;

    // 桌面烘焙环境反射，手机由现场光源和材料本身表现铜色，避免首帧预滤波和额外采样。
    if (!this.mobile) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      this.env = pmrem.fromScene(room, 0.04);
      this.scene.environment = this.env.texture;
      room.dispose();
      this.scene.environmentIntensity = 0.43;
      pmrem.dispose();
    }

    this.world = createWorld(this.quality, FOG_COLOR, FOG_DENSITY);
    this.scene.add(this.world.group);

    this.water = createWater({
      radius: 5.2,
      size: this.mobile?.reflectionSize ?? 1024,
      mobile: !!this.mobile,
      multisample: 0,
      fogColor: FOG_COLOR,
      fogDensity: FOG_DENSITY,
    });
    this.water.setMoon(this.world.moonDir, this.world.moonColor);
    this.scene.add(this.water.mesh);

    const fx: Fx = {
      cue: (event) => this.opts.events.onCue?.(event),
      ripple: (x, z, strength) => {
        if (!this.reduced) this.water.addRipple(x, z, strength, this.time);
      },
      shake: (amount) => {
        this.shakeAmt = Math.max(this.shakeAmt, amount);
      },
      flash: (amount) => {
        this.flash = Math.max(this.flash, amount);
      },
    };
    this.divination = new Divination(fx, !!this.mobile);
    this.scene.add(this.divination.group);

    this.post = createPost(renderer, this.scene, this.camera, this.quality);

    this.rig = {
      az: -0.052,
      pol: 1.38,
      rad: 19.6,
      azT: 0,
      polT: 1.36,
      radT: 15.8,
      target: new THREE.Vector3(0, 3, 0),
      targetT: new THREE.Vector3(0, 3, 0),
    };

    this.reduced = this.divination.reduced = opts.reduced;
    this.resize(opts.layout, opts.dpr);
    this.preparing =
      typeof document !== "undefined" && renderer.extensions.has("KHR_parallel_shader_compile");
    this.visibility(opts.hidden);
    if (this.preparing) {
      void this.post.prepare().then(
        () => {
          this.preparing = false;
          this.visibility(this.hidden);
        },
        () => {
          if (!this.disposed) opts.events.onError();
        },
      );
    }
  }

  // 主线程兼容模式和后台渲染共用同一套消息、手势与起卦状态机。
  receive(cmd: StageCommand) {
    switch (cmd[0]) {
      case "resize":
        return this.resize(cmd[1], cmd[2]);
      case "motion":
        this.reduced = this.divination.reduced = cmd[1];
        return;
      case "hidden":
        return this.visibility(cmd[1]);
      case "pointer":
        return this.pointerEvent(cmd[1]);
      case "wheel":
        return this.wheel(cmd[1]);
      case "restore":
        return this.restore();
      case "ripple":
        return this.answerRipple();
      case "select":
        return this.selectGua(cmd[1]);
      case "preview":
        return this.preview(cmd[1], cmd[2], cmd[3]);
      case "reading":
        return this.setReading(cmd[1], cmd[2]);
      case "reset":
        return this.reset();
      case "toss":
        void this.toss().catch(this.opts.events.onError);
        return;
    }
  }

  /* ---------------- 对外接口 ---------------- */

  setReading(reading: Reading, question: string): void {
    this.method = reading.meta.method;
    this.divination.setReading(reading, question);
    this.setPhase("casting");
  }

  /** 掷下一爻；六爻成后自动进入揭示与落印 */
  async toss(): Promise<void> {
    if (this.phase !== "casting" || this.disposed) return;
    await this.gate.run(async () => {
      this.opts.events.onBusy?.(true);
      if (this.method === "coin") this.opts.events.onCue?.("coin");
      try {
        const index = await this.divination.toss(this.opts.events.onFaces);
        if (this.disposed) return;
        if (index >= 0) this.opts.events.onLine?.(index, 6);
        if (this.divination.linesShown >= 6) {
          this.setPhase("revealing");
          await this.divination.reveal();
          if (!this.disposed) this.setPhase("result");
        }
      } finally {
        if (!this.disposed) this.opts.events.onBusy?.(false);
      }
    });
  }

  reset(): void {
    this.divination.clear();
    this.setPhase("idle");
  }

  answerRipple() {
    if (!this.reduced && this.phase === "idle") this.water.addRipple(0, 1, 0.16, this.time);
  }

  preview(time: boolean, focus: boolean, blocked: boolean) {
    if (blocked !== this.blocked || this.focused !== focus) this.mobile?.resetWindow();
    this.blocked = blocked;
    this.focused = focus;
    if (this.phase === "idle") this.divination.preview(time);
  }
  restore() {
    this.mouse.set(0, 0);
    this.setHover(null);
    this.selectGua(null);
  }
  selectGua(key: GuaKey | null) {
    this.lastViewChange = this.time;
    this.selected = key;
    this.movedView = false;
    this.divination.select(key);
    this.opts.events.onSelect?.(key);
    const side = key === "ben" ? -1 : key === "bian" ? 1 : 0;
    this.rig.azT = -side * 0.16;
    this.rig.polT = key ? 1.48 : this.view.polar;
    this.rig.radT = key ? 8 : this.view.radius;
    this.rig.targetT.set(side * 3.38, key ? 6.64 : this.view.aim, key ? -1.85 : 0);
  }
  resize(layout: StageLayout, dpr: number) {
    const { width, height } = layout;
    if (width <= 0 || height <= 0) return;
    const first = this.layout.width === 1;
    const changed =
      first || dpr !== this.opts.dpr || width !== this.layout.width || height !== this.layout.height;
    if (changed || layout.panelHeight !== this.layout.panelHeight) this.lastViewChange = this.time;
    this.opts.dpr = dpr;
    this.layout = layout;
    this.view = composition(layout, this.phase);
    this.divination.closeupScale = this.view.closeupScale;
    if (first || this.time === 0) {
      this.offset.set(this.view.x, this.view.y);
      this.camera.fov = this.view.fov;
    }
    if (changed) this.resolution();
    if (!this.movedView && !this.selected) {
      this.rig.polT = this.view.polar;
      this.rig.radT = this.view.radius;
      this.rig.targetT.y = this.view.aim;
    }
  }
  private resolution() {
    const { width, height } = this.layout;
    const dpr = this.opts.dpr;
    const pr = this.mobile
      ? mobileRatio(this.mobile.level, width, height, dpr)
      : desktopRatio(width, height, dpr, this.economy);
    if (
      this.canvas.width !== Math.floor(width * pr) ||
      this.canvas.height !== Math.floor(height * pr) ||
      pr !== this.renderer.getPixelRatio()
    ) {
      this.renderer.setDrawingBufferSize(width, height, pr);
    }
    this.post.setSize(width, height, pr);
    this.post.economy(this.economy);
    const size = this.mobile?.reflectionSize ?? (this.economy ? 320 : 1024);
    this.water.mesh.getRenderTarget().setSize(size, size);
    this.water.invalidate();
    this.world.setPixelRatio(pr);
    this.divination.setPixelRatio(pr);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.env?.dispose();
    disposeTree(this.world.group);
    this.world.keyLight.shadow.dispose();
    this.divination.dispose();
    this.water.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }

  /* ---------------- 状态 ---------------- */

  private setPhase(phase: Phase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    this.lastViewChange = this.time;
    this.phaseStart = this.time;
    this.water.invalidate();
    this.view = composition(this.layout, phase);
    this.divination.closeupScale = this.view.closeupScale;
    this.restore();

    this.opts.events.onPhase?.(phase);
  }

  /* ---------------- 交互 ---------------- */

  private pointerEvent(e: StagePointer) {
    switch (e.type) {
      case "pointerdown":
        return this.onPointerDown(e);
      case "pointermove":
        return this.onPointerMove(e);
      case "pointerleave":
        if (e.pointerType === "mouse") {
          this.mouse.set(0, 0);
          this.setHover(null);
        }
        return;
      default:
        return this.onPointerUp(e);
    }
  }

  private readonly onPointerDown = (e: StagePointer): void => {
    this.lastViewChange = this.time;

    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.dragging = true;
      this.downAt = e.timeStamp;
      this.moved = 0;
    } else if (this.pointers.size === 2) {
      this.moved = Infinity;
      this.pinchDist = this.pinch();
    }
  };

  private readonly onPointerMove = (e: StagePointer): void => {
    const rec = this.pointers.get(e.pointerId);
    if (rec) {
      this.lastViewChange = this.time;
      const dx = e.clientX - rec.x;
      const dy = e.clientY - rec.y;
      rec.x = e.clientX;
      rec.y = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.pointers.size === 2) {
        const d = this.pinch();
        if (this.pinchDist > 0 && d > 0) {
          this.movedView = true;
          this.rig.radT = clamp((this.rig.radT * this.pinchDist) / d, 7, 26);
        }
        this.pinchDist = d;
        return;
      }
      if (this.dragging && this.moved > 6) {
        this.movedView = true;
        this.rig.azT -= dx * 0.0052;
        this.rig.polT = clamp(this.rig.polT - dy * 0.004, 0.5, 1.45);
        return;
      }
    }
    if (e.pointerType !== "mouse") return;
    if (this.pointers.size) return;
    this.hoverAt(e.clientX, e.clientY);
    this.mouse.copy(this.pointer);
    this.rippleAt(e.clientX, e.clientY, 0.14);
  };

  private readonly onPointerUp = (e: StagePointer): void => {
    this.pointers.delete(e.pointerId);

    const wasClick =
      this.pointers.size === 0 && this.moved <= 6 && e.timeStamp - this.downAt < 500 && this.dragging;
    this.dragging = this.pointers.size > 0;
    if (wasClick && e.type !== "pointercancel") this.click(e.clientX, e.clientY);
  };

  private wheel(deltaY: number) {
    this.lastViewChange = this.time;
    this.movedView = true;
    this.rig.radT = clamp(this.rig.radT * Math.exp(deltaY * 0.0011), 7, 26);
  }

  private pinch(): number {
    const p = [...this.pointers.values()];
    if (p.length < 2) return 0;
    return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }

  private setPointer(clientX: number, clientY: number): void {
    const rect = this.layout;
    this.pointer.set((clientX / rect.width) * 2 - 1, -(clientY / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private hoverAt(clientX: number, clientY: number): void {
    this.setPointer(clientX, clientY);
    const pick = this.phase === "result" ? this.divination.pick(this.raycaster) : null;
    if (this.phase === "result") this.setHover(pick);
  }
  private setHover(pick: StagePick | null) {
    this.divination.setHover(pick);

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
    if (!this.reduced) this.water.addRipple(hit.x, hit.z, strength, this.time);
  }

  private click(clientX: number, clientY: number): void {
    this.setPointer(clientX, clientY);
    const pick = this.divination.pick(this.raycaster);
    if (this.phase === "revealing") return;
    if (pick?.kind === "line" && this.phase === "result") {
      this.setHover(pick);
      return;
    }
    if (pick?.kind === "gua" && this.phase === "result") {
      this.selectGua(this.selected === pick.key ? null : pick.key);
      return;
    }
    /* 梅花时间卦由时间成卦，不接受点击掷钱 */
    if (this.phase === "casting" && this.method === "coin") {
      void this.toss();
      return;
    }
    this.setHover(null);
    if (this.selected) this.selectGua(null);
    this.rippleAt(clientX, clientY, 0.45);
  }

  private visibility(hidden: boolean) {
    this.hidden = hidden;
    if (this.disposed) return;
    if (this.hidden) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      return;
    }
    if (!this.raf && !this.preparing) {
      this.mobile?.resetWindow();
      this.last = performance.now();
      this.budget.reset();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  /* ---------------- 主循环 ---------------- */

  private readonly frame = (now: number): void => {
    if (this.disposed || this.hidden) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    // 静态面板背后放慢环境动画，手势、运镜和掷钱时优先响应。
    const quiet = !this.gate.busy && !this.dragging && (this.blocked || this.focused);
    const rate = quiet && this.blocked ? 10 : this.reduced && !this.gate.busy ? 16 : quiet ? 30 : 60;
    if (!this.budget.due(now, rate)) return;
    const dt = Math.min(0.2, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    const t = this.time;
    if (this.mobile) {
      if (!quiet && !this.reduced && t > 1 && this.mobile.sample(dt)) {
        this.economy = this.mobile.level > 0;
        this.resolution();
      }
    } else if (!quiet && !this.economy && !this.reduced && t > 2.5) {
      // 90Hz 屏幕会交替出现 11ms 和 22ms 的绘制间隔，按累计时间判断负载。
      this.slow = Math.max(0, this.slow + Math.min(dt, 0.1) - 1 / 45);
      if (this.slow > 0.55) {
        this.economy = true;
        this.resolution();
      }
    }
    this.focus = damp(this.focus, this.focused ? 1 : 0, 6, dt);
    const speed = this.reduced ? 1000 : 5.6;
    this.offset.x = damp(this.offset.x, this.view.x, speed, dt);
    this.offset.y = damp(this.offset.y, this.view.y, speed, dt);
    this.camera.fov = damp(this.camera.fov, this.view.fov, speed, dt);
    const { width, height } = this.layout;
    this.camera.setViewOffset(width, height, -this.offset.x, -this.offset.y, width, height);

    /* 空闲时水面自己呼吸 */
    if (!this.reduced && !this.focused) this.idleRipple -= dt;
    if (!this.reduced && this.idleRipple <= 0) {
      this.idleRipple = 3.0 + this.rand() * 3.2;
      const a = this.rand() * Math.PI * 2;
      const r = this.rand() * 4.2;
      this.water.addRipple(Math.cos(a) * r, Math.sin(a) * r, 0.08, t);
    }

    /* 相机 */
    const rig = this.rig;
    const sway =
      !this.reduced && !this.movedView && this.phase === "idle" && !this.dragging ? 1 - this.focus : 0;
    rig.az = damp(
      rig.az,
      rig.azT + sway * (Math.sin(t * 0.27) * 0.015 + this.mouse.x * 0.028),
      this.reduced ? 1000 : 3.6,
      dt,
    );
    rig.pol = damp(rig.pol, rig.polT - sway * this.mouse.y * 0.009, speed, dt);
    rig.rad = damp(rig.rad, rig.radT, this.reduced ? 1000 : this.phase === "idle" ? 2.1 : 4.2, dt);
    rig.target.x = damp(rig.target.x, rig.targetT.x, speed, dt);
    rig.target.y = damp(rig.target.y, rig.targetT.y, speed, dt);
    rig.target.z = damp(rig.target.z, rig.targetT.z, speed, dt);

    const sp = Math.sin(rig.pol);
    this.camera.position.set(
      rig.target.x + rig.rad * sp * Math.sin(rig.az),
      rig.target.y + rig.rad * Math.cos(rig.pol),
      rig.target.z + rig.rad * sp * Math.cos(rig.az),
    );
    if (!this.reduced && this.shakeAmt > 0.001) {
      const s = this.shakeAmt * 0.5;
      this.camera.position.x += (this.rand() - 0.5) * s;
      this.camera.position.y += (this.rand() - 0.5) * s;
      this.camera.position.z += (this.rand() - 0.5) * s;
      this.shakeAmt = damp(this.shakeAmt, 0, 6, dt);
    }
    this.camera.lookAt(rig.target);

    /* 世界与占卜 */
    const ambientStep = this.reduced ? 0 : dt * (1 - this.focus * 0.68);
    this.ambient += ambientStep;
    this.world.update(this.ambient, ambientStep, this.focus, this.divination.light, this.economy);
    const moving = this.gate.busy || this.dragging || t - this.lastViewChange < 1.4;
    const reflectionInterval =
      this.mobile?.reflectionInterval(moving) ?? (moving ? 1 / 30 : this.economy ? 1 / 8 : 1 / 15);
    this.water.update(this.reduced ? 0 : t, this.focus, t, reflectionInterval);
    if (!this.mobile && (this.gate.busy || t >= this.nextShadow)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.nextShadow = t + 1 / 12;
    }
    this.divination.update(t, dt);

    /* 月轮屏幕坐标 → 散射 */
    this.tmp.copy(this.world.moonPos).project(this.camera);
    this.sun.set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
    const vis = this.tmp.z < 1 && Math.abs(this.tmp.x) < 1.5 && Math.abs(this.tmp.y) < 1.5 ? 1 : 0;
    this.sunVis = damp(this.sunVis, vis, 4, dt);
    this.flash = damp(this.flash, 0, speed, dt);
    this.post.setFlash(this.reduced ? 0 : this.flash * 0.3);
    this.water.setGlow(this.reduced ? 0 : this.flash * 0.44 + this.divination.light * 0.48);
    this.post.update(this.ambient, this.sun, this.sunVis);

    // 面板淡入期间保留背后的完整画面，避免过渡时露出裁剪边界。
    const covered = this.mobile && t - this.phaseStart > 0.6 ? coveredHeight(this.layout, this.phase) : 0;
    this.post.render(dt, covered);
    if (!this.started) {
      this.started = true;
      this.opts.events.onReady();
    }
  };
}
