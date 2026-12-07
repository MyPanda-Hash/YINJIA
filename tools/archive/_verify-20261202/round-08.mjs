const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.q-check')].find(e => (e.textContent || '').includes('让步使用'))
  if (opt) opt.click()
  const ta = [...document.querySelectorAll('textarea')].find(e => (e.placeholder || '').includes('补充说明'))
  if (ta) {
    const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    set.call(ta, '客户同意让步使用，后续加强抽检')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.as-side-btn')].find(b => (b.textContent || '').trim() === '保存为草稿')
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
console.log(JSON.stringify(await page.evaluate(() => ({
  toast: [...document.querySelectorAll('.el-message, .el-message__content')].map(e => (e.textContent||'').trim()).slice(-4),
  checks: [...document.querySelectorAll('.q-check')].map(e => (e.textContent||'').trim()).filter(t => t.includes('让步使用') || t.includes('返工')),
  note: [...document.querySelectorAll('textarea')].find(e => (e.placeholder || '').includes('补充说明'))?.value || '',
  status: (document.body.textContent || '').match(/单据状态[：:\s]*([^\s]{2,6})/)?.[1] || '',
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-08-bhc-saved.png' })
