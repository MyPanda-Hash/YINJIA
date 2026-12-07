const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')

async function clickText(t) {
  await page.click(`text="${t}"`)
  await page.waitForTimeout(1500)
}

async function confirmIfDialog() {
  const clicked = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.el-dialog button, .el-message-box button')]
    const b = btns.find((x) => /确认|确定/.test((x.textContent || '').trim()) && !/取消/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return ''
  })
  await page.waitForTimeout(3500)
  return clicked
}

await clickText('提交审批')
console.log('submit confirm=' + await confirmIfDialog())
await clickText('审批通过')
console.log('approve confirm=' + await confirmIfDialog())
const out = await page.evaluate(() => ({
  links: [...document.querySelectorAll('.qr-doclinks .qr-doclink-in')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  tail: (document.body.innerText || '').slice(-300),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-18-reapprove.png', fullPage: false })
