import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { scenarios, stages, snapshot, describe, selectItems, shipping, money, csv } from '../docs/order.js'

const material = name => readFileSync(new URL('../docs/materials/' + name, import.meta.url))
const order = JSON.parse(material('order.json'))
const current = snapshot(order)

test('Default view matches order 853933 and the quoted total', () => {
  assert.equal(order.number, '853933')
  assert.equal(current.id, 'matching')
  assert.deepEqual(current.counts, { all: 10, matched: 9, pending: 1 })
  assert.equal(current.total, 13_178_600)
  assert.equal(current.total, order.totalKopecks)
  assert.equal(current.payment, 'unpaid')
  assert.equal(money(current.total).replace(/\s/g, ' '), '131 786 ₽')
})

test('Each quoted line is quantity times unit price in integer kopecks', () => {
  for (const item of selectItems(current.items, 'matched', '')) {
    assert.ok(item.supplierName && item.supplierSku && item.shippingEta)
    assert.ok(Number.isSafeInteger(item.unitPriceKopecks))
    assert.equal(item.unitPriceKopecks * item.quantity, item.lineTotalKopecks)
  }
})

test('Pending product has no offer, price, amount or shipping promise', () => {
  const [item] = selectItems(current.items, 'pending', '')
  assert.equal(item.id, 10)
  assert.equal(item.quantity, 4)
  for (const field of ['supplierName', 'supplierSku', 'unitPriceKopecks', 'lineTotalKopecks', 'shippingEta']) {
    assert.equal(item[field], null)
  }
  assert.equal(money(item.unitPriceKopecks), 'Уточняется')
  assert.equal(shipping(item, true), 'Уточняется')
})

test('No invoice at intake, no mutation of the initial snapshot', () => {
  const original = structuredClone(order)
  const early = snapshot(order, 'received')
  assert.equal(early.total, null)
  assert.equal(early.payment, 'none')
  assert.ok(early.items.every(i => !i.supplierName && i.status === 'pending'))
  assert.deepEqual(order, original)
  assert.deepEqual(snapshot(order, 'invalid'), current)
})

test('Approval does not mark an invoice as paid', () => {
  assert.equal(snapshot(order, 'approved').payment, 'unpaid')
  assert.equal(snapshot(order, 'packing').payment, 'paid')
  assert.equal(shipping(snapshot(order, 'shipped').items[0], true), 'Отгружено')
  for (const scenario of scenarios) {
    const view = snapshot(order, scenario.id)
    assert.ok(stages[view.step])
    assert.equal(describe(view).length, 2)
    if (view.id !== 'received') assert.equal(view.total, current.total)
  }
})

test('Search matches the request, supplier or SKU without changing totals', () => {
  const ids = (text, filter = 'all') => selectItems(current.items, filter, text).map(i => i.id)
  assert.deepEqual(ids('sinikon'), [1])
  assert.deepEqual(ids('нпвх'), [1, 2])
  assert.deepEqual(ids('DEMO-008'), [8])
  assert.deepEqual(ids('DN 160', 'pending'), [10])
  assert.deepEqual(ids('demo-008', 'pending'), [])
  assert.equal(current.total, order.totalKopecks)
})

test('CSV has a header, all lines and empty amounts for the pending item', () => {
  const exported = csv(current.items, false).split('\r\n')
  assert.equal(exported.length, 11)
  assert.match(exported[1], /"2038,00";"16304,00"/)
  assert.match(exported.at(-1), /"";"";"Уточняется"$/)
})

test('The invoice is the original training PDF', () => {
  const bytes = material(order.invoice.filename)
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '2ef1a0789df8505bd1e3615409a79b0af3f1978f07ba7931021730a383d8c7fd')
})
