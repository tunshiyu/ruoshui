import { useSyncExternalStore } from "react";
import { sound } from "../lib/audio";

export function SoundToggle({ className = "btn btn-sound" }: { className?: string }) {
  const enabled = useSyncExternalStore(sound.subscribe, sound.getSnapshot, sound.getSnapshot);
  return (
    <button
      className={className}
      type="button"
      aria-pressed={enabled}
      title={enabled ? "音效已开启，点击关闭" : "音效已关闭，点击开启"}
      onClick={() => sound.toggle()}
    >
      {enabled ? "音效 开" : "音效 关"}
    </button>
  );
}
