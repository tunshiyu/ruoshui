import type { Reading } from "../core/types";
import type { GuaKey } from "./divination";
import type { StageLayout } from "./ritual";
import type { Phase, Stage3D, StageCommand, StageEvents, StageOptions } from "./stage";
import type { Notice, Request } from "./stage.worker";

// DOM、指针捕获、页面可见性和音频留在主线程。只向舞台发送布局变化与用户操作。
export class StageClient {
  currentPhase: Phase = "idle";
  private canvas!: HTMLCanvasElement;
  private worker?: Worker;
  private local?: Stage3D;
  private disposed = false;
  private ready = false;
  private readonly motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly events: StageEvents;
  private readonly controller = new AbortController();
  constructor(
    private readonly host: HTMLElement,
    private readonly layout: StageLayout,
    private readonly quality: StageOptions["quality"],
    events: StageEvents,
  ) {
    const { signal } = this.controller;
    this.events = {
      ...events,
      onReady: () => {
        if (this.disposed) return;
        this.ready = true;
        this.canvas.dataset.renderer = this.worker ? "worker" : "main";
        this.send(["hidden", document.hidden]);
        this.send(["motion", this.motion.matches]);
        events.onReady();
      },
      onPhase: (p) => {
        this.currentPhase = p;
        this.canvas.style.cursor = p === "casting" ? "pointer" : "grab";
        events.onPhase?.(p);
      },
      onHover: (pick) => {
        this.canvas.style.cursor = pick || this.currentPhase === "casting" ? "pointer" : "grab";
        events.onHover?.(pick);
      },
    };
    document.addEventListener("visibilitychange", () => this.send(["hidden", document.hidden]), { signal });
    this.motion.addEventListener("change", () => this.send(["motion", this.motion.matches]), { signal });
    this.mount();
  }
  private options() {
    return {
      layout: this.layout,
      quality: this.quality,
      dpr: window.devicePixelRatio || 1,
      hidden: document.hidden,
      reduced: this.motion.matches,
    };
  }
  private mount() {
    if (
      typeof Worker !== "undefined" &&
      typeof OffscreenCanvas !== "undefined" &&
      typeof HTMLCanvasElement.prototype.transferControlToOffscreen === "function"
    ) {
      try {
        const worker = new Worker(new URL("./stage.worker.ts", import.meta.url), { type: "module" });
        this.worker = worker;
        const fallback = () => {
          if (this.worker !== worker || this.disposed) return;
          worker.terminate();
          this.worker = undefined;
          if (this.ready) this.events.onError();
          else void this.mainThread();
        };
        worker.onerror = (e) => {
          e.preventDefault();
          fallback();
        };
        worker.onmessageerror = fallback;
        worker.onmessage = ({ data }: MessageEvent<Notice>) => {
          if (this.worker !== worker || this.disposed) return;
          const [key, ...args] = data;
          if (key === "onError") return fallback();
          // Notice 从 StageEvents 的参数元组派生，按同一个键转交给界面。
          const handler = this.events[key] as ((...values: typeof args) => void) | undefined;
          handler?.(...args);
        };
        const surface = this.newCanvas().transferControlToOffscreen();
        worker.postMessage(["init", surface, this.options()] satisfies Request, [surface]);
        return;
      } catch {
        this.worker?.terminate();
        this.worker = undefined;
      }
    }
    void this.mainThread();
  }
  private async mainThread() {
    // 已转交的画布不能重新获取上下文，回退时必须新建。
    try {
      const { Stage3D } = await import("./stage");
      if (this.disposed) return;
      const canvas = this.newCanvas();
      canvas.addEventListener("webglcontextlost", this.events.onError, { signal: this.controller.signal });
      this.local = new Stage3D(canvas, { ...this.options(), events: this.events });
    } catch (err) {
      console.error("[stage3d] 初始化失败", err);
      if (!this.disposed) this.events.onError();
    }
  }
  private newCanvas() {
    const c = document.createElement("canvas");
    this.canvas = c;
    c.className = "stage3d-canvas";
    c.setAttribute("aria-label", "月夜水镜，拖动旋转，缩放查看");
    this.host.replaceChildren(c);
    const { signal } = this.controller;
    const pointer = (e: PointerEvent) => {
      if (!this.ready) return;
      const { type, pointerId, pointerType, timeStamp, offsetX, offsetY } = e;
      if (type === "pointerdown") c.setPointerCapture(pointerId);
      if ((type === "pointercancel" || type === "pointerup") && c.hasPointerCapture(pointerId))
        c.releasePointerCapture(pointerId);
      this.send(["pointer", { type, pointerId, pointerType, timeStamp, clientX: offsetX, clientY: offsetY }]);
    };
    for (const name of ["pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave"] as const)
      c.addEventListener(name, pointer, { signal });
    c.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (this.ready) this.send(["wheel", e.deltaY]);
      },
      { signal, passive: false },
    );
    return c;
  }
  private send(command: StageCommand) {
    if (this.disposed) return;
    if (this.worker) this.worker.postMessage(command);
    else this.local?.receive(command);
  }
  resize(layout: StageLayout) {
    this.send(["resize", layout, window.devicePixelRatio || 1]);
  }
  preview(time: boolean, focus: boolean, blocked: boolean) {
    this.send(["preview", time, focus, blocked]);
  }
  setReading(reading: Reading, question: string) {
    if (!this.ready || this.currentPhase === "casting" || this.currentPhase === "revealing") return;
    this.currentPhase = "casting";
    this.send(["reading", reading, question]);
  }
  reset() {
    this.currentPhase = "idle";
    this.send(["reset"]);
  }
  answerRipple() {
    this.send(["ripple"]);
  }
  restore() {
    this.send(["restore"]);
  }
  selectGua(key: GuaKey | null) {
    this.send(["select", key]);
  }
  toss() {
    this.send(["toss"]);
  }
  dispose() {
    if (this.disposed) return;
    this.controller.abort();
    this.disposed = true;
    this.worker?.terminate();
    this.worker = undefined;
    this.local?.dispose();
    this.host.replaceChildren();
  }
}
