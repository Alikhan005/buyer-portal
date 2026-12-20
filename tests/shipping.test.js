import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { calendar, groupByWindow, windowLabel } from '../docs/shipping.js'

const order = JSON.parse(readFileSync(new URL('../docs/materials/order.json', import.meta.url)))
const { groups, unknown } = groupByWindow(order.items)
const dates = (start, index) => calendar(start, groups)
  .filter(day => day.group === index)
  .map(day => day.date.toISOString().slice(0, 10))

test('Two shipping windows add up to the invoice and exclude the pending tee', () => {
  assert.deepEqual(groups.map(g => [g.items.length, g.amount]), [[7, 6584400], [2, 6594200]])
  assert.equal(groups.reduce((sum, g) => sum + g.amount, 0), order.totalKopecks)
  assert.deepEqual(unknown.map(i => i.id), [10])
})

test('Friday and Sunday payments count Monday as the first working day', () => {
  for (const start of ['2026-12-18', '2026-12-20']) {
    assert.deepEqual(dates(start, 0), ['2026-12-22', '2026-12-23'])
    assert.deepEqual(dates(start, 1), ['2026-12-25', '2026-12-28', '2026-12-29'])
  }
})

test('Calendar handles month boundaries, leap days and missing dates', () => {
  assert.deepEqual(dates('2024-02-27', 0), ['2024-02-29', '2024-03-01'])
  assert.match(windowLabel(calendar('2024-02-27', groups), 0), /феврал.*март/)
  assert.deepEqual(calendar('2026-02-29', groups), [])
  assert.deepEqual(calendar('', groups), [])
})

test('Unknown lead times have no date, even for quoted items', () => {
  const changed = { ...order.items[0], shippingEta: 'ожидается подтверждение' }
  const result = groupByWindow([changed])
  assert.deepEqual(result.unknown, [changed])
  assert.deepEqual(result.groups, [])
})

test('Windows stay chronological even if the input arrives in reverse order', () => {
  const reversed = groupByWindow([...order.items].reverse())
  assert.deepEqual(reversed.groups.map(g => [g.start, g.end, g.amount]), [[2, 3, 6584400], [5, 7, 6594200]])
  assert.deepEqual(calendar('2026-12-18', []), [])
})

test('Calendar rolls into January, ignoring holidays as disclosed in the UI', () => {
  assert.deepEqual(dates('2026-12-29', 0), ['2026-12-31', '2027-01-01'])
  assert.deepEqual(dates('2026-12-29', 1), ['2027-01-05', '2027-01-06', '2027-01-07'])
  assert.match(windowLabel(calendar('2026-12-29', groups), 0), /декабр.*январ/)
})
