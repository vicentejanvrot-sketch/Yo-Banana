/**
 * Calls and texts: "Yo Banana, call Mom", "text Paul saying I'm late",
 * "WhatsApp Ana I'm here".
 *
 * iOS never lets an app call or send a message on its own: Yo Banana opens
 * the phone's own screen with everything filled in, and you tap Call or Send.
 * Names are looked up in your contacts (expo-contacts, which needs an app
 * build that includes it; older builds can still use a spoken number).
 */
import { Linking, Platform } from 'react-native';
import type { Strings } from '../i18n';
import { tidy, spokenNumber, type Comms } from './commands';

// Loaded lazily so an app build without the contacts add-on still runs.
let Contacts: any = null;
try { Contacts = require('expo-contacts/legacy'); } catch { Contacts = null; }
let Localization: any = null;
try { Localization = require('expo-localization'); } catch { Localization = null; }

type Person = { name: string; names: string[]; numbers: { number: string; label: string; primary: boolean }[] };

let cache: { at: number; people: Person[] } | null = null;
const CACHE_MS = 5 * 60 * 1000;

/** Your contacts with a phone number, read once every few minutes. Null when contacts can't be read. */
async function people(): Promise<Person[] | 'denied' | null> {
  if (!Contacts) return null;
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.people;
  try {
    const p = await Contacts.requestPermissionsAsync();
    if (!p?.granted) return 'denied';
    const F = Contacts.Fields;
    const { data } = await Contacts.getContactsAsync({ fields: [F.Name, F.FirstName, F.LastName, F.Nickname, F.PhoneNumbers] });
    const list: Person[] = (data ?? []).map((c: any) => {
      const full = [c.firstName, c.lastName].filter(Boolean).join(' ');
      const names = [c.name, full, c.nickname, c.firstName].filter(Boolean).map((x: string) => tidy(x)).filter(Boolean);
      return {
        name: c.name || full || c.nickname || '',
        names: [...new Set(names)] as string[],
        numbers: (c.phoneNumbers ?? []).filter((n: any) => n?.number || n?.digits)
          .map((n: any) => ({ number: n.number || n.digits, label: (n.label ?? '').toLowerCase(), primary: !!n.isPrimary })),
      };
    });
    cache = { at: Date.now(), people: list };
    return list;
  } catch {
    return null;
  }
}

// "my mom" → "mom": contacts are usually saved without the "my".
const POSSESSIVE = /^(?:my|mon|ma|mes|mi|mis|meu|minha|o|a|el|la|le) /;

/** How well a spoken name fits a contact: 3 exact, 2 first word, 1 starts with it, 0 not at all. */
function score(said: string, p: Person): number {
  let best = 0;
  for (const n of p.names) {
    if (n === said) return 3;
    if (n.split(' ')[0] === said) best = Math.max(best, 2);
    else if (said.length >= 3 && n.startsWith(said)) best = Math.max(best, 1);
  }
  return best;
}

function bestMatch(said: string, list: Person[]): Person | null {
  let top: Person | null = null; let topScore = 0;
  for (const variant of [said, said.replace(POSSESSIVE, '')]) {
    for (const p of list) {
      const s = score(variant, p);
      if (s > topScore || (s === topScore && s > 0 && top && p.numbers.length && !top.numbers.length)) { top = p; topScore = s; }
    }
    if (topScore) break;
  }
  return topScore ? top : null;
}

/**
 * Finds who you meant. With no "saying …" in the command, the name is the
 * longest start of the sentence that matches a contact, and the rest is the
 * message: "Mom I'm on my way" → Mom + "I'm on my way".
 */
function findPerson(c: Comms, list: Person[]): { person: Person; body?: string } | null {
  if (c.body !== undefined || c.kind === 'call') {
    const person = bestMatch(tidy(c.who), list);
    return person ? { person, body: c.body } : null;
  }
  const words = c.who.split(/\s+/).filter(Boolean);
  for (let k = Math.min(words.length, 5); k >= 1; k--) {
    const person = bestMatch(tidy(words.slice(0, k).join(' ')), list);
    if (person) return { person, body: words.slice(k).join(' ') || undefined };
  }
  return null;
}

/** The mobile number if there is one, else the main one, else the first. */
function pickNumber(p: Person): string | null {
  const n = p.numbers.find(x => /mobile|iphone|cell|portable|movil|celular|whatsapp/.test(x.label))
    ?? p.numbers.find(x => x.primary) ?? p.numbers[0];
  return n?.number ?? null;
}

const NANP = new Set(['US', 'CA', 'PR', 'JM', 'BS', 'BB', 'TT', 'DO']);
const CALLING: Record<string, string> = { FR: '33', ES: '34', PT: '351', BR: '55', GB: '44', MX: '52', BE: '32', CH: '41', DE: '49', IT: '39', AR: '54', CL: '56', CO: '57' };

/** WhatsApp wants the full international number, digits only: "(780) 555-1234" → "17805551234" in Canada. */
export function intlDigits(number: string, region?: string | null): string {
  const plus = /^\s*\+/.test(number);
  let d = number.replace(/\D/g, '');
  if (plus) return d;
  if (d.startsWith('00')) return d.slice(2);
  const r = (region ?? '').toUpperCase();
  if (NANP.has(r)) return d.length === 10 ? '1' + d : d;
  if (CALLING[r] && d.startsWith('0')) return CALLING[r] + d.replace(/^0+/, '');
  return d;
}

const region = () => { try { return Localization?.getLocales?.()[0]?.regionCode ?? null; } catch { return null; } };
const dialable = (n: string) => n.replace(/[^\d+*#,]/g, '');

/** The link that opens the right screen with everything filled in. Without a number, the app's own picker. */
export function reachUrl(c: Comms, number: string | null, body?: string, os: string = Platform.OS, reg: string | null = region()): string | null {
  const text = body ? encodeURIComponent(body) : '';
  switch (c.via) {
    case 'phone': return number ? `tel:${dialable(number)}` : null;
    case 'facetime': return number && os === 'ios' ? `facetime:${dialable(number)}` : number ? `tel:${dialable(number)}` : null;
    case 'sms': {
      const to = number ? dialable(number) : '';
      if (!text) return `sms:${to}`;
      // iOS reads the body after "&", Android after "?".
      return os === 'ios' ? `sms:${to}&body=${text}` : `sms:${to}?body=${text}`;
    }
    case 'whatsapp': {
      const phone = number ? intlDigits(number, reg) : '';
      const q = [phone && `phone=${phone}`, text && `text=${text}`].filter(Boolean).join('&');
      if (os === 'web') return phone ? `https://wa.me/${phone}${text ? `?text=${text}` : ''}` : `https://wa.me/${text ? `?text=${text}` : ''}`;
      return `whatsapp://send${q ? `?${q}` : ''}`;
    }
  }
}

async function open(url: string): Promise<boolean> {
  try { await Linking.openURL(url); return true; } catch { return false; }
}

/** Opens the call or message screen. Returns what to show on the HUD. */
export async function reach(c: Comms, t: Strings): Promise<string> {
  let number = spokenNumber(c.who);
  let name = c.who;
  let body = c.body;
  // "text 780 555 1234 I'm late": a number first, then the message.
  const lead = !number && c.kind === 'text' && body === undefined ? /^\s*(\+?[\d][\d\s().-]{6,}\d)\s+(\S.*)$/.exec(c.who) : null;
  if (lead) { number = lead[1]; name = lead[1].trim(); body = lead[2]; }

  if (!number) {
    const list = await people();
    if (list === 'denied' || list === null) {
      // No contacts: a message can still open with the text filled in, and you pick the person.
      if (c.kind === 'text') {
        const url = reachUrl(c, null, c.body ?? c.who);
        if (url && await open(url)) return t.pickContact;
        return c.via === 'whatsapp' ? t.appMissing('WhatsApp') : t.notUnderstood;
      }
      return list === 'denied' ? t.contactsDenied : t.contactsNextBuild;
    }
    const found = findPerson(c, list);
    if (!found) return t.noContact(c.kind === 'text' && c.body === undefined ? c.who.split(/\s+/)[0] : c.who);
    name = found.person.name || c.who;
    body = found.body;
    number = pickNumber(found.person);
    if (!number) return t.noNumber(name);
  }

  const url = reachUrl(c, number, body);
  if (!url || !(await open(url))) return c.via === 'whatsapp' ? t.appMissing('WhatsApp') : c.via === 'facetime' ? t.appMissing('FaceTime') : t.notUnderstood;
  if (c.kind === 'call') return c.via === 'whatsapp' ? t.whatsappCall(name) : t.callReady(name);
  return t.textReady(name);
}
