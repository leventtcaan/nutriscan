import type { Person } from '../../state/profileStorage';

/**
 * What a guest shows the host's phone. Everything is in the code itself: no server, no account, no connection. It is
 * plain text on purpose, so anyone who scans it with another app sees what it says about them.
 */
export interface GuestCode {
  /** The same for every code of one person, so a new one replaces the old one. */
  key: string;
  name: string;
  conditions: string[];
  /** Times are in milliseconds, whole seconds: a correction sent right after the first code still counts as newer. */
  sharedAt: number;
  until: number;
}

export type ReadCode = { kind: 'guest'; guest: GuestCode } | { kind: 'other' | 'newer' | 'expired' };

const MARK = 'NUTRISCAN';
const VERSION = 1;
const SECOND = 1000;
/** Phones do not agree on the time to the second. */
const CLOCK_SLACK = 3_600_000;
const DAY = 86_400_000;
/** A forgotten guest must not stay for long: their needs can change and the code cannot. */
export const MAX_DAYS = 14;
export const MAX_NAME = 16;

export function writeCode({ key, name, conditions, sharedAt, until }: GuestCode): string {
  const seconds = (time: number) => Math.floor(time / SECOND).toString(36);
  // Encoded, so the text stays ASCII and a name can hold any character, the separator too.
  return [MARK, VERSION, key, seconds(sharedAt), seconds(until), conditions.join(','), encodeURIComponent(name)].join('|');
}

/** `known`: conditions this version can answer for. One it does not know must not be dropped silently. */
export function readCode(text: string, known: readonly string[], now = Date.now()): ReadCode {
  const [mark, version, key, shared, end, ids, encoded, ...rest] = text.trim().split('|');
  if (mark !== MARK) return { kind: 'other' };
  if (!/^\d+$/.test(version ?? '')) return { kind: 'other' };
  if (Number(version) > VERSION) return { kind: 'newer' };
  if (rest.length > 0 || encoded === undefined || !/^[\w-]{4,40}$/.test(key) || ![shared, end].every((part) => /^[0-9a-z]{5,8}$/.test(part))) {
    return { kind: 'other' };
  }
  let name: string;
  try {
    name = decodeURIComponent(encoded).replace(/[\p{C}\s]+/gu, ' ').trim();
  } catch {
    return { kind: 'other' };
  }
  const conditions = [...new Set(ids.split(','))];
  const [sharedAt, until] = [shared, end].map((part) => parseInt(part, 36) * SECOND);
  if (!name || Array.from(name).length > MAX_NAME || !conditions.every((id) => /^[a-z_]{3,40}$/.test(id)) 
    || until <= sharedAt || sharedAt > now + CLOCK_SLACK || until > now + MAX_DAYS * DAY) {
    return { kind: 'other' };
  }
  if (until <= now) return { kind: 'expired' };
  if (!conditions.every((id) => known.includes(id))) return { kind: 'newer' };
  return { kind: 'guest', guest: { key, name, conditions, sharedAt, until } };
}

export const STAYS = ['today', 'weekend', 'week'] as const;
export type Stay = typeof STAYS[number];

/** The last minute of the day the visit ends. "weekend" is the coming Sunday; on a Sunday that is today. */
export function endOf(stay: Stay, now = Date.now()): number {
  const end = new Date(now);
  end.setHours(23, 59, 0, 0);
  if (stay === 'weekend') end.setDate(end.getDate() + ((7 - end.getDay()) % 7));
  if (stay === 'week') end.setDate(end.getDate() + 7);
  return end.getTime();
}

const days = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "Bugün 23.59", "Pazar 23.59", and with the date when the day's name alone could mean another week. */
export function untilText(until: number, now = Date.now()): string {
  const end = new Date(until);
  const clock = `${String(end.getHours()).padStart(2, '0')}.${String(end.getMinutes()).padStart(2, '0')}`;
  const ahead = Math.round((new Date(until).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / DAY);
  if (ahead === 0) return `Bugün ${clock}`;
  const day = days[end.getDay()];
  return ahead < 7 ? `${day} ${clock}` : `${end.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} ${day} ${clock}`;
}

export const newShareKey = (): string => (
  Date.now().toString(36) + Array.from({ length: 6 }, () => Math.floor(Math.random() * 36).toString(36)).join('')
);

export const guestId = (key: string): string => `guest-${key}`;

export const isGuest = ({ guest }: Pick<Person, 'guest'>): boolean => guest !== undefined;
