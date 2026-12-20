import { icon } from './icons.js'
import { money } from './order.js'
import { calendar, groupByWindow, windowLabel, localDate } from './shipping.js'

const weekdays = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const forms = new Intl.PluralRules('ru-RU')
const positionForms = { one: 'позиция', few: 'позиции', many: 'позиций' }
const dayForms = { one: 'день', few: 'дня', many: 'дней' }
let selected = localDate()

export function openPlanner(view, openDialog, escape) {
  const { groups, unknown } = groupByWindow(view.items)
  const batches = groups.map((batch, index) => `
    <details class="batch batch-${index}">
      <summary>
        <span class="batch-symbol">${icon('truck')}</span>
        <span class="when"><strong data-window="${index}"></strong>
          <small>${batch.items.length} ${positionForms[forms.select(batch.items.length)]} · ${batch.start}–${batch.end} раб. ${dayForms[forms.select(batch.end)]}</small>
        </span>
        <b>${money(batch.amount)}</b>
        ${icon('down')}
      </summary>
      <ul>${batch.items.map(i => `
        <li><span class="product-art image-${Number(i.id)}" aria-hidden="true"></span>
          <span>${escape(i.clientName)} <small>${i.quantity} ${escape(i.unit)}</small></span>
          <strong>${money(i.lineTotalKopecks)}</strong>
        </li>`).join('')}</ul>
    </details>`).join('')
  const pending = unknown.map(i => `
    <div class="no-date">${icon('clock')}<div><strong>Дата уточняется</strong>
      <p>${escape(i.clientName)}, ${i.quantity} ${escape(i.unit)}${i.status === 'pending' ? ' В счёт не входит.' : ''}</p>
    </div></div>`).join('')
  openDialog('План отгрузки', `
    <p class="intro">Выберите условную дату поступления оплаты. В календаре появятся возможные дни отгрузки со склада.</p>
    <div class="calendar-card">
      <label for="paid-on">Дата оплаты
        <input type="date" id="paid-on" min="2000-01-01" max="2099-12-31" required value="${selected}">
      </label>
      <div id="days" aria-hidden="true"></div>
      <p id="date-message" role="status"></p>
    </div>
    <div id="windows">
      ${batches}
      ${pending}
      <div class="plan-total">Всего по счёту <strong>${money(view.total)}</strong></div>
    </div>
    <p class="disclaimer">Отсчёт со следующего рабочего дня. Суббота и воскресенье пропускаются. Праздники и переносы не учтены. Дата доставки зависит от перевозчика.</p>
  `, false, true)
  const input = document.querySelector('#paid-on')
  const message = document.querySelector('#date-message')
  const strip = document.querySelector('#days')
  const blocks = document.querySelector('#windows')
  function update() {
    const valid = input.validity.valid
    blocks.hidden = !valid
    strip.hidden = !valid
    if (!valid) {
      document.querySelector('.date-summary').textContent = ''
      message.textContent = 'Укажите дату с 01.01.2000 по 31.12.2099.'
      return
    }
    selected = input.value
    const days = calendar(selected, groups)
    strip.innerHTML = days.map(({ date, weekend, group }) => `
      <span class="day ${weekend ? 'rest' : ''} batch-${group}">
        <small>${weekdays[date.getUTCDay()]}</small><b>${date.getUTCDate()}</b>
      </span>`).join('')
    const periods = groups.map((_, index) => windowLabel(days, index))
    document.querySelectorAll('[data-window]').forEach((node, index) => { node.textContent = periods[index] })
    message.textContent = 'Нажмите на период ниже, чтобы увидеть товары.'
    document.querySelector('.date-summary').textContent = periods.join(', ')
  }
  message.insertAdjacentHTML('afterend', '<span class="sr date-summary" aria-live="polite"></span>')
  input.oninput = update
  update()
}
