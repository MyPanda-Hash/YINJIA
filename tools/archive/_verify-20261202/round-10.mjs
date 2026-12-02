const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-dialog button, .el-message-box button')].find(b => (b.textContent || '').trim() === '确认提交审批')
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
console.log(JSON.stringify(await page.evaluate(() => {
  const sec = [...document.querySelectorAll('.q-section')].find(s => (s.textContent || '').includes('不合格品处理意见'))
  return {
    toast: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
    sectionText: sec ? (sec.textContent || '').replace(/\s+/g, ' ').trim() : '',
    checks: sec ? [...sec.querySelectorAll('.q-check')].map(e => (e.textContent||'').trim()) : [],
    notes: sec ? [...sec.querySelectorAll('textarea')].map(e => e.value) : [],
    status: (document.body.textContent || '').match(/审批中|已审核|草稿/g)?.slice(0,3) || [],
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-10-bhc-submitted.png' })
