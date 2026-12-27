"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { toastManager } from "@/components/ui/toast";
import type { Result } from "@/server/actions";

export function fail(error: string) {
  toastManager.add({ title: error, type: "error" });
}

/** Runs a server action, shows a spinner while it runs, and reports a failure as a toast with its real message. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <T,>(action: () => Promise<Result<T>>, then?: (value: T) => void) =>
    start(async () => {
      const result = await action();
      if (!result.ok) return fail(result.error);
      then?.(result.value);
      router.refresh();
    });
  return { pending, run };
}

type Props<T> = Omit<ButtonProps, "onClick"> & { action: () => Promise<Result<T>>; done?: string; goTo?: string; confirm?: string; children: ReactNode };

export function ActionButton<T>({ action, done, goTo, confirm, children, ...button }: Props<T>) {
  const router = useRouter();
  const { pending, run } = useAction();
  return (
    <Button
      {...button}
      loading={pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        run(action, () => {
          if (done) toastManager.add({ title: done, type: "success" });
          if (goTo) router.push(goTo);
        });
      }}
    >
      {children}
    </Button>
  );
}
