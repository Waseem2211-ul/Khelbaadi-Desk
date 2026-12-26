// Boundary and integration tests beyond the starter cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addBooking, freshDb, startDesk } from './helpers.js';
import { csvCell, parseCsv } from '../src/csv.js';
import { parseDate, parseTimeRange, parsePaid, parseRecurrence } from '../src/register/parse.js';
import { importRegister } from '../src/register/importer.js';
import { addPayment, daySheet } from '../src/desk.js';

const base = {
  row_no: 1, entered_at: '2026-12-01 10:00:00', entered_by: 'owner', venue: 'VN',
  date: '8 Jan', time: '6pm', court: 'Box 1', customer: 'Guest', phone: '9876543210',
  amount: '0', paid: '', notes: '',
};
function register(...rows) {
  const fields = Object.keys(base);
  return [fields.join(','), ...rows.map(row => fields.map(k => csvCell(row[k] ?? base[k])).join(','))].join('\n');
}
function setup(t) {
  const { db } = freshDb();
  t.after(() => db.close());
  return db;
}

test('3.1 a two-digit year means 20xx and leap days must exist', () => {
  assert.equal(parseDate('01/01/27'), '2027-01-01');
  assert.equal(parseDate('29 February 28'), '2028-02-29');
  assert.equal(parseDate('29 February 27'), null);
  assert.equal(parseDate('Sept 8 2026'), '2026-09-08');
});
test('3.2 a range can start at noon, use long dashes or end at midnight', () => {
  assert.deepEqual(parseTimeRange('12–1 pm'), [12]);
  assert.deepEqual(parseTimeRange('6pm—8'), [18, 19]);
  assert.deepEqual(parseTimeRange('21:00 to 24:00'), [21, 22, 23]);
  assert.deepEqual(parseTimeRange('12am'), [0]);
  assert.equal(parseTimeRange('24:00'), null);
});
test('3.6 reject an unknown weekday and schedules with no occurrences', t => {
  assert.equal(parseRecurrence('weekly Thu and holiday till 9 Jan'), 'BAD');
  const report = importRegister(setup(t), register({ notes: 'every Mon till 9 Jan', time: 'late' }));
  assert.equal(report[0].outcome, 'BAD_DATE');
});
test('3.6 repeat starts on the next matching weekday, crosses January and includes the end', t => {
  const report = importRegister(setup(t), register({ date: '29 Dec', notes: 'weekly Thursday till 7 Jan' }));
  assert.deepEqual(report.map(l => l.slotId), ['VN-C1-2026-12-31-18', 'VN-C1-2027-01-07-18']);
});
test('3.7 rupee abbreviations and grouped advances are read as paise', () => {
  assert.equal(parsePaid('adv Rs.500').paise, 50000);
  assert.equal(parsePaid('₹1,200 advance').paise, 120000);
  assert.equal(parsePaid('unpaid').kind, 'none');
});
test('4.1 tied timestamps use the smaller numeric row even in reverse file order', t => {
  const rows = importRegister(setup(t), register({ row_no: 10, phone: '9000000001' }, { row_no: 2 }));
  assert.deepEqual(rows.map(l => l.outcome), ['IMPORTED', 'CONFLICT_REGISTER']);
  assert.equal(rows[1].bookingRef, rows[0].bookingRef);
});
test('4.2 cancellation wins before malformed date, time, court and phone', t => {
  const [line] = importRegister(setup(t), register({ notes: 'shifted to Monday', date: '?', time: '?', court: '', phone: '' }));
  assert.equal(line.outcome, 'CANCELLED');
  assert.equal(line.slotId, '');
});
test('4.3 a pre-cutover closed hour is past, Friday at 23:00 is open', t => {
  const rows = importRegister(setup(t), register({ date: '10 Dec', time: '23' }, { row_no: 2, time: '23' }));
  assert.deepEqual(rows.map(l => l.outcome), ['PAST', 'IMPORTED']);
});
test('4.4 skipped slots consume no advance and the remainder reaches the next slot', t => {
  const db = setup(t);
  addBooking(db, { name: 'Held', phone: '9000000123', ref: 'Other', slotId: 'VN-C1-2027-01-08-17', amountPaise: 140000 });
  const report = importRegister(db, register({ time: '17-20', paid: 'adv 1800' }));
  assert.deepEqual(report.map(l => l.outcome), ['CONFLICT_REGISTER', 'IMPORTED', 'IMPORTED']);
  assert.deepEqual(db.prepare('SELECT paid_paise FROM bookings WHERE register_row=1 ORDER BY hour').all().map(b => b.paid_paise), [140000, 40000]);
});
test('4.5 an empty name has a fallback, bare country prefixes match a local number', t => {
  const db = setup(t);
  const report = importRegister(db, register({ customer: '   ', phone: '91 98765 43210' }, { row_no: 2 }));
  assert.equal(report[1].outcome, 'DUPLICATE');
  assert.equal(db.prepare('SELECT customer_name FROM bookings WHERE register_row=1').get().customer_name, '(no name)');
});
test('5 a later SQL failure rolls the entire import back', t => {
  const db = setup(t);
  db.exec("CREATE TRIGGER stop_second BEFORE INSERT ON bookings WHEN NEW.register_row = 2 BEGIN SELECT RAISE(ABORT,'test abort'); END");
  assert.throws(() => importRegister(db, register({}, { row_no: 2, time: '19' })), /test abort/);
  assert.equal(db.prepare("SELECT count(*) n FROM bookings WHERE source='register'").get().n, 0);
});
test('5 full export rerun preserves all report fields, IDs, timestamps and balances', t => {
  const db = setup(t);
  const file = readFileSync(new URL('../data/register-export.csv', import.meta.url), 'utf8');
  const first = importRegister(db, file);
  const bookings = () => db.prepare('SELECT * FROM bookings ORDER BY id').all();
  const state = bookings();
  assert.equal(new Set(first.map(l => l.rowNo)).size, parseCsv(file).length);
  assert.deepEqual(importRegister(db, file), first);
  assert.deepEqual(bookings(), state);
});
test('D2 and D5 exact settlement stays masked, undo clears its timestamp and re-import preserves the payment', async t => {
  const app = await startDesk('2027-01-08T18:30:00+05:30');
  t.after(async () => { await app.close(); app.db.close(); });
  importRegister(app.db, register({}));
  const { id, amount_paise } = app.db.prepare('SELECT * FROM bookings WHERE register_row=1').get();
  const path = '/api/desk/bookings/' + id;
  const paid = await app.post(path + '/payments', { method: 'upi', amountPaise: amount_paise });
  assert.equal(paid.status, 201);
  assert.equal(paid.body.duePaise, 0);
  assert.doesNotMatch(paid.text, /\d{10}|"phone"/);
  const check = await app.post(path + '/checkin', { status: 'arrived' });
  assert.doesNotMatch(check.text, /\d{10}|"phone"/);
  assert.equal(check.body.phoneLast4, '3210');
  await app.post(path + '/checkin', { status: null });
  assert.equal(app.db.prepare('SELECT checkin_at FROM bookings WHERE id=?').get(id).checkin_at, null);
  importRegister(app.db, register({}));
  assert.equal(daySheet(app.db, 'VN', '2027-01-08').totals.duePaise, 0);
});
test('D5 an interrupted balance update rolls the payment entry back', t => {
  const db = setup(t);
  importRegister(db, register({}));
  const { id } = db.prepare('SELECT id FROM bookings WHERE register_row=1').get();
  db.exec("CREATE TRIGGER no_update BEFORE UPDATE ON bookings BEGIN SELECT RAISE(ABORT,'payment abort'); END");
  assert.throws(() => addPayment(db, id, { amountPaise: 20, method: 'cash' }, 0), /payment abort/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM desk_payments').get().n, 0);
});
