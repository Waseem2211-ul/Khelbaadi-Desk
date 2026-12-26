import { formatRupees } from './format.js';

const $ = id => document.getElementById(id);
const pick = $('pick'), venue = $('venue'), date = $('date'), sheet = $('sheet');
const dialog = $('pay-dialog'), form = $('pay-form'), amount = $('pay-amount');
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
const pad = value => String(value).padStart(2, '0');
let paying, current, loading = 0, writing = false;

async function api(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message || 'The desk could not complete this request.');
  return result;
}

// Use text nodes even for customer names containing markup.
function element(tag, className, ...contents) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...contents);
  return node;
}
const span = (cls, text) => element('span', cls, text);

function renderTotals(t) {
  const metrics = [
    ['Bookings', t.bookings, ''], ['Arrived', t.arrived, 'green'], ['No-show', t.noShow, ''],
    ['Total value', formatRupees(t.amountPaise), ''], ['Paid', formatRupees(t.paidPaise), ''],
    ['Still due', formatRupees(t.duePaise), t.duePaise ? 'orange' : 'green'],
  ];
  $('totals').replaceChildren(...metrics.map(([label, value, cls]) =>
    element('div', cls, span('label', label), element('strong', '', value))));
  $('totals').hidden = false;
}

function bookingCell(b) {
  const state = b.checkin === 'arrived' ? 'Arrived' : b.checkin === 'no_show' ? 'No-show' : 'Expected';
  const who = element('div', 'who', element('strong', '', b.name), span('badge ' + b.source, b.source));
  const money = element('div', 'money', span('', 'Amount ' + formatRupees(b.amountPaise)),
    span('', 'Paid ' + formatRupees(b.paidPaise)),
    span(b.duePaise ? 'orange' : 'green', 'Due ' + formatRupees(b.duePaise)));
  const actions = element('div', 'actions');
  function action(label, css, run) {
    const btn = element('button', css, label);
    btn.type = 'button';
    btn.title = label + ' · ' + b.name + ' · ' + b.start;
    btn.addEventListener('click', () => run(btn));
    actions.append(btn);
  }
  if (b.checkin !== 'arrived') action('Arrived', 'arrive', btn => checkin(b, 'arrived', btn));
  if (b.checkin !== 'no_show') action('No-show', '', btn => checkin(b, 'no_show', btn));
  if (b.checkin) action('Undo', '', btn => checkin(b, null, btn));
  if (b.duePaise) action('Take payment', 'pay', () => openPayment(b));
  return element('div', 'booking',
    element('div', 'line', who, span('state ' + (b.checkin || 'waiting'), state)),
    element('div', 'line details', span('phone', 'Phone ending ' + b.phoneLast4), money), actions);
}

function renderSheet(day) {
  $('title').textContent = day.venue.name + '  ·  ' + dateLabel.format(new Date(day.date + 'T00:00:00Z'));
  document.title = 'Day sheet · ' + $('title').textContent;
  $('status').textContent = day.closed ? 'This venue is closed on this date.' : '';
  $('print').disabled = false;
  renderTotals(day.totals);
  $('sheet-panel').hidden = false;
  sheet.hidden = day.closed;
  const header = element('tr', '', element('th', 'time', 'Time', span('zone', 'IST')));
  for (const p of day.pitches) {
    header.append(element('th', '', p.label, span('code', p.id)));
  }
  for (const th of header.children) th.scope = 'col';
  sheet.tHead.replaceChildren(header);
  sheet.tBodies[0].replaceChildren(...day.rows.map(row => {
    const time = element('th', 'time', row.start, span('end', ' – ' + row.end));
    time.scope = 'row';
    const isNow = day.date === current.date && row.start === pad(current.hour) + ':00';
    return element('tr', isNow ? 'now' : '', time, ...row.cells.map(b =>
      b ? element('td', '', bookingCell(b)) : element('td', 'free', span('', 'free'))));
  }));
}

function showError(error) {
  $('error').textContent = error?.message ?? '';
  $('error').hidden = !error;
}

async function loadDay() {
  const serial = ++loading;
  const query = new URLSearchParams({ venue: venue.value, date: date.value });
  history.replaceState(null, '', '?' + query);
  showError(null);
  $('print').disabled = true;
  $('status').textContent = 'Loading schedule…';
  try {
    const [day, now] = await Promise.all([api('desk/day?' + query), api('desk/clock')]);
    if (serial !== loading) return;
    current = now;
    $('clock').textContent = pad(now.hour) + ':' + pad(now.minute) + ' IST';
    renderSheet(day);
  } catch (err) {
    if (serial !== loading) return;
    $('status').textContent = '';
    $('sheet-panel').hidden = $('totals').hidden = true;
    $('title').textContent = 'Schedule unavailable';
    showError(err);
  }
}

async function checkin(b, status, button) {
  if (writing) return;
  writing = button.disabled = true;
  const serial = loading;
  try {
    await api('desk/bookings/' + b.id + '/checkin', { status });
    if (serial === loading) await loadDay();
  } catch (err) {
    if (serial === loading) showError(err);
  } finally {
    writing = button.disabled = false;
  }
}

function openPayment(booking) {
  if (writing) return;
  paying = booking;
  form.reset();
  $('pay-summary').textContent = booking.name + ' · ' + booking.start + ' · Due ' + formatRupees(booking.duePaise);
  amount.value = amount.max = (booking.duePaise / 100).toFixed(2);
  $('pay-error').textContent = '';
  dialog.showModal();
  amount.select();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (writing || !paying) return;
  const amountPaise = Math.round(amount.valueAsNumber * 100);
  const method = new FormData(form).get('method');
  const save = form.querySelector('[type=submit]');
  writing = save.disabled = $('pay-cancel').disabled = true;
  try {
    await api('desk/bookings/' + paying.id + '/payments', { amountPaise, method });
    dialog.close();
    await loadDay();
  } catch (err) {
    $('pay-error').textContent = err.message;
  } finally {
    writing = save.disabled = $('pay-cancel').disabled = false;
  }
});
dialog.addEventListener('cancel', event => { if (writing) event.preventDefault(); });
$('pay-cancel').onclick = () => dialog.close();
$('print').onclick = () => window.print();
pick.addEventListener('submit', event => { event.preventDefault(); loadDay(); });
pick.addEventListener('change', () => { if (pick.checkValidity()) loadDay(); });

function move(days) {
  const d = new Date((date.value || current.date) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  date.value = d.toISOString().slice(0, 10);
  loadDay();
}
$('previous').onclick = () => move(-1);
$('next').onclick = () => move(1);
$('today').onclick = async () => {
  try { date.value = (await api('desk/clock')).date; await loadDay(); }
  catch (err) { showError(err); }
};

try {
  const [{ venues }, now] = await Promise.all([api('venues'), api('desk/clock')]);
  for (const v of venues) venue.add(new Option(v.name.replace(/^Khelbaadi /, ''), v.id));
  const query = new URLSearchParams(location.search);
  venue.value = query.get('venue') || 'VN';
  date.value = query.get('date') || now.date;
  await loadDay();
} catch (err) {
  $('title').textContent = 'Schedule unavailable';
  $('status').textContent = '';
  showError(err);
}
