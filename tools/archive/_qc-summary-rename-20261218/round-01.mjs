const name = 'qc-standards-menu-20261217'
const entry = (await listTaskSpaces()).find(s=>s.name===name)
const task = entry ? await useTaskSpace(name) : await createTaskSpace(name)
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REQ', {timeout:30000})
await page.waitForFunction(()=>document.querySelector('.leftnav, input[type="password"]'))
console.log((await page.snapshot()).split('\n').filter(s=>/工厂|登录|密码|账号|进入系统|品质管理|测试库|切换语言|用户名/.test(s)).slice(0,16))
