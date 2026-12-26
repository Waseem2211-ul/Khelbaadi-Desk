// Desk rules D1–D5. This is the only serializer for customer-facing records.
import { ApiError } from './http.js';
import { istMs, istParts, isValidDate, weekdayOf } from './ist.js';
import { getVenue, makeSlotId, openHoursOf } from './venues.js';
import { transaction } from './transaction.js';

const time = h => String(h).padStart(2, '0') + ':00';

export function bookingView(row) {
  return {
    id: row.id, ref: row.ref, slotId: row.slot_id, start: time(row.hour),
    name: row.customer_name.replace(/\d{10,}/g, '••••'),
    phoneLast4: row.phone.slice(-4), source: row.source,
    amountPaise: row.amount_paise, paidPaise: row.paid_paise,
    duePaise: row.amount_paise - row.paid_paise, checkin: row.checkin,
  };
}

export function daySheet(db, venueId, date) {
  const venue = getVenue(venueId);
  if (!venue) throw new ApiError(404, 'NO_SUCH_VENUE', 'Choose a known venue.');
  if (!isValidDate(date)) throw new ApiError(400, 'INVALID_INPUT', 'Choose a valid date in YYYY-MM-DD format.');
  const hours = openHoursOf(venue, date);
  const records = db.prepare("SELECT * FROM bookings WHERE date = ? AND status = 'booked'").all(date);
  const bySlot = new Map(records.map(b => [b.slot_id, b]));
  const totals = { bookings: 0, arrived: 0, noShow: 0, amountPaise: 0, paidPaise: 0, duePaise: 0 };
  const rows = hours.map(hour => ({
    start: time(hour), end: time(hour + 1),
    cells: venue.pitches.map(pitch => {
      const record = bySlot.get(makeSlotId(pitch.id, date, hour));
      if (!record) return null;
      const b = bookingView(record);
      totals.bookings++;
      if (b.checkin === 'arrived') totals.arrived++;
      if (b.checkin === 'no_show') totals.noShow++;
      for (const key of ['amountPaise', 'paidPaise', 'duePaise']) totals[key] += b[key];
      return b;
    }),
  }));
  return {
    venue: { id: venue.id, name: venue.name }, date, weekday: weekdayOf(date),
    closed: !hours.length, pitches: venue.pitches, rows, totals,
  };
}

function requireBooking(db, id) {
  const row = /^\d+$/.test(String(id)) && db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!row) throw new ApiError(404, 'NO_SUCH_BOOKING', 'This booking could not be found.');
  if (row.status === 'cancelled') throw new ApiError(409, 'CANCELLED', 'This booking has been cancelled.');
  return row;
}

export function setCheckin(db, id, body, now) {
  const status = body?.status;
  if (![null, 'arrived', 'no_show'].includes(status)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Choose Arrived, No-show or Undo.');
  }
  return transaction(db, () => {
    const booking = requireBooking(db, id);
    if (istParts(now).date > booking.date) {
      throw new ApiError(422, 'DAY_CLOSED', 'Attendance is closed for this day.');
    }
    const start = istMs(booking.date, booking.hour);
    if (status === 'arrived' && now < start - 30 * 60_000) {
      throw new ApiError(422, 'TOO_EARLY', 'Arrival opens 30 minutes before this slot.');
    }
    if (status === 'no_show' && now < start + 15 * 60_000) {
      throw new ApiError(422, 'TOO_EARLY', 'Wait until 15 minutes after the start to mark a no-show.');
    }
    const row = db.prepare('UPDATE bookings SET checkin = ?, checkin_at = ? WHERE id = ? RETURNING *')
      .get(status, status === null ? null : now, booking.id);
    return bookingView(row);
  });
}

export function addPayment(db, id, body, now) {
  const { amountPaise, method } = body ?? {};
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || !['cash', 'upi'].includes(method)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Enter a positive amount and select Cash or UPI.');
  }
  return transaction(db, () => {
    const booking = requireBooking(db, id);
    if (amountPaise > booking.amount_paise - booking.paid_paise) {
      throw new ApiError(422, 'OVERPAY', 'Payment exceeds the outstanding balance. Check the amount due.');
    }
    db.prepare('INSERT INTO desk_payments (booking_id, amount_paise, method, created_at) VALUES (?, ?, ?, ?)')
      .run(booking.id, amountPaise, method, now);
    const row = db.prepare('UPDATE bookings SET paid_paise = paid_paise + ? WHERE id = ? RETURNING *')
      .get(amountPaise, booking.id);
    return bookingView(row);
  });
}
