const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const pair = [...document.querySelectorAll('.q-pairs .q-pair')].find(p => (p.querySelector('.q-label')?.textContent||'').trim() === '客户名称')
  return {
    html: pair?.outerHTML?.slice(0, 700),
    refText: pair?.querySelector('.as-ref-text')?.textContent,
    inputVal: pair?.querySelector('input')?.value,
    doc: [...document.querySelectorAll('.rsp-docno, .rs-docno-static, .rs-docno-input')].map(e => (e.textContent||'').trim() || e.value).filter(Boolean).slice(0,5),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-37-bhc2-cust.png' })
