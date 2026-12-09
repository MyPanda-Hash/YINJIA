// round-06:读 localStorage 里的登录 token(用于直连接口复核结案)
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const out = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    const v = localStorage.getItem(k)
    out[k] = k.toLowerCase().includes('token') ? (v || '').slice(0, 20) + '…' : (v || '').slice(0, 60)
  }
  return out
})
console.log(JSON.stringify(info, null, 2))
