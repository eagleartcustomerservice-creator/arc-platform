// holidays.ts
// Computes US federal holidays and major cultural observances for any given year.

export interface Holiday {
  date: string;   // "YYYY-MM-DD"
  name: string;
  short: string;  // abbreviated for tight spaces
  type: 'federal' | 'cultural' | 'observance';
}

function pad(n: number): string { return String(n).padStart(2, '0'); }
function fmt(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Day-of-month for the Nth occurrence of a weekday in a month.
 * weekday: 0=Sun, 1=Mon … 6=Sat
 * n: 1=first, 2=second, -1=last
 */
function nthWeekday(year: number, month: number, weekday: number, n: number): number {
  if (n >= 1) {
    const firstDow = new Date(year, month - 1, 1).getDay();
    const day1 = ((weekday - firstDow + 7) % 7) + 1;
    return day1 + (n - 1) * 7;
  }
  // last occurrence
  const daysInMo = new Date(year, month, 0).getDate();
  const lastDow  = new Date(year, month - 1, daysInMo).getDay();
  return daysInMo - ((lastDow - weekday + 7) % 7);
}

/** Easter Sunday (Anonymous Gregorian algorithm) */
function easterDate(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day   = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

export function getHolidays(year: number): Holiday[] {
  const H: Holiday[] = [];
  const fed  = (date: string, name: string, short: string) => H.push({ date, name, short, type: 'federal' });
  const cul  = (date: string, name: string, short: string) => H.push({ date, name, short, type: 'cultural' });
  const obs  = (date: string, name: string, short: string) => H.push({ date, name, short, type: 'observance' });

  // ── US Federal Holidays ───────────────────────────────────────────────────
  fed(fmt(year, 1, 1),                              "New Year's Day",       "New Year's");
  fed(fmt(year, 1, nthWeekday(year, 1, 1, 3)),      'Martin Luther King Jr. Day', 'MLK Day');
  fed(fmt(year, 2, nthWeekday(year, 2, 1, 3)),      "Presidents' Day",      "Presidents'");
  fed(fmt(year, 5, nthWeekday(year, 5, 1, -1)),     'Memorial Day',         'Memorial Day');
  fed(fmt(year, 6, 19),                             'Juneteenth',           'Juneteenth');
  fed(fmt(year, 7, 4),                              'Independence Day',      'July 4th');
  fed(fmt(year, 9, nthWeekday(year, 9, 1, 1)),      'Labor Day',            'Labor Day');
  fed(fmt(year, 10, nthWeekday(year, 10, 1, 2)),    'Columbus Day',         'Columbus Day');
  fed(fmt(year, 11, 11),                            'Veterans Day',         'Veterans Day');
  fed(fmt(year, 11, nthWeekday(year, 11, 4, 4)),    'Thanksgiving',         'Thanksgiving');
  fed(fmt(year, 12, 25),                            'Christmas Day',        'Christmas');

  // ── Cultural ──────────────────────────────────────────────────────────────
  const { month: em, day: ed } = easterDate(year);
  cul(fmt(year, em, ed),                            'Easter Sunday',        'Easter');
  // Good Friday (2 days before Easter)
  const ef = new Date(year, em - 1, ed - 2);
  cul(fmt(year, ef.getMonth() + 1, ef.getDate()),   'Good Friday',          'Good Friday');

  cul(fmt(year, 2, 14),                             "Valentine's Day",      "Valentine's");
  cul(fmt(year, 5, nthWeekday(year, 5, 0, 2)),      "Mother's Day",         "Mother's Day");
  cul(fmt(year, 6, nthWeekday(year, 6, 0, 3)),      "Father's Day",         "Father's Day");
  cul(fmt(year, 10, 31),                            'Halloween',            'Halloween');
  cul(fmt(year, 12, 24),                            'Christmas Eve',        'Xmas Eve');
  cul(fmt(year, 12, 31),                            "New Year's Eve",       "NYE");

  // ── Observances ───────────────────────────────────────────────────────────
  obs(fmt(year, 1, 17),                             'Martin Luther King Jr. Birthday', 'MLK Birthday');
  obs(fmt(year, 2, 2),                              "Groundhog Day",        'Groundhog Day');
  obs(fmt(year, 3, 17),                             "St. Patrick's Day",    "St. Patrick's");
  obs(fmt(year, 4, 1),                              'April Fools Day',      'April Fools');
  obs(fmt(year, 4, 15),                             'Tax Day',              'Tax Day');
  obs(fmt(year, 4, 22),                             'Earth Day',            'Earth Day');
  obs(fmt(year, 11, nthWeekday(year, 11, 4, 4) + 1), 'Black Friday',       'Black Friday');
  obs(fmt(year, 11, nthWeekday(year, 11, 4, 4) + 2), 'Small Business Saturday', 'Small Biz Sat');

  return H;
}

/** Fast lookup: dateString → Holiday[] (multiple holidays can share a date) */
export function holidaysByDate(year: number): Map<string, Holiday[]> {
  const map = new Map<string, Holiday[]>();
  for (const h of getHolidays(year)) {
    const arr = map.get(h.date) ?? [];
    arr.push(h);
    map.set(h.date, arr);
  }
  return map;
}
