const task = await createTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/RD_FILTER_EFF', { timeout: 30000 })
await page.waitForFunction(() => document.body.innerText.includes('YINJIA') || document.querySelector('input[type=password]'), undefined, { timeout: 14000 }).catch(() => {})
console.log(await page.evaluate(() => ({
  route: location.hash,
  factory: JSON.parse(localStorage.getItem('mes_factory') || '{}')?.code,
  user: JSON.parse(localStorage.getItem('mes_user') || '{}')?.userName,
  factoryUser: JSON.parse(localStorage.getItem('mes_user') || '{}')?.factory,
  buttons: [...document.querySelectorAll('button')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 20),
})))
console.log((await page.snapshot()).split('\n').filter(l => /YINJIA|测试库|工厂|账号|密码|登录|保存|数据结论/.test(l)).slice(0, 25).join('\n'))
