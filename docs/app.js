import { scenarios, stages, validateOrder, snapshot, describe, tableView, money, shipping, csv } from './order.js'
import { icon } from './icons.js'
import { openPlanner } from './planner.js'

const $ = selector => document.querySelector(selector)
const all = selector => document.querySelectorAll(selector)
const dialog = $('dialog')
const query = $('#query')
const picker = $('#switch')
const menu = $('#scenarios')
let order, view, timer
let filter = 'all'

function notify(message) {
  clearTimeout(timer)
  $('#toast').textContent = message
  timer = setTimeout(() => { $('#toast').textContent = '' }, 2800)
}

// Escape text from the static order before inserting it into HTML templates.
function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function openDialog(title, content, wide = false, planner = false) {
  $('#dialog-title').textContent = title
  $('#dialog-body').innerHTML = content
  dialog.classList.toggle('wide', wide)
  dialog.classList.toggle('planner', planner)
  dialog.showModal()
  dialog.scrollTop = 0
}

function showPayer() {
  const { name, inn, kpp, address, email, note } = order.payer
  const data = [['Плательщик', name], ['ИНН', inn], ['КПП', kpp], ['Адрес', address], ['Электронная почта', email]]
  const lines = data.map(([key, value]) => `<dt>${key}</dt><dd>${escape(value)}</dd>`).join('')
  openDialog('Реквизиты покупателя', `
    <dl>${lines}</dl>
    <p class="notice">${escape(note)}</p>
    <button class="primary" data-copy="payer">${icon('copy')}Скопировать реквизиты</button>`)
}

function fileLink() {
  return `<a class="primary" href="./materials/invoice-demo.pdf" download="invoice-demo.pdf">
    ${icon('download')}Скачать счёт<span class="pdf">PDF</span></a>`
}

function previewInvoice() {
  // The PDF is a fixed historical document, even in simulated paid states.
  const extra = view.payment === 'paid' ? ' В документе указан статус на момент выставления.' : ''
  openDialog('Счёт № ' + order.invoice.number, `
    <p class="notice">${escape(order.invoice.note)}${extra}</p>
    <button class="document-zoom" aria-pressed="false" aria-controls="invoice-page">${icon('search')}<span>Увеличить</span></button>
    <div class="document" id="invoice-page" tabindex="0" role="region" aria-label="Предпросмотр счёта"><img src="./assets/invoice.webp" width="1174" height="1660" alt="Учебный счёт на 9 позиций. Полный документ доступен по ссылке ниже."></div>
    <div class="dialog-actions"><a class="link" href="./materials/invoice-demo.pdf" target="_blank" rel="noopener">Открыть в новой вкладке</a>${fileLink()}</div>`, true)
  const zoom = $('.document-zoom')
  zoom.onclick = () => {
    const large = $('#invoice-page').classList.toggle('enlarged')
    zoom.setAttribute('aria-pressed', String(large))
    zoom.querySelector('span').textContent = large ? 'По ширине' : 'Увеличить'
  }
}

function approve() {
  const lines = view.items.filter(item => item.status === 'matched').map(item => `
    <li><span>${escape(item.supplierName)}<small>${item.quantity} ${escape(item.unit)} × ${money(item.unitPriceKopecks)}</small></span>
    <strong>${money(item.lineTotalKopecks)}</strong></li>`).join('')
  openDialog('Согласовать предложение?', `
    <p>В заказ войдут ${view.counts.matched} позиций на ${money(view.total)}. Тройник DN160/110 45° останется в подборе и не попадёт в этот счёт.</p>
    <details class="review-lines">
      <summary>Проверить состав счёта ${icon('down')}</summary>
      <ul>${lines}</ul>
    </details>
    <p class="notice">Это демонстрация. Данные никуда не отправляются, оплата не требуется.</p>
    <div class="dialog-actions"><button class="control" id="cancel">Отмена</button><button class="primary" id="confirm">Согласовать</button></div>`)
  $('#cancel').onclick = () => dialog.close()
  $('#confirm').onclick = () => {
    dialog.close()
    changeScenario('approved')
    notify('Предложение согласовано в демо')
  }
}

function renderStatus() {
  const [headline, explanation] = describe(view)
  const finished = view.id === 'shipped'
  const next = stages[view.step + 1]
  $('#toggle-steps span').textContent = next ? `Далее · ${next.toLowerCase()}` : 'Все этапы пройдены'
  const done = finished || view.id === 'approved'
  const linked = escape(explanation).replace('тройника DN160/110',
    '<button class="jump-pending" aria-label="Показать тройник DN160/110 в подборе">тройника DN160/110</button>')
  const symbol = done ? 'check' : view.id === 'packing' ? 'box' : 'progress'
  $('#status-info').innerHTML = `
    <div class="eyebrow">${icon(symbol)}${view.label}</div>
    <h2>${headline}</h2><p>${linked}</p>
    ${view.id === 'review' ? '<button id="approve" aria-haspopup="dialog" class="primary">Согласовать предложение</button>' : ''}`
  if ($('#approve')) $('#approve').onclick = approve
  if ($('.jump-pending')) $('.jump-pending').onclick = showPending
  $('#progress').innerHTML = stages.map((name, index) => {
    const completed = index < view.step || (index === view.step && done)
    const current = index === view.step
    const state = completed ? 'done' : current ? 'active' : ''
    const label = completed ? 'Завершено' : current ? 'Сейчас' : 'Далее'
    return `<li class="${state}" ${current ? 'aria-current="step"' : ''}>
      <span class="pin">${completed ? icon('check') : ''}</span>
      <span><span class="sr">${label}. </span>${name}</span></li>`
  }).join('')
}

function renderInvoice() {
  const paid = view.payment === 'paid'
  if (view.total === null) {
    $('#invoice').innerHTML = `
      <div class="bill-title">Счёт по заявке</div>
      <h2>Ещё не выставлен</h2>
      <p>Стоимость и документ появятся после подбора товаров. Оплата пока не требуется.</p>`
    return
  }
  const message = view.id === 'matching'
    ? `За ${view.counts.matched} позиций. Когда подберём тройник, сумма заявки может измениться.`
    : `За ${view.counts.matched} позиций. Тройник DN160/110 в этот счёт не входит.`
  $('#invoice').innerHTML = `
    <div class="bill-title"><span>Счёт № ${escape(order.invoice.number)}</span>
      <span class="badge ${paid ? 'paid' : ''}">${icon(paid ? 'check' : 'clock')}${paid ? 'Оплачен' : 'Не оплачен'}</span>
    </div>
    <strong class="price">${money(view.total)}</strong><p>${message}</p>
    <div class="bill-actions">${fileLink()}
      <button class="control" id="preview" aria-label="Посмотреть счёт" title="Посмотреть счёт" aria-haspopup="dialog">${icon('eye')}</button>
    </div>
    <div class="note">${icon('info')}${paid ? 'Исходный учебный счёт на дату выдачи' : 'Учебный счёт, не для оплаты'}</div>`
  $('#preview').onclick = previewInvoice
}

function row(item) {
  const pending = item.status === 'pending'
  const quantity = `${item.quantity} ${escape(item.unit)}`
  const picture = pending ? icon('box') : `<span class="product-art image-${Number(item.id)}"></span>`
  const request = `<th scope="row"><div class="request">
    <span class="thumb" aria-hidden="true">${picture}</span>
    <span><small class="mobile">Ваша заявка</small>${escape(item.clientName)}</span>
  </div></th>`
  if (pending) {
    return `<tr class="pending">${request}
      <td><span class="waiting">${icon('clock')}Ожидает подбора</span></td>
      <td class="num qty"><span class="mobile">Количество</span>${quantity}</td>
      <td colspan="3" class="unknown">Цена и срок пока неизвестны. В сумму не входит.</td></tr>`
  }
  const eta = shipping(item, view.id === 'shipped')
    .replace(/(\d+)-(\d+)/, '$1–$2').replace(/рабочих (дня|дней)/, 'раб. $1')
  const [timing, after] = eta.split(' после ')
  return `<tr>${request}
    <td class="offer"><small class="mobile">Предложение поставщика</small>${escape(item.supplierName)}
      <small class="sku">Арт. ${escape(item.supplierSku)}</small></td>
    <td class="num qty"><span class="mobile">Количество</span>${quantity}</td>
    <td class="num"><span class="mobile">Цена за ед.</span>${money(item.unitPriceKopecks)}</td>
    <td class="num line-sum"><span class="mobile">Сумма</span>${money(item.lineTotalKopecks)}</td>
    <td class="shipping"><span class="mobile">Отгрузка</span><div class="${view.id === 'shipped' ? 'sent' : ''}">${icon(view.id === 'shipped' ? 'check' : 'truck')}
      <span>${escape(timing)}${after ? `<small>после ${escape(after)}</small>` : ''}</span></div></td></tr>`
}

function renderTable() {
  const { visible: items, counts, subtotal } = tableView(view.items, filter, query.value)
  all('[data-filter]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter))
    button.querySelector('span').textContent = counts[button.dataset.filter]
  })
  $('tbody').innerHTML = items.map(row).join('')
  $('table').hidden = !items.length
  $('.empty').hidden = !!items.length
  $('#found').textContent = `Показано ${items.length} из ${view.items.length} позиций`
  const filtered = filter !== 'all' || query.value.trim() !== ''
  $('.results').hidden = !filtered || !items.length
  const sum = subtotal === null ? 'Нет оценённых позиций' : 'Сумма по фильтру ' + money(subtotal)
  $('#result-text').textContent = `Найдено ${items.length} из ${view.counts.all} · ${sum}`
  $('#export').disabled = !items.length
  $('.subtotal').innerHTML = `
    <span>Показано ${items.length} из ${view.counts.all} позиций</span>
    ${view.total === null ? 'Сумма уточняется' : `<span>Всего по счёту <b>${money(view.total)}</b></span>`}`
}

// Keep the buyer's search local to this history entry, out of shared links.
function rememberTable() {
  history.replaceState({ filter, search: query.value }, '')
}

function updateTable() {
  renderTable()
  rememberTable()
}

function showPending() {
  filter = 'pending'
  query.value = ''
  if (history.state?.filter !== filter || history.state?.search || location.hash !== '#items') {
    history.pushState({ filter, search: '' }, '', '#items')
  }
  renderTable()
  $('[data-filter="pending"]').focus({ preventScroll: true })
  $('#items').scrollIntoView({ block: 'start' })
}

function clearTable() {
  filter = 'all'
  query.value = ''
  updateTable()
  query.focus({ preventScroll: true })
}

function toggleMenu(open) {
  menu.hidden = !open
  picker.setAttribute('aria-expanded', String(open))
}

function changeScenario(id, updateUrl = true) {
  if (updateUrl && view?.id === id) {
    toggleMenu(false)
    picker.focus({ preventScroll: true })
    return
  }
  view = snapshot(order, id)
  if (updateUrl) {
    const url = new URL(location.href)
    url.hash = ''
    if (view.id === 'matching') url.searchParams.delete('demo')
    else url.searchParams.set('demo', view.id)
    history.pushState({ filter: 'all', search: '' }, '', url)
    picker.focus({ preventScroll: true })
  }
  toggleMenu(false)
  all('[data-id]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === view.id)))
  all('.plan').forEach(button => {
    button.hidden = view.total === null || view.id === 'shipped'
  })
  renderStatus()
  renderInvoice()
  filter = history.state?.filter ?? 'all'
  query.value = history.state?.search ?? ''
  renderTable()
}

function readScenario() {
  if (dialog.open) dialog.close()
  changeScenario(new URLSearchParams(location.search).get('demo'), false)
}

async function copy(key) {
  const p = order.payer
  const text = key === 'number' ? order.number : `${p.name}\nИНН ${p.inn}\nКПП ${p.kpp}\n${p.address}\n${p.email}`
  try {
    await navigator.clipboard.writeText(text)
    if (dialog.open) dialog.close()
    notify(key === 'number' ? 'Номер заявки скопирован' : 'Реквизиты скопированы')
  } catch {
    window.prompt('Скопируйте вручную', text)
  }
}

function exportTable() {
  const { visible } = tableView(view.items, filter, query.value)
  const content = csv(visible, view.id === 'shipped')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'order-' + order.number + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function listen() {
  const steps = $('#toggle-steps')
  steps.onclick = () => steps.setAttribute('aria-expanded', String(steps.getAttribute('aria-expanded') !== 'true'))
  picker.onclick = () => toggleMenu(menu.hidden)
  document.addEventListener('click', event => {
    if (!event.target.closest('.demo')) toggleMenu(false)
    const button = event.target.closest('[data-copy]')
    if (button) copy(button.dataset.copy)
  })
  $('.demo').addEventListener('focusout', e => {
    if (e.relatedTarget && !$('.demo').contains(e.relatedTarget)) toggleMenu(false)
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) {
      toggleMenu(false)
      picker.focus()
    }
  })
  all('[data-id]').forEach(button => button.onclick = () => changeScenario(button.dataset.id))
  all('[data-filter]').forEach(button => button.onclick = () => {
    filter = button.dataset.filter
    updateTable()
  })
  query.oninput = updateTable
  $('#reset').onclick = clearTable
  $('#clear-all').onclick = clearTable
  all('.plan').forEach(button => button.onclick = () => openPlanner(view, openDialog, escape))
  $('#details').onclick = showPayer
  $('#close').onclick = () => dialog.close()
  dialog.onclick = event => { if (event.target === dialog) dialog.close() }
  $('#print').onclick = () => window.print()
  $('.skip').onclick = event => {
    event.preventDefault()
    $('#items').focus()
  }
  $('#export').onclick = exportTable
  // Print the complete application without losing the interactive filters.
  window.addEventListener('beforeprint', () => {
    $('table').hidden = false
    $('tbody').innerHTML = view.items.map(row).join('')
  })
  window.addEventListener('afterprint', renderTable)
  window.addEventListener('popstate', readScenario)
}

async function init() {
  const response = await fetch('./materials/order.json')
  if (!response.ok) throw new Error('Order unavailable')
  order = await response.json()
  validateOrder(order)
  document.title = `Заявка № ${order.number} | Гектор`
  $('h1').textContent = `Заявка № ${order.number}`
  $('#payer-name').textContent = order.payer.name
  all('[data-icon]').forEach(node => node.outerHTML = icon(node.dataset.icon))
  $('#choices').innerHTML = scenarios.map(s => `<button data-id="${s.id}">
    ${s.label}${s.id === 'matching' ? '<small>Исходный</small>' : ''}${icon('check')}</button>`).join('')
  readScenario()
  listen()
  $('#loading').hidden = true
  $('main').hidden = false
  $('.demo').hidden = false
}

init().catch(error => {
  console.error(error)
  $('#loading').innerHTML = 'Не удалось загрузить заявку. <button class="link">Повторить</button>'
  $('#loading button').onclick = () => location.reload()
})
