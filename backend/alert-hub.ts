import { EventEmitter } from 'node:events';
import { Client } from 'pg';

export interface AlertSignal {
  schema: string;
  table: string;
  user: string | null;
}

const CHANNEL = 'app_alert_stream';
const emitter = new EventEmitter();
emitter.setMaxListeners(0);

let client: Client | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let backoffMs = 500;
let stopping = false;

export function onAlertSignal(listener: (signal: AlertSignal) => void): () => void {
  emitter.on('signal', listener);
  return () => emitter.off('signal', listener);
}

function scheduleReconnect(connectionString: string) {
  if (stopping || reconnectTimer) return;
  const delay = backoffMs;
  backoffMs = Math.min(backoffMs * 2, 30_000);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connectListener(connectionString);
  }, delay);
}

async function connectListener(connectionString: string) {
  if (stopping) return;
  const nextClient = new Client({ connectionString });
  client = nextClient;

  nextClient.on('notification', (msg) => {
    if (msg.channel !== CHANNEL || !msg.payload) return;
    try {
      const parsed = JSON.parse(msg.payload) as AlertSignal;
      emitter.emit('signal', parsed);
    } catch {
      // Ignore malformed payloads
    }
  });

  nextClient.on('error', () => {
    void nextClient.end().catch(() => {});
    if (client === nextClient) client = null;
    scheduleReconnect(connectionString);
  });

  nextClient.on('end', () => {
    if (client === nextClient) client = null;
    scheduleReconnect(connectionString);
  });

  try {
    await nextClient.connect();
    await nextClient.query(`LISTEN ${CHANNEL}`);
    backoffMs = 500;
    emitter.emit('reconnected');
  } catch {
    void nextClient.end().catch(() => {});
    if (client === nextClient) client = null;
    scheduleReconnect(connectionString);
  }
}

export async function startAlertHub(connectionString: string): Promise<void> {
  stopping = false;
  await connectListener(connectionString);
}

export async function stopAlertHub(): Promise<void> {
  stopping = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (client) {
    const active = client;
    client = null;
    await active.end().catch(() => {});
  }
}
