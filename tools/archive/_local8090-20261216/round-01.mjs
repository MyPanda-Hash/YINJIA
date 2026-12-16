const task = await createTaskSpace('本机8090增量复核-20261216-1403')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/scm/supplierAccount')
console.log((await page.snapshot()).split('\n').filter(x=>/登录|账号|密码|超额|打印日期|spinbutton|登录工厂|系统登录|配置供应商|YINJIA/.test(x)).slice(0,12).join('\n'))
