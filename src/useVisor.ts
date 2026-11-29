import { useEffect, useState } from 'react';
import type { Hello, Snapshot } from '../shared/types.ts';

export type ServerLink = 'connecting' | 'open' | 'lost';

// The server sends a snapshot every second. A stream can die without an error,
// as when the server's machine reboots and never closes it, and EventSource
// then waits forever, so the page starts over after this long without one.
const SILENT_MS = 5000;

/**
 * The server's once-a-second snapshot. When the server comes back with a new
 * build, the page reloads to pick it up.
 */
export function useVisor(): { snapshot: Snapshot | null; server: ServerLink; hello: Hello | null } {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [hello, setHello] = useState<Hello | null>(null);
  const [server, setServer] = useState<ServerLink>('connecting');

  useEffect(() => {
    let build: string | null = null;
    let source: EventSource | null = null;
    let retry = 0;
    let heardAt = 0;
    const open = () => {
      source?.close();
      heardAt = performance.now();
      source = new EventSource('/api/state');
      source.addEventListener('hello', (e) => {
        heardAt = performance.now();
        const hello: Hello = JSON.parse(e.data);
        if (build !== null && hello.build !== build) location.reload();
        build = hello.build;
        setHello(hello);
        setServer('open');
      });
      source.addEventListener('state', (e) => {
        heardAt = performance.now();
        setSnapshot(JSON.parse(e.data));
      });
      source.onerror = () => {
        setServer('lost');
        // EventSource retries a dropped connection itself, but gives up on an HTTP error.
        if (source?.readyState === EventSource.CLOSED) {
          source = null;
          retry = window.setTimeout(open, 3000);
        }
      };
    };
    const watchdog = window.setInterval(() => {
      if (!source || performance.now() - heardAt < SILENT_MS) return;
      setServer('lost');
      open();
    }, 1000);
    open();
    return () => {
      window.clearInterval(watchdog);
      window.clearTimeout(retry);
      source?.close();
    };
  }, []);

  return { snapshot, server, hello };
}
