// A snapshot may change the visible offer, never the original order.
export const stages = ['Принята', 'Подбор', 'Согласование', 'Сборка', 'Отгрузка']
export const scenarios = [
  { id: 'received', label: 'Заявка принята', step: 0, payment: 'none' },
  { id: 'matching', label: 'Подбор товаров', step: 1 },
  { id: 'review', label: 'На согласовании', step: 2 },
  { id: 'approved', label: 'Предложение согласовано', step: 2 },
  { id: 'packing', label: 'Сборка заказа', step: 3, payment: 'paid' },
  { id: 'shipped', label: 'Заказ отгружен', step: 4, payment: 'paid' },
]

export function snapshot(order, scenarioId) {
  const scene = scenarios.find(s => s.id === scenarioId) ?? scenarios.find(s => s.id === 'matching')
  const items = scene.id === 'received'
    ? order.items.map(({ id, clientName, quantity, unit }) => ({ id, clientName, quantity, unit, status: 'pending' }))
    : order.items
  const priced = items.filter(item => item.status === 'matched')
  const total = priced.reduce((sum, item) => sum + item.lineTotalKopecks, 0)
  return {
    ...scene, items, total: priced.length ? total : null,
    payment: scene.payment ?? order.paymentStatus,
    counts: { all: items.length, matched: priced.length, pending: items.length - priced.length },
  }
}

export function describe({ id, counts: { all, matched } }) {
  const descriptions = {
    received: ['Проверяем заявку', 'Получили список из ' + all + ' позиций. Затем подберём товары у поставщиков. Действий не требуется.'],
    matching: [`Подобрано ${matched} из ${all} позиций`, 'Уточняем цену и срок отгрузки тройника DN160/110. Пока ничего делать не нужно.'],
    review: ['Проверьте предложение', `Можно согласовать ${matched} позиций отдельно. Тройник DN160/110 останется в подборе.`],
    approved: ['Ожидаем оплату', 'После поступления оплаты начнётся сборка. В демо выберите «Сборка заказа». Переводить деньги не нужно.'],
    packing: ['Собираем заказ', `Оплата за ${matched} позиций получена. Готовим их к отгрузке. Тройник подбираем отдельно.`],
    shipped: ['Заказ передан в доставку', `Все ${matched} согласованных позиций отгружены. Тройник DN160/110 пока подбираем отдельно.`],
  }
  return descriptions[id]
}

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
  useGrouping: 'always',
})

export function money(kopecks) {
  return Number.isSafeInteger(kopecks) ? rubles.format(kopecks / 100) : 'Уточняется'
}

const normalized = text => String(text).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, '')
export function selectItems(items, filter, search) {
  const term = normalized(search)
  return items.filter(item => {
    if (filter !== 'all' && filter !== item.status) return false
    return [item.clientName, item.supplierName, item.supplierSku]
      .some(field => field && normalized(field).includes(term))
  })
}

export function shipping(item, shipped) {
  if (!item.shippingEta) return 'Уточняется'
  return shipped ? 'Отгружено' : item.shippingEta
}

// Semicolon delimiter and comma decimal separator for Russian spreadsheet locales.
export function csv(items, shipped) {
  const rub = value => Number.isSafeInteger(value) ? (value / 100).toFixed(2).replace('.', ',') : ''
  const rows = [
    ['№', 'В заявке', 'Товар поставщика', 'Артикул', 'Количество', 'Ед.', 'Цена, ₽', 'Сумма, ₽', 'Отгрузка'],
    ...items.map(i => [
      i.id, i.clientName, i.supplierName ?? 'Ожидает подбора', i.supplierSku ?? '',
      i.quantity, i.unit, rub(i.unitPriceKopecks), rub(i.lineTotalKopecks), shipping(i, shipped),
    ]),
  ]
  const quote = value => '"' + String(value).replaceAll('"', '""') + '"'
  return '\uFEFF' + rows.map(row => row.map(quote).join(';')).join('\r\n')
}
