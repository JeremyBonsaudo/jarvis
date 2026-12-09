// Google Calendar from its private iCal address (GCAL_ICS_URL in .env): read-only, no OAuth.
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

function parseDate(v) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/)
  if (!m) return null
  const [y, mo, d, h = 0, mi = 0, s = 0] = m.slice(1, 7).map((x) => +(x ?? 0))
  if (m[7]) return new Date(Date.UTC(y, mo - 1, d, h, mi, s))
  // shortcut: TZID times are read as system local time, fine while the calendar and the PC share a timezone.
  return new Date(y, mo - 1, d, h, mi, s)
}

const unescape = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1')

function parseEvents(text) {
  const out = []
  let ev = null
  let depth = 0 // skip VALARM etc. nested in a VEVENT: their SUMMARY/DESCRIPTION are not the event's
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') ev = { exdates: [] }
    else if (line === 'END:VEVENT') {
      if (ev?.start) out.push(ev)
      ev = null
    } else if (ev && line.startsWith('BEGIN:')) depth++
    else if (ev && line.startsWith('END:')) depth--
    else if (ev && !depth) {
      const i = line.indexOf(':')
      const name = line.slice(0, i).split(';')[0]
      const val = line.slice(i + 1)
      if (name === 'SUMMARY') ev.title = unescape(val)
      else if (name === 'LOCATION') ev.location = unescape(val)
      else if (name === 'UID') ev.uid = val
      else if (name === 'STATUS') ev.status = val
      else if (name === 'DTSTART') (ev.start = parseDate(val)), (ev.allDay = !val.includes('T'))
      else if (name === 'DTEND') ev.end = parseDate(val)
      else if (name === 'RRULE') ev.rrule = Object.fromEntries(val.split(';').map((p) => p.split('=')))
      else if (name === 'EXDATE') ev.exdates.push(...val.split(',').map((v) => +parseDate(v)))
      else if (name === 'RECURRENCE-ID') ev.recurrenceId = +parseDate(val)
    }
  }
  return out
}

// Start dates of a recurring event up to `to`.
// shortcut: BYDAY only for WEEKLY; BYMONTHDAY/BYSETPOS and "2TU"-style monthly rules repeat on the start date instead.
function occurrences(ev, to) {
  const r = ev.rrule
  if (!r) return [ev.start]
  const interval = +r.INTERVAL || 1
  const count = +r.COUNT || Infinity
  const until = r.UNTIL ? parseDate(r.UNTIL) : null
  const byday = r.FREQ === 'WEEKLY' && r.BYDAY ? r.BYDAY.split(',').map((d) => DAYS.indexOf(d)) : null
  const out = []
  for (let k = 0; k < 20000; k++) {
    const base = new Date(ev.start)
    if (r.FREQ === 'DAILY') base.setDate(base.getDate() + k * interval)
    else if (r.FREQ === 'WEEKLY') base.setDate(base.getDate() + 7 * k * interval)
    else if (r.FREQ === 'MONTHLY') base.setMonth(base.getMonth() + k * interval)
    else if (r.FREQ === 'YEARLY') base.setFullYear(base.getFullYear() + k * interval)
    else return [ev.start]
    const cands = byday
      ? byday
          .map((d) => {
            const c = new Date(base) // same weekday slot in base's Monday-based week
            c.setDate(c.getDate() - ((base.getDay() + 6) % 7) + ((d + 6) % 7))
            return c
          })
          .sort((a, b) => a - b)
      : [base]
    for (const c of cands) {
      if (c < ev.start || (!byday && c.getDate() !== ev.start.getDate())) continue // e.g. 31st in a 30-day month
      if (c > to || (until && c > until) || out.length >= count) return out
      out.push(c)
    }
  }
  return out
}

// Events overlapping [from, to), sorted by start.
function agenda(text, from, to) {
  const all = parseEvents(text)
  const moved = new Set(all.filter((e) => e.recurrenceId).map((e) => e.uid + e.recurrenceId))
  const out = []
  for (const ev of all) {
    if (ev.status === 'CANCELLED') continue
    const dur = ev.end ? ev.end - ev.start : ev.allDay ? 864e5 : 0
    for (const s of ev.recurrenceId ? [ev.start] : occurrences(ev, to)) {
      const e = new Date(+s + dur)
      if (s >= to || (e <= from && s < from)) continue
      if (ev.exdates.includes(+s) || (!ev.recurrenceId && moved.has(ev.uid + +s))) continue
      out.push({ title: ev.title || '(Sans titre)', location: ev.location, start: s.toISOString(), end: e.toISOString(), allDay: ev.allDay })
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start))
}

module.exports = { agenda }
