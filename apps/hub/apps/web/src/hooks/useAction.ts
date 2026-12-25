import { useCallback, useState } from "react";
import { errorMessage } from "../lib/format";
import { useToast } from "./useToast";

export function useAction() {
  const showToast = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (action: () => Promise<string | void>, failureText: string) => {
      setBusy(true);
      try {
        const successText = await action();
        if (successText) showToast("ok", successText);
      } catch (err) {
        showToast("err", errorMessage(err, failureText));
      } finally {
        setBusy(false);
      }
    },
    [showToast],
  );

  return { busy, run };
}
