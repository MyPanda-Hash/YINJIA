const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  return [...document.querySelectorAll('.el-select')].map((s, i) => ({
    i,
    text: (s.textContent||'').replace(/\s+/g,' ').trim().slice(0,30),
    ph: s.querySelector('input')?.placeholder || '',
    val: s.querySelector('input')?.value || '',
    visible: s.offsetParent !== null,
  }))
}), null, 2))
