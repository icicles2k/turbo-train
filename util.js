import { randomInt } from 'node:crypto';

export class Fail extends Error {}
export const fail = (message) => { throw new Fail(message); };
export const noop = () => null;
export const pick = (list) => list[randomInt(list.length)];
export const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 3)}...` : text);
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const unix = (date) => Math.floor(Number(date) / 1000);
export const newId = () => `${randomInt(1, 10)}${Array.from({ length: 18 }, () => randomInt(10)).join('')}`;
export const shortId = () => newId().slice(-8);
export const who = (id) => `<@${id}> (${id})`;
export const code = (value) => `**\`${value}\`**`;
export const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

export const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR, MAX_TIMEOUT = 28 * DAY;
const UNITS = { s: SECOND, m: MINUTE, h: HOUR, d: DAY, w: 7 * DAY };
const NAMES = [['month', 30 * DAY], ['week', 7 * DAY], ['day', DAY], ['hour', HOUR], ['minute', MINUTE], ['second', SECOND]];

export function parseDuration(input = '') {
  const text = String(input).trim().toLowerCase();
  if (!/^(\d+[smhdw])+$/.test(text)) return null;
  const total = [...text.matchAll(/(\d+)([smhdw])/g)].reduce((sum, [, n, unit]) => sum + n * UNITS[unit], 0);
  return total > 0 && Number.isSafeInteger(total) ? total : null;
}

export function duration(ms) {
  let rest = Math.round(ms / SECOND) * SECOND;
  const i = NAMES.findIndex(([name, size]) => rest >= size * (name === 'month' ? 2 : 1));
  if (i < 0) return 'less than a second';
  return NAMES.slice(i, i + 2).map(([name, size]) => {
    const value = Math.floor(rest / size);
    rest %= size;
    return value ? plural(value, name) : '';
  }).filter(Boolean).join(' ');
}

// One process, so an in-memory guard is enough to stop double actions.
const held = new Set();
export async function locked(key, fn) {
  if (held.has(key)) return false;
  held.add(key);
  try { await fn(); return true; } finally { held.delete(key); }
}

export const lifecycle = { restart: async () => {} };
export const SCAM_DOMAINS = [
  /\b(?:dlscord|disc0rd|discorcl|discrod|dicsord|d1scord|dscord|discorb)\.[a-z]{2,}/i,
  /discord[-.]?(?:gifts?|nitro|promo|airdrop|app)\.(?!com\b|gg\b|net\b|media\b)[a-z]{2,}/i,
  /st[e3]amcomm?un(?:l|nn|it[yi])[a-z]*\.[a-z]{2,}/i,
  /steam(?:gift|nitro|powered)[a-z]*\.[a-z]{2,}/i
];
const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
export const normalizeWord = (text) => text.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036F\u200B-\u200F\u2060\uFEFF]/g, '')
  .replace(/[013457@$]/g, (c) => SWAPS[c] ?? c).replace(/\s+/g, ' ').trim();
// "https://www.Example.com/a/" -> "example.com/a"; null when it is not a web address.
export function normalizeLink(raw) {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.includes('.') ? url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}
