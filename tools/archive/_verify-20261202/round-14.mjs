const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const dlg = document.querySelector('.el-dialog')
  const rows = [...(dlg?.querySelectorAll('.el-table__body-wrapper tbody tr') || [])]
  const row = rows.find(tr => {
    const t = [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim())
    return t[0] === 'GD-2026-11-0010' && t[1] === '4'
  })
  if (row) {
    const radio = row.querySelector('input[type="radio"], .el-radio')
    if (radio) radio.click()
    else row.click()
  }
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const dlg = document.querySelector('.el-dialog')
  const btn = [...(dlg?.querySelectorAll('button') || [])].find(b => (b.textContent||'').trim() === '确定')
  if (btn) btn.click()
})
await page.waitForTimeout(3500)
console.log(JSON.stringify(await page.evaluate(() => {
  const pairs = [...document.querySelectorAll('.q-pairs .q-pair')].map(p => ({
    label: (p.querySelector('.q-label')?.textContent || '').trim(),
    value: (p.querySelector('input')?.value ?? (p.querySelector('.as-ref-text')?.textContent || '').trim()),
  }))
  return {
    toast: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
    pairs: pairs.slice(0, 12),
    body: (document.body.textContent || '').replace(/\s+/g,' ').trim().slice(-260),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-14-proc-created.png' })
