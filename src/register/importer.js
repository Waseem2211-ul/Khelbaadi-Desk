// Imports the desk register into the bookings table. Rules: docs/register-import-rules.md.
import { transaction } from '../transaction.js';
import { clock } from '../clock.js';
import { parseCsv } from '../csv.js';
import { weekdayOf } from '../ist.js';
import { priceFor } from '../tariff.js';
import { getPitch, makeSlotId, openHoursOf } from '../venues.js';
import { isCancelled, normalisePhone, parseDate, parsePaid, parsePitch, parseRecurrence, parseTimeRange } from './parse.js';

export const GO_LIVE = '2026-12-15';
export const OUTCOMES = ['IMPORTED', 'DUPLICATE', 'CONFLICT_ONLINE', 'CONFLICT_REGISTER', 'PAST', 'CLOSED',
  'CANCELLED', 'BAD_DATE', 'BAD_TIME', 'UNKNOWN_PITCH', 'NEEDS_PHONE'];

/** Booking reference for a slot imported from a register row: RG-0412-20261219-18 (rule 4.5). */
export function refFor(rowNo, slotId) {
  const m = /^(.+)-(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(slotId);
  return `RG-${String(rowNo).padStart(4, '0')}-${m[2]}${m[3]}${m[4]}-${m[5]}`;
}

/** '2026-12-31' plus 1 day -> '2027-01-01'. */
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const notes = {
  IMPORTED: '',
  CANCELLED: 'Cancelled or moved. No booking created.',
  BAD_DATE: 'Verify the date and any weekly schedule, including the end date.',
  BAD_TIME: 'Confirm whole hours in a range of one to three hours.',
  UNKNOWN_PITCH: 'Confirm the venue and court with the desk.',
  NEEDS_PHONE: 'Obtain a valid Indian mobile number.',
  PAST: 'Before the register cutover on 15 December.',
  CLOSED: 'The pitch is closed. Offer another time.',
  DUPLICATE: 'Same phone and slot. Keep the existing booking.',
  CONFLICT_ONLINE: 'Website booking retained. Offer another slot.',
  CONFLICT_REGISTER: 'Prior booking retained. Offer another slot.',
};

function datesFor(date, repeat) {
  if (!repeat) return [date];
  const dates = [];
  for (let d = date; d <= repeat.until; d = addDays(d, 1)) {
    if (repeat.days.includes(weekdayOf(d))) dates.push(d);
    if (d === repeat.until) break;
  }
  return dates;
}

// The first failing check decides the single outcome for the entire row.
function readRow(row) {
  if (isCancelled(row.notes)) return { error: 'CANCELLED' };
  const date = parseDate(row.date);
  const repeat = parseRecurrence(row.notes);
  if (!date || repeat === 'BAD') return { error: 'BAD_DATE' };
  const dates = datesFor(date, repeat);
  if (!dates.length) return { error: 'BAD_DATE' };
  const hours = parseTimeRange(row.time);
  if (!hours) return { error: 'BAD_TIME' };
  const pitchId = parsePitch(row.venue, row.court);
  if (!pitchId) return { error: 'UNKNOWN_PITCH' };
  const phone = normalisePhone(row.phone);
  if (!phone) return { error: 'NEEDS_PHONE' };
  return { dates, hours, pitchId, phone, payment: parsePaid(repeat ? '' : row.paid) };
}

export function importRegister(db, csvText) {
  const rows = parseCsv(csvText);
  rows.sort((a, b) => a.entered_at.trim().localeCompare(b.entered_at.trim()) || Number(a.row_no) - Number(b.row_no));

  return transaction(db, () => {
    const existing = db.prepare("SELECT ref, phone, source, register_row FROM bookings WHERE slot_id = ? AND status = 'booked'");
    const insert = db.prepare(
      "INSERT INTO bookings (ref, slot_id, pitch_id, date, hour, customer_name, phone, amount_paise, paid_paise, source, register_row, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'register', ?, ?)"
    );
    const report = [];
    for (const row of rows) {
      const rowNo = Number(row.row_no);
      if (!Number.isSafeInteger(rowNo) || rowNo < 1) throw new Error('Invalid register row number');
      function record(outcome, slotId = '', bookingRef = '') {
        report.push({ rowNo, slotId, outcome, bookingRef, note: notes[outcome] });
      }

      const result = readRow(row);
      if (result.error) {
        record(result.error);
        continue;
      }
      const { dates, hours, pitchId, phone, payment } = result;
      const name = row.customer.trim() || '(no name)';
      let advance = payment.paise;
      for (const date of dates) {
        const open = openHoursOf(getPitch(pitchId).venue, date);
        for (const hour of hours) {
          const slot = makeSlotId(pitchId, date, hour);
          if (date < GO_LIVE) { record('PAST', slot); continue; }
          if (!open.includes(hour)) { record('CLOSED', slot); continue; }
          const owner = existing.get(slot);
          if (owner && !(owner.source === 'register' && owner.register_row === rowNo)) {
            const outcome = owner.phone === phone ? 'DUPLICATE'
              : owner.source === 'online' ? 'CONFLICT_ONLINE' : 'CONFLICT_REGISTER';
            record(outcome, slot, owner.ref);
            continue;
          }
          // Consume the original advance on reruns too, without overwriting desk payments.
          const amount = priceFor(pitchId, date, hour);
          const paid = payment.kind === 'full' ? amount : Math.min(advance, amount);
          if (payment.kind === 'advance') advance -= paid;
          const ref = owner?.ref ?? refFor(rowNo, slot);
          if (!owner) insert.run(ref, slot, pitchId, date, hour, name, phone, amount, paid, rowNo, clock.now());
          record('IMPORTED', slot, ref);
        }
      }
    }
    return report.sort((a, b) => a.rowNo - b.rowNo);
  });
}
