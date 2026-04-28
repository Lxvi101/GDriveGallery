"use client";

import { useEffect, useRef } from "react";

/**
 * Shared IntersectionObserver.
 *
 * For a 50k-tile gallery, mounting one observer per tile melts the main
 * thread. Instead, every tile registers a callback against a single,
 * lazily-created observer with the same root/threshold combination.
 */

interface PoolEntry {
  observer: IntersectionObserver;
  callbacks: WeakMap<Element, (entry: IntersectionObserverEntry) => void>;
}

const pool = new Map<string, PoolEntry>();

function keyFor(rootMargin: string, threshold: number | number[]): string {
  const t = Array.isArray(threshold) ? threshold.join(",") : String(threshold);
  return `${rootMargin}|${t}`;
}

function getOrCreate(rootMargin: string, threshold: number | number[]): PoolEntry {
  const key = keyFor(rootMargin, threshold);
  const existing = pool.get(key);
  if (existing) return existing;

  const callbacks = new WeakMap<Element, (entry: IntersectionObserverEntry) => void>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const cb = callbacks.get(entry.target);
        if (cb) cb(entry);
      }
    },
    { rootMargin, threshold },
  );
  const entry = { observer, callbacks };
  pool.set(key, entry);
  return entry;
}

export interface SharedObserverOptions {
  rootMargin?: string;
  threshold?: number | number[];
}

export function useSharedObserver(
  callback: (entry: IntersectionObserverEntry) => void,
  options: SharedObserverOptions = {},
): (el: Element | null) => void {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  const targetRef = useRef<Element | null>(null);
  const rootMargin = options.rootMargin ?? "0px";
  const threshold = options.threshold ?? 0;

  useEffect(() => {
    return () => {
      if (targetRef.current) {
        const { observer, callbacks } = getOrCreate(rootMargin, threshold);
        observer.unobserve(targetRef.current);
        callbacks.delete(targetRef.current);
      }
    };
  }, [rootMargin, threshold]);

  return (el: Element | null) => {
    if (el === targetRef.current) return;
    const { observer, callbacks } = getOrCreate(rootMargin, threshold);
    if (targetRef.current) {
      observer.unobserve(targetRef.current);
      callbacks.delete(targetRef.current);
    }
    targetRef.current = el;
    if (el) {
      callbacks.set(el, (entry) => cbRef.current(entry));
      observer.observe(el);
    }
  };
}
