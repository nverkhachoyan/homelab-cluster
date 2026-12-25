import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type ToastKind = "ok" | "err";
type ShowToast = (kind: ToastKind, text: string) => void;

const TOAST_DURATION_MS = 4000;
const ToastContext = createContext<ShowToast>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ kind: ToastKind; text: string } | null>(null);
  const timer = useRef<number>(undefined);

  const showToast = useCallback<ShowToast>((kind, text) => {
    window.clearTimeout(timer.current);
    setToast({ kind, text });
    timer.current = window.setTimeout(() => setToast(null), TOAST_DURATION_MS);
  }, []);

  return (
    <ToastContext value={showToast}>
      {children}
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </ToastContext>
  );
}

export function useToast(): ShowToast {
  return useContext(ToastContext);
}
