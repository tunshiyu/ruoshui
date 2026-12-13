/* 三维台里的立命盘弹层：复用档案表单，确认后回到三维台 */
import { loadStoredProfile } from "../lib/storage";
import { useEscape } from "../lib/useEscape";
import { ProfileScreen, type UiProfile } from "./screens/ProfileScreen";

interface Props {
  open: boolean;
  brief: string;
  onClose: () => void;
  onConfirm: (p: UiProfile) => void;
  toast: (msg: string) => void;
}

export function ProfileModal({ open, brief, onClose, onConfirm, toast }: Props) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: 键盘出口是 Esc 与关闭按钮
    <div
      id="profile-modal"
      role="dialog"
      aria-modal="true"
      aria-label="立命盘"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel profile-panel">
        <button className="modal-close" type="button" aria-label="关闭" onClick={onClose}>
          ✕
        </button>
        <ProfileScreen
          active
          initial={loadStoredProfile()}
          brief={brief}
          confirmLabel="确认命盘"
          onConfirm={onConfirm}
          toast={toast}
        />
      </div>
    </div>
  );
}
