const test = require('node:test')
const assert = require('node:assert')
const { agenda } = require('../electron/gcal.cjs')

const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:a
DTSTART:20261102T090000Z
DTEND:20261102T100000Z
SUMMARY:Réunion\\, équipe
BEGIN:VALARM
SUMMARY:alarme
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:w
DTSTART;TZID=Europe/Paris:20261005T180000
DTEND;TZID=Europe/Paris:20261005T190000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE
EXDATE;TZID=Europe/Paris:20261104T180000
SUMMARY:Sport
END:VEVENT
BEGIN:VEVENT
UID:w
RECURRENCE-ID;TZID=Europe/Paris:20261102T180000
DTSTART;TZID=Europe/Paris:20261103T200000
DTEND;TZID=Europe/Paris:20261103T210000
SUMMARY:Sport décalé
END:VEVENT
BEGIN:VEVENT
UID:d
DTSTART;VALUE=DATE:20261101
SUMMARY:Toussaint
END:VEVENT
BEGIN:VEVENT
UID:old
DTSTART:20250101T090000Z
SUMMARY:Vieux
END:VEVENT
END:VCALENDAR`

test('agenda', () => {
  const ev = agenda(ics, new Date(2026, 10, 1), new Date(2026, 10, 10))
  assert.deepStrictEqual(
    ev.map((e) => e.title),
    ['Toussaint', 'Réunion, équipe', 'Sport décalé', 'Sport'], // Mon 2 moved, Wed 4 excluded, Mon 9 kept
  )
  assert.strictEqual(ev[0].allDay, true)
  assert.strictEqual(ev[3].start, new Date(2026, 10, 9, 18).toISOString())
})
