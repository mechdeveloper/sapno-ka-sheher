// Live counters for the ?touchdebug=1 overlay, plus error capture (an iOS-only exception would otherwise be invisible).
export const diag = { frames: 0, playerUpdates: 0, loaded: false, mode: 'play', errors: 0, lastError: '' };
const note = (s: string) => { diag.errors++; diag.lastError = s.slice(0, 140); };
addEventListener('error', (e) => note((e.message || 'error') + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno));
addEventListener('unhandledrejection', (e) => note('promise: ' + String((e.reason && (e.reason.message || e.reason)) || 'rejected')));
export const reportError = (err: unknown) => { note(String((err as any)?.message || err)); if (diag.errors <= 3) console.error(err); };
