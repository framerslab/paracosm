/**
 * Reads the time limit each request of this process was sent with.
 *
 * Whichever client sends a request (AgentOS's Ollama provider uses axios),
 * its limit reaches the socket through `net.Socket.prototype.setTimeout`.
 * While the recorder is installed it keeps the last limit set on each
 * socket, and a stub server that knows the port a request came from asks
 * for that socket's limit when the request arrives, so a test reads a
 * minutes-long limit without waiting for it.
 */
import net from 'node:net';

export interface RequestTimeouts {
  /** The limit in milliseconds last set on the socket whose own port is `port`; undefined for none. */
  of: (port: number) => number | undefined;
  /** Puts back the function the recorder replaced. */
  restore: () => void;
}

export function recordRequestTimeouts(): RequestTimeouts {
  const limits = new Map<net.Socket, number>();
  const real = net.Socket.prototype.setTimeout;
  net.Socket.prototype.setTimeout = function recorded(this: net.Socket, timeout: number, callback?: () => void) {
    if (timeout > 0) limits.set(this, timeout);
    return real.call(this, timeout, callback);
  };
  return {
    of: port => [...limits].filter(([socket]) => socket.localPort === port).at(-1)?.[1],
    restore: () => { net.Socket.prototype.setTimeout = real; },
  };
}
