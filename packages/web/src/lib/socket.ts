import {
  clientMessageSchema,
  serverMessageSchema,
  type ClientMessage,
  type ServerMessage
} from '@impostor/shared';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface SocketHandlers {
  onMessage: (msg: ServerMessage) => void;
  onStatusChange: (status: ConnectionStatus) => void;
}

export interface SocketHandle {
  send: (msg: ClientMessage) => void;
  close: () => void;
}

const BASE_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 5_000;

let invalidFrameCount = 0;

export function getInvalidFrameCount(): number {
  return invalidFrameCount;
}

export function resetInvalidFrameCount(): void {
  invalidFrameCount = 0;
}

function isProduction(): boolean {
  try {
    return import.meta.env.PROD === true;
  } catch {
    return false;
  }
}

function computeBackoff(attempt: number): number {
  const exponential = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempt);
  return Math.random() * exponential;
}

export function connect(url: string, handlers: SocketHandlers): SocketHandle {
  let socket: WebSocket | null = null;
  let attempt = 0;
  let manuallyClosed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let currentStatus: ConnectionStatus | null = null;

  const setStatus = (status: ConnectionStatus): void => {
    if (currentStatus === status) return;
    currentStatus = status;
    handlers.onStatusChange(status);
  };

  const scheduleReconnect = (): void => {
    if (manuallyClosed) return;
    const delay = computeBackoff(attempt);
    attempt += 1;
    setStatus('reconnecting');
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      open();
    }, delay);
  };

  const open = (): void => {
    if (manuallyClosed) return;
    setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(url);
    socket = ws;

    ws.addEventListener('open', () => {
      attempt = 0;
      setStatus('open');
    });

    ws.addEventListener('message', (event: MessageEvent) => {
      const raw = typeof event.data === 'string' ? event.data : null;
      if (raw === null) {
        invalidFrameCount += 1;
        console.warn('socket: non-text frame dropped');
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        invalidFrameCount += 1;
        console.warn('socket: invalid JSON dropped');
        return;
      }
      const result = serverMessageSchema.safeParse(parsed);
      if (!result.success) {
        invalidFrameCount += 1;
        console.warn('socket: schema-invalid server message dropped');
        return;
      }
      handlers.onMessage(result.data);
    });

    ws.addEventListener('close', () => {
      socket = null;
      if (manuallyClosed) {
        setStatus('closed');
        return;
      }
      scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      // close handler does the work; error fires beforehand on most browsers
    });
  };

  const send = (msg: ClientMessage): void => {
    const result = clientMessageSchema.safeParse(msg);
    if (!result.success) {
      if (isProduction()) {
        console.warn('socket: dropped invalid outgoing message', result.error.issues);
        return;
      }
      throw new Error(`socket: invalid outgoing message: ${result.error.message}`);
    }
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      console.warn('socket: send while not open; dropped');
      return;
    }
    socket.send(JSON.stringify(result.data));
  };

  const close = (): void => {
    manuallyClosed = true;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket) {
      const s = socket;
      socket = null;
      s.close();
    }
    setStatus('closed');
  };

  open();

  return { send, close };
}
