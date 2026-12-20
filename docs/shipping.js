// The source describes two shipping windows in prose.
// An unknown value must never turn into an invented date.
const windows = new Map([
  ['2-3 рабочих дня после оплаты', [2, 3]],
  ['5-7 рабочих дней после оплаты', [5, 7]],
])

export function groupByWindow(items) {
  const groups = new Map()
  const unknown = []
  for (const item of items) {
    const range = windows.get(item.shippingEta)
    if (item.status !== 'matched' || !range) {
      unknown.push(item)
      continue
    }
    const [start, end] = range
    if (!groups.has(start)) groups.set(start, { start, end, items: [], amount: 0 })
    const group = groups.get(start)
    group.items.push(item)
    group.amount += item.lineTotalKopecks
  }
  return { groups: [...groups.values()].sort((a, b) => a.start - b.start), unknown }
}

// Date-only arithmetic in UTC avoids moving a date when the user's timezone changes.
// The first eligible working day is the weekday AFTER payment.
export function calendar(isoDate, groups) {
  const date = new Date(isoDate + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) return []
  const last = Math.max(0, ...groups.map(g => g.end))
  const days = []
  let workday = 0
  while (workday < last) {
    date.setUTCDate(date.getUTCDate() + 1)
    const weekend = [0, 6].includes(date.getUTCDay())
    if (!weekend) workday++
    const group = weekend ? -1 : groups.findIndex(g => g.start <= workday && workday <= g.end)
    days.push({ date: new Date(date), weekend, group })
  }
  return days
}

export function localDate(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

const formatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
export function windowLabel(days, index) {
  const dates = days.filter(day => day.group === index)
  return dates.length ? formatter.formatRange(dates[0].date, dates.at(-1).date) : 'Срок уточняется'
}
