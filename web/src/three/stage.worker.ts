/* 只在后台线程内构造场景，纹理绘制、着色器编译和每帧绘制都不占用输入线程。 */
import { Stage3D, type StageCommand, type StageEvents, type StageOptions } from "./stage";

export type Request = ["init", OffscreenCanvas, Omit<StageOptions, "events">] | StageCommand;
export type Notice = {
  [K in keyof StageEvents]-?: [K, ...Parameters<NonNullable<StageEvents[K]>>];
}[keyof StageEvents];
const notify = (...args: Notice) => self.postMessage(args);
const events: StageEvents = {
  onReady: () => notify("onReady"),
  onError: () => notify("onError"),
  onPhase: (p) => notify("onPhase", p),
  onCue: (c) => notify("onCue", c),
  onBusy: (b) => notify("onBusy", b),
  onFaces: (i) => notify("onFaces", i),
  onLine: (i, total) => notify("onLine", i, total),
  onHover: (p) => notify("onHover", p),
  onSelect: (k) => notify("onSelect", k),
};

let stage: Stage3D | undefined;
self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data[0] === "init") {
    const [, canvas, options] = data;
    canvas.addEventListener("webglcontextlost", events.onError);
    stage = new Stage3D(canvas, { ...options, events });
  } else {
    stage?.receive(data);
  }
};
