const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
console.log(await page.evaluate(()=>[document.querySelectorAll('.smq-page .el-table__body tr').length,document.querySelectorAll('.smq-page .el-table__body button').length]))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>x.includes('打印二维码')||x.includes('暂无数据')||x.includes('没有符合')).slice(0,4))
