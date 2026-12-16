const task = await useTaskSpace('本机8090增量复核-20261216-1403')
const page = task.page('p1')
const readDefaults=async()=>page.evaluate(()=>{
 const group=document.querySelector('.sa-defaults')
 const inputs=group?.querySelectorAll('.el-input-number input') || []
 const bounds=group?.getBoundingClientRect()
 return {path:location.pathname+location.hash.split('?')[0],count:inputs.length, value:inputs[0]?.value, markup:inputs[0]?.outerHTML.slice(0,120),bounds:bounds?.toJSON(),chunk:document.querySelector('script[type=module][src*="assets/index-"]')?.getAttribute('src')}
})
console.log(await readDefaults())
await page.goto("http://127.0.0.1:8090/#/scm/supplierAccount")
await page.waitForFunction(()=>document.querySelector('.sa-defaults') || document.querySelector('input[type=password]'),undefined,{timeout:12000})
console.log((await page.snapshot()).split('\n').filter(x=>/登录|账号|密码|超额|打印日期|spinbutton|登录工厂|系统登录|配置供应商|YINJIA/.test(x)).slice(0,10).join('\n'))
