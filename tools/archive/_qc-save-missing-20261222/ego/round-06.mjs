const task = await useTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
const MARK = 'EGO-UI-数据结论-20261222'

async function setField(selector, value) {
  const ok = await page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector)
    if (!el) return false
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }, { selector, value })
  console.log('setField', selector, ok)
}

await setField('.rs-topic-input', 'EGO-UI-数据结论保存回读验证')
await setField('.rs-conclusion textarea', MARK)
console.log('before save:', await page.evaluate(() => ({
  topic: document.querySelector('.rs-topic-input')?.value,
  conclusion: document.querySelector('.rs-conclusion textarea')?.value,
  docChip: document.querySelector('.doc-chip')?.textContent || '',
})))
await page.click('text=保存为草稿')
await page.waitForTimeout(3000)
console.log('after save msg:', await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(-500)))
console.log('after save state:', await page.evaluate(() => ({
  topic: document.querySelector('.rs-topic-input')?.value,
  conclusion: document.querySelector('.rs-conclusion textarea')?.value,
  chip: [...document.querySelectorAll('.doc-chip, .docno, .rs-docno-item, .rs-docno-text')].map(e => e.textContent.trim()).slice(0, 5),
})))
await page.reload()
await page.waitForTimeout(4000)
console.log('after reload:', await page.evaluate(() => ({
  route: location.hash,
  topic: document.querySelector('.rs-topic-input')?.value,
  conclusion: document.querySelector('.rs-conclusion textarea')?.value,
  bodyTail: document.body.innerText.replace(/\s+/g, ' ').slice(-300),
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-save-missing-20261222/round-06-after-save.png' })
