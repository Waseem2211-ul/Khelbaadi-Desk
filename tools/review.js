// Print every source row, mask phones and export the desk's two work lists.
// The temporary database keeps this review separate from the live desk file.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { csvCell, parseCsv } from '../src/csv.js';
import { openDb } from '../src/db.js';
import { seedOnlineBookings } from '../src/seed.js';
import { importRegister } from '../src/register/importer.js';
import { parseDate, parsePitch, normalisePhone } from '../src/register/parse.js';

const full = process.argv.includes('--full');
const file = full ? 'register-export' : 'register-sample';
const key = full ? 'import' : file;
const input = readFileSync('data/' + file + '.csv', 'utf8');
const rows = parseCsv(input);
const db = openDb();
seedOnlineBookings(db);
const results = importRegister(db, input);
const byNumber = new Map(rows.map(r => [Number(r.row_no), r]));
const outcomes = new Map();
const unread = [['row_no', 'entered_by', 'venue', 'court', 'date', 'time', 'outcome', 'reason']];
for (const line of results) {
  const { rowNo, slotId, outcome, note } = line;
  if (!outcomes.has(rowNo)) outcomes.set(rowNo, new Set());
  outcomes.get(rowNo).add(outcome);
  if (!slotId && outcome !== 'CANCELLED') {
    const row = byNumber.get(rowNo);
    unread.push([rowNo, row.entered_by, row.venue, row.court, row.date, row.time, outcome, note]);
  }
}
const clean = [['row_no', 'venue', 'pitch', 'date', 'start', 'customer', 'phone_last4', 'amount_paise', 'paid_paise', 'booking_ref']];
const bookings = db.prepare("SELECT * FROM bookings WHERE source='register' ORDER BY register_row,date,hour").all();
for (const b of bookings) {
  clean.push([b.register_row, b.pitch_id.split('-')[0], b.pitch_id, b.date,
    String(b.hour).padStart(2, '0') + ':00', b.customer_name, b.phone.slice(-4), b.amount_paise, b.paid_paise, b.ref]);
}
db.close();
mkdirSync('output', { recursive: true });
const csv = row => row.map(csvCell).join(',');
for (const [label, table] of [['unread', unread], ['clean', clean]]) {
  writeFileSync('output/' + key + '-' + label + '.csv', table.map(csv).join('\n') + '\n');
}
console.log('row_no,venue,court,date,time,pitch,iso_date,customer,phone_last4,outcomes');
for (const row of rows) {
  const statuses = outcomes.get(Number(row.row_no));
  console.log(csv([row.row_no, row.venue, row.court, row.date, row.time,
    parsePitch(row.venue, row.court), parseDate(row.date), row.customer,
    normalisePhone(row.phone)?.slice(-4), [...statuses].join(' ')]));
}
const cancelled = results.filter(r => r.outcome === 'CANCELLED').length;
const imported = new Set(bookings.map(b => b.register_row)).size;
const invalid = unread.length - 1;
console.log(rows.length + ' rows · ' + (rows.length - cancelled - invalid) + ' readable active · ' +
  invalid + ' unread · ' + cancelled + ' cancelled');
console.log(imported + ' source rows produced ' + bookings.length + ' imported hourly bookings.');
