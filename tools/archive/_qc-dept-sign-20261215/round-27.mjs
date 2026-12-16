const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5173/#/panelx/list/QC_JJF', { timeout: 30000 })
await page.waitForFunction(() => [...document.querySelectorAll('.as-side-btn')].some((e) => (e.textContent || '').trim() === '新增'), undefined, { timeout: 12000 })
try { await page.click('text=JJF-2026-12-0001') } catch (e) { console.log('row click: ' + e.message) }
try { await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12, undefined, { timeout: 12000 }) } catch (e) { console.log('inputs wait: ' + e.message) }
const info = await page.evaluate(() => ({
  title: document.title,
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  buttons: [...document.querySelectorAll('.as-side-btn')].map(b => ({ t: (b.textContent || '').trim(), cls: b.className })).filter(x => x.t.includes('保存') || x.t.includes('提交')),
  body: document.body.innerText.slice(-600),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-27.png' })
