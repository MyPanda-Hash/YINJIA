const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => { try { localStorage.clear() } catch (e) {} })
await page.goto('http://127.0.0.1:8091/?_r=' + Date.now() + '#/login', { timeout: 30000 })
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ type: i.type, ph: i.placeholder, val: i.value })),
  selects: [...document.querySelectorAll('select')].map((s) => ({ html: s.outerHTML.slice(0, 300), value: s.value })),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean),
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-16.png' })
