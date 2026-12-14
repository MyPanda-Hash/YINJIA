const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(r=>r.includes('新增')||r.includes('为草稿')||r.includes('单据')||r.includes('测试库')||r.includes('开发样品')||r.includes('登录')).slice(-22))
console.log(await page.evaluate(()=>[document.querySelectorAll('.sg-table').length,document.querySelectorAll('.sg-td textarea').length,document.querySelector('.el-message')?.innerText,document.body.innerText.slice(-340)]))
