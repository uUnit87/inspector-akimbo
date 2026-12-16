// Error / event log. Stored in IndexedDB so it survives restarts.
// The user can export it from the "Log" screen and send it for debugging.
import { db } from './db.js';
import { APP_VERSION } from './version.js';

const MAX_ENTRIES = 1000;

async function write(level, source, message, details) {
  const entry = {
    ts: new Date().toISOString(),
    v: APP_VERSION,
    level,
    source,
    message: String(message),
    details: details == null ? null : (details instanceof Error ? (details.stack || details.message) : safeJson(details)),
  };
  (level === 'error' ? console.error : console.log)(`[${source}] ${message}`, details ?? '');
  try {
    await db.add('logs', entry);
    if (Math.random() < 0.05) trim();
  } catch (e) {
    console.error('Logger failed', e);
  }
}

function safeJson(v) {
  try { return typeof v === 'string' ? v : JSON.stringify(v); } catch { return String(v); }
}

async function trim() {
  const all = await db.getAll('logs');
  const extra = all.length - MAX_ENTRIES;
  for (let i = 0; i < extra; i++) await db.delete('logs', all[i].id);
}

export const log = {
  info: (source, message, details) => write('info', source, message, details),
  warn: (source, message, details) => write('warn', source, message, details),
  error: (source, message, details) => write('error', source, message, details),
  all: () => db.getAll('logs'),
  clear: () => db.clear('logs'),
  async exportText() {
    const all = await db.getAll('logs');
    const head = `Inspector Akimbo log\nversion ${APP_VERSION}\n${navigator.userAgent}\nexported ${new Date().toISOString()}\n\n`;
    return head + all.map((e) => `${e.ts} [${e.level}] v${e.v} ${e.source}: ${e.message}${e.details ? '\n    ' + e.details : ''}`).join('\n');
  },
};

export function installGlobalHandlers() {
  window.addEventListener('error', (e) => log.error('window', e.message, e.error || `${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => log.error('promise', e.reason?.message || e.reason, e.reason));
}
