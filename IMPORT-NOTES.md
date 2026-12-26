# Import notes

## 1. Register totals

The 537 rows produced 541 new hourly bookings from 387 distinct entries. The website already held 244 bookings. Repeating the import leaves 785 bookings in the database.

```text
Khelbaadi register import
register rows 537
report lines 717
IMPORTED 541
DUPLICATE 17
CONFLICT_ONLINE 12
CONFLICT_REGISTER 20
PAST 73
CLOSED 11
CANCELLED 17
BAD_DATE 6
BAD_TIME 7
UNKNOWN_PITCH 5
NEEDS_PHONE 8
imported value ₹6,80,300
paid before import ₹2,32,200
```

## 2. Corrections by desk

Look up each original row number in the desk register. The [26 unread entries](output/import-unread.csv) show the original venue, court, date, time and reason. Confirm missing details with the person who entered the row before exporting it again.

| Entered by | BAD_DATE | BAD_TIME | UNKNOWN_PITCH | NEEDS_PHONE |
| --- | --- | --- | --- | --- |
| owner | — | — | — | 429 |
| pl.desk | 386, 501, 517 | 470, 489 | 478 | 449 |
| rau.desk | 381, 522 | 424, 456 | 403 | 452, 509 |
| vn.desk1 | — | 519 | 425 | 391, 435, 454, 518 |
| vn.desk2 | 399 | 367, 476 | 383, 433 | — |

The 17 cancelled rows need no correction. The 17 duplicate slots already belong to the same customer. The [full report](output/import-report.csv) also lists the 11 closed slots and 73 slots before the cutover.

## 3. Customers to call

These are fictional training records. In the desk exercise, offer another time to the register customer listed below. The reference in the final column keeps the slot. The last two digits of a slot ID give its start hour in IST.

### Website booking has priority (12)

| Row | Register customer | Slot | Retained booking |
| --- | --- | --- | --- |
| 180 | Little Champs Academy | VN-C2-2026-12-15-07 | KB-8WCUUQ |
| 236 | Varun (office team) | VN-C1-2026-12-17-17 | KB-NTTCSJ |
| 288 | Yash | VN-C2-2026-12-27-17 | KB-4QDDDW |
| 295 | Ishaan | RAU-F1-2026-12-15-17 | KB-38RM4G |
| 304 | Pranav + friends | RAU-F1-2026-12-26-17 | KB-QMTL4J |
| 334 | Veterans' club | RAU-C1-2026-12-17-06 | KB-7ESE66 |
| 334 | Veterans' club | RAU-C1-2026-12-24-06 | KB-FC79DP |
| 349 | Anjali (regular) | RAU-C1-2026-12-27-21 | KB-97E7XX |
| 378 | Varun | RAU-C1-2026-12-28-21 | KB-F4JA79 |
| 389 | Rekha - 10 players | RAU-C1-2026-12-26-20 | KB-CTNFL6 |
| 415 | Imran - 10 players | VN-C2-2026-12-22-21 | KB-DM9AHM |
| 427 | Imran (office team) | RAU-C1-2026-12-17-17 | KB-YF79LG |

### Earlier register entry has priority (20)

| Row | Register customer | Slot | Retained booking |
| --- | --- | --- | --- |
| 20 | Aditi (office team) | VN-C2-2026-12-25-13 | RG-0038-20261225-13 |
| 22 | Jaspreet | VN-C1-2026-12-24-19 | RG-0036-20261224-19 |
| 118 | Vikas family | PL-F1-2026-12-29-07 | RG-0093-20261229-07 |
| 134 | Manav (regular) | VN-C2-2026-12-29-22 | RG-0115-20261229-22 |
| 172 | Varun - 10 players | VN-C1-2027-01-01-21 | RG-0165-20270101-21 |
| 175 | Chirag | PL-F1-2026-12-30-18 | RG-0130-20261230-18 |
| 216 | Rau Juniors FC | RAU-F1-2027-01-13-07 | RG-0057-20270113-07 |
| 242 | Sameer - 10 players | VN-C1-2027-01-10-07 | RG-0234-20270110-07 |
| 245 | Chirag B'day | VN-C1-2027-01-01-19 | RG-0250-20270101-19 |
| 292 | Nikhil - 10 players | VN-C2-2027-01-13-17 | RG-0277-20270113-17 |
| 301 | Mehul + friends | VN-C2-2026-12-15-06 | RG-0180-20261215-06 |
| 330 | Rekha | VN-C2-2027-01-05-17 | RG-0323-20270105-17 |
| 339 | Mehul + friends | VN-C2-2026-12-15-06 | RG-0180-20261215-06 |
| 384 | Salman (Sunday group) | RAU-F1-2026-12-23-06 | RG-0216-20261223-06 |
| 408 | Siddharth + friends | RAU-F1-2026-12-18-07 | RG-0216-20261218-07 |
| 418 | Siddharth | RAU-F1-2027-01-08-06 | RG-0216-20270108-06 |
| 477 | Friday night league | RAU-F1-2027-01-01-21 | RG-0373-20270101-21 |
| 485 | Deepak (regular) | RAU-F1-2027-01-06-06 | RG-0216-20270106-06 |
| 500 | Girls' cricket camp | VN-C1-2026-12-28-15 | RG-0044-20261228-15 |
| 506 | Manav + friends | RAU-C1-2026-12-30-21 | RG-0512-20261230-21 |

## 4. Three decisions

1. **Earlier form times win.** Full row 38 was entered at 01:48:36 on 4 November and row 20 at 10:48:36 that day. Both request Vijay Nagar box 2 on Christmas at 13:00. Row 38 keeps the slot. Sample row 909 likewise precedes row 908.
2. **Repeats are checked one hour at a time.** Row 214 starts on 14 December, before the cutover. Later Mondays are closed at Palasia, while the eligible Wednesdays import with zero paid because the league settles monthly. Sample rows 924 and 925 also retain their valid hours when a single occurrence conflicts.
3. **Time markers matter.** For 11–12 pm the end is noon, so the hour starts at 11 in the morning. In row 519 and sample row 928, 11–12 am would run from 11 in the morning to midnight. Thirteen hours exceeds the three-hour limit, so the desk must clarify it.

### Spot checks on the full export

| Row | Observation | Report or database result |
| --- | --- | --- |
| 1 | Opening day, 20:00 at VN-C1 | Imported at ₹1,400, fully paid |
| 2 | Two peak hours on 31 December with a ₹1,000 advance | Each costs ₹1,600. Only the first receives the advance |
| 3 | Wednesday 06:00 cricket | ₹700, paid in full |
| 4 | Rau cricket at 19:00 | RAU-C1, ₹1,400 |
| 5 | 8 December | PAST |
| 7 | 2 Jan without a year | 2027-01-02 at 12:00 |
| 220 | CXL in the notes | CANCELLED |
| 236 | Online booking owns the slot | CONFLICT_ONLINE, KB-NTTCSJ |
| 381 | Day 32 of December | BAD_DATE |
| 425 | Vijay Nagar box 3 is absent from the venue list | UNKNOWN_PITCH |

## 5. Question for the owner

When a fully paid register entry conflicts with a website booking, should the desk refund the advance or transfer it to a replacement slot? The importer records the conflict and leaves the existing booking and its balance unchanged.
