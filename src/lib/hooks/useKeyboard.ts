"use client";

import { useEffect, useRef } from "react";

export type KeyHandlerMap = Record<string, (e: KeyboardEvent) => void>;

/**
 * Bind global keyboard shortcuts. Keys are matched against `e.key`.
 * Skips events whose target is a form input so users can type normally.
 */
export function useKeyboard(handlers: KeyHandlerMap, enabled: boolean = true): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      const handler = ref.current[e.key];
      if (handler) handler(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
