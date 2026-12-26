// Optional capture for the reviewer. Chrome prints the actual desk app, using an isolated database.
import { readFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { clock } from '../src/clock.js';
import { seedOnlineBookings } from '../src/seed.js';
import { importRegister } from '../src/register/importer.js';

const chrome = process.env.CHROME_BIN || 'google-chrome';
const { server, db } = createApp();
const dir = mkdtempSync(join(tmpdir(), 'desk-proof-'));
const out = resolve('docs/day-sheet-VN-2026-12-19');
const run = promisify(execFile);
try {
  clock.setFake(Date.parse('2026-12-19T18:20:00+05:30'));
  seedOnlineBookings(db);
  importRegister(db, readFileSync('data/register-export.csv', 'utf8'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const selection = '?venue=VN&date=2026-12-19';
  const url = base + '/desk.html' + selection;
  const sheet = async () => (await fetch(base + '/api/desk/day' + selection)).json();
  const original = await sheet();
  const player = original.rows.find(r => r.start === '18:00').cells.find(b => b?.duePaise >= 50000);
  for (const [action, body] of [['checkin', { status: 'arrived' }], ['payments', { method: 'upi', amountPaise: 50000 }]]) {
    const reply = await fetch(base + '/api/desk/bookings/' + player.id + '/' + action, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.ok(reply.ok, action);
  }
  const updated = await sheet();
  assert.equal(updated.totals.arrived, 1);
  assert.equal(updated.totals.duePaise, original.totals.duePaise - 50000);
  console.log(updated.totals);
  mkdirSync('docs', { recursive: true });
  // Derive the capture height from the number of occupied hours, leaving room for the footer.
  const occupied = updated.rows.filter(r => r.cells.some(Boolean)).length;
  const height = 470 + occupied * 129 + (updated.rows.length - occupied) * 40;
  const render = async (...args) => run(chrome, [
    '--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--user-data-dir=' + dir, '--window-size=1360,' + height, '--virtual-time-budget=4000',
    ...args, url,
  ], { timeout: 45000, maxBuffer: 2 ** 21 });
  const { stdout } = await render('--dump-dom');
  assert.match(stdout, /Phone ending \d{4}/);
  assert.match(stdout, /Saturday, 19 December 2026/);
  assert.match(stdout, /Take payment/);
  assert.match(stdout, /Undo/);
  assert.doesNotMatch(stdout, /\d{10}/);
  assert.equal((stdout.match(/<tr[ >]/g) || []).length, updated.rows.length + 1);
  await render('--screenshot=' + out + '.png');
  await render('--no-pdf-header-footer', '--print-to-pdf=' + out + '.pdf');
  console.log('Captured the full day sheet and print layout in docs/.');
} finally {
  server.closeAllConnections();
  server.close();
  db.close();
  rmSync(dir, { force: true, recursive: true });
}
