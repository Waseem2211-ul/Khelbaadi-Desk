# Task 3: Data Import and Front-Desk Day Sheet

Run `npm run import -- data/register-export.csv` with Node.js 22.13 or newer to load the website bookings and register into SQLite.
Start the app with `npm run demo` and open [the Vijay Nagar day sheet](http://localhost:3000/desk.html?venue=VN&date=2026-12-19).
Choose a venue and date to see each pitch in time order, record attendance or payments, and print a sheet that shows only the last four phone digits.
Of the 42 sample rows, 28 were readable and active, 12 needed corrections and 2 were cancelled.
After checking opening hours, dates, duplicates and conflicts, 19 sample rows produced 30 clean hourly bookings.
The full export contained 537 source rows, of which 494 were readable and active, 26 needed corrections and 17 were cancelled.
Repeats and multi-hour entries produced 541 new bookings alongside 244 existing online bookings.
A second import kept the same 785 bookings and produced identical reports.

[Unread sample rows](output/register-sample-unread.csv) · [Clean sample slots](output/register-sample-clean.csv) · [Desk notes and conflicts](IMPORT-NOTES.md) · [Print-ready PDF](docs/day-sheet-VN-2026-12-19.pdf)

## Run and verify

From the repository root, run these commands in order. Node includes SQLite, so no package installation is needed.

```sh
npm test
npm run review
npm run import -- data/register-sample.csv --db=sample.db
npm run import -- data/register-export.csv
npm run import -- data/register-export.csv
npm run demo
```

- `npm run review` prints all 42 rows with masked phone details. Add `-- --full` to print the full register. This writes the clean and unread lists from an isolated in-memory import.
- The sample uses `sample.db`. The demo opens `khelbaadi-desk.db` with the clock starting at 18:20 IST on Saturday 19 December 2026. Use `npm start` for the real clock.
- `--fresh` deletes the chosen database, including check-ins and desk payments. Use it only with a disposable copy.
- The [sample report](output/register-sample-report.csv) matches the 59 expected lines. The [full report](output/import-report.csv) has 717 lines. The [summary](output/import-summary.txt) counts hourly outcomes and row-level rejections. The [clean list](output/import-clean.csv) contains one entry per imported slot and the [unread list](output/import-unread.csv) gives the reason for each rejected row.

## Reading the register

The sample uses eight date layouts across four styles. Numeric dates are day-first with slash or hyphen separators and two- or four-digit years. The other layouts are ISO, day then month name with or without a year, and month name then day. The six accepted venue labels are VN and Vijay Nagar, RAU and Rau, and PL and Palasia. Bhawarkua is the seventh label and needs clarification.

The importer processes the earliest form timestamp first and breaks ties by row number. It checks every requested hour against existing bookings before inserting anything for that slot. A unique SQLite index protects live slots, and a transaction rolls back the import on error. Re-importing does not reset attendance or desk payments.

## Vijay Nagar · Saturday, 19 December 2026

The screenshot shows a demo arrival and a ₹500 UPI payment for the 18:00 booking on Cricket box 1. The balance for that booking fell from ₹1,600 to ₹1,100. Run `npm run capture` with Google Chrome available as `google-chrome` or set `CHROME_BIN` to its executable. The capture uses a temporary database and leaves the desk database unchanged.

![Vijay Nagar day sheet with two cricket pitches, nine bookings and one arrival](docs/day-sheet-VN-2026-12-19.png)

All customer details, venues and transactions in the Torodo starter are fictional. The app listens only on the local computer.
