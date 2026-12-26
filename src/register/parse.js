// Register rules 3.1–3.7. Reject ambiguous values instead of using Date.parse.
import { isValidDate } from '../ist.js';
export { normalisePhone } from '../phone.js';

const clean = value => String(value ?? '').trim().toLowerCase();
const months = new Map([['sept', 9]]);
'january february march april may june july august september october november december'
  .split(' ').forEach((name, i) => {
    months.set(name, i + 1);
    months.set(name.slice(0, 3), i + 1);
  });

export function parseDate(text) {
  const input = clean(text);
  if (isValidDate(input)) return input;
  let day, month, year;
  const numeric = /^(\d{1,2})([/-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(input);
  if (numeric) {
    [, day, , month, year] = numeric;
  } else {
    const named = /^(\d{1,2}|[a-z]+)(?:\s+|-)(\d{1,2}|[a-z]+)(?:(?:\s+|-)(\d{2}|\d{4}))?$/.exec(input);
    if (!named) return null;
    const [, first, second, explicitYear] = named;
    [day, month] = months.has(first) ? [second, months.get(first)] : [first, months.get(second)];
    if (!month || !/^\d{1,2}$/.test(day)) return null;
    year = explicitYear ?? (month === 12 ? '2026' : month === 1 ? '2027' : null);
    if (!year) return null;
  }
  if (year.length === 2) year = '20' + year;
  const date = [year, String(month).padStart(2, '0'), day.padStart(2, '0')].join('-');
  return isValidDate(date) ? date : null;
}

function asHour(number, suffix, end = false) {
  const hour = Number(number);
  if (!suffix) return hour;
  if (hour < 1 || hour > 12) return NaN;
  if (end && hour === 12 && suffix === 'am') return 24;
  return hour % 12 + (suffix === 'pm' ? 12 : 0);
}

export function parseTimeRange(text) {
  const value = clean(text).replace(/noon/g, 'pm');
  const m = /^(\d{1,2})(?::00)?\s*(am|pm)?(?:\s*(?:to|[-–—])\s*(\d{1,2})(?::00)?\s*(am|pm)?)?$/.exec(value);
  if (!m) return null;
  const [, left, a, right, b] = m;
  let start = asHour(left, a || b);
  const end = right ? asHour(right, b || a, true) : start + 1;
  // With only a trailing marker, try the opposite half-day if necessary.
  if (!a && b && start >= end) start = asHour(left, b === 'am' ? 'pm' : 'am');
  if (!(start < end && end <= 24 && end - start <= 3)) return null;
  return Array.from({ length: end - start }, (_, i) => start + i);
}

const key = value => clean(value).replace(/[\s._-]/g, '');
const venues = new Map([['vn','VN'], ['vijaynagar','VN'], ['rau','RAU'], ['pl','PL'], ['palasia','PL']]);
const aliases = new Map();
for (const [pitch, courts] of [
  ['VN-C1', ['box1', 'b1', 'c1', 'cricket1', 'cricketbox1']],
  ['VN-C2', ['box2', 'b2', 'c2', 'cricket2', 'cricketbox2']],
  ['RAU-C1', ['cricket', 'box', 'c1', 'cricketbox', 'boxcricket']],
  ['RAU-F1', ['football', 'fb', 'futsal', '5s', '5aside', 'f1']],
  ['PL-F1', ['', 'rooftop', 'terrace', 'football', 'f1', 'fb']],
]) {
  for (const court of courts) aliases.set(pitch.split('-')[0] + ':' + court, pitch);
}

export function parsePitch(venueText, courtText) {
  return aliases.get(venues.get(key(venueText)) + ':' + key(courtText)) ?? null;
}

export function isCancelled(notes) {
  return /\b(?:cancel\w*|cxl|shifted\s+to)\b/i.test(clean(notes));
}

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function parseRecurrence(notes) {
  const note = clean(notes);
  if (!/\b(?:every|weekly)\b/.test(note)) return null;
  const match = /\b(?:every|weekly)\s+(.+?)\s+till\s+(.+)$/.exec(note);
  if (!match) return 'BAD';
  const until = parseDate(match[2]);
  if (!until || !/^[a-z]+(?:(?:\s+and\s+|\s*[,&/]\s*|\s+)[a-z]+)*$/.test(match[1])) return 'BAD';
  const days = new Set();
  for (const term of match[1].replace(/\band\b/g, ' ').split(/[\s,&/]+/)) {
    const name = weekdays.find(day => day.toLowerCase().startsWith(term));
    if (term.length < 3 || !name) return 'BAD';
    days.add(name.slice(0, 3));
  }
  return { days: [...days], until };
}

export function parsePaid(text) {
  const value = clean(text);
  const match = /\badv(?:ance)?\s*(?:rs\.?|₹)?\s*(\d[\d,]*)(?![\d.])|(?:^|\s)(?:rs\.?|₹)?\s*(\d[\d,]*)\s*adv(?:ance)?\b/.exec(value);
  if (match) {
    const amount = match[1] ?? match[2];
    const paise = Number(amount.replaceAll(',', '')) * 100;
    if (/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3})$/.test(amount) && Number.isSafeInteger(paise)) {
      return { kind: 'advance', paise };
    }
  }
  return { kind: /^(?:y|paid|full|done)/.test(value) ? 'full' : 'none', paise: 0 };
}
