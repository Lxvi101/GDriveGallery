import { nanoid } from "nanoid";

import type { DriveEvent } from "@/lib/api/types";
import { logger } from "@/lib/log/logger";

/**
 * In-process pub/sub for SSE fan-out.
 *
 * - Subscribers (one per open SSE connection) get every event after the
 *   moment they subscribe.
 * - We also keep a small ring buffer of the last N events so a reconnecting
 *   client with `Last-Event-ID` can replay anything it missed.
 */

export interface BufferedEvent {
  id: string;
  ts: number;
  event: DriveEvent;
}

type Listener = (e: BufferedEvent) => void;

const RING_SIZE = 200;

class EventBus {
  private listeners = new Set<Listener>();
  private ring: BufferedEvent[] = [];

  emit(event: DriveEvent): void {
    const buffered: BufferedEvent = { id: nanoid(12), ts: Date.now(), event };
    this.ring.push(buffered);
    if (this.ring.length > RING_SIZE) this.ring.shift();
    for (const l of this.listeners) {
      try {
        l(buffered);
      } catch (err) {
        logger().child({ component: "event-bus" }).warn({ err }, "listener threw");
      }
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Replay events newer than `lastEventId`. Returns [] if id unknown. */
  replaySince(lastEventId: string | null): BufferedEvent[] {
    if (!lastEventId) return [];
    const idx = this.ring.findIndex((e) => e.id === lastEventId);
    if (idx < 0) return [];
    return this.ring.slice(idx + 1);
  }

  size(): number {
    return this.listeners.size;
  }
}

export const eventBus = new EventBus();
