const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/login', { timeout: 30000 })
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(4000)
const info = await page.evaluate(() => ({
  hash: location.hash,
  text: (document.body.innerText || '').slice(0, 600),
  selects: [...document.querySelectorAll('.el-select')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, val: i.value })).slice(0, 8),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8),
}))
console.log(JSON.stringify(info, null, 1))
