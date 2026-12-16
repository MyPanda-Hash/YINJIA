const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(v=>/保存设置|立即备份|备份目录|SQLBackup|自动备份未启用/.test(v)).slice(0,10))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.bk-page input')].map(e=>[e.type,e.value,e.checked,e.placeholder,e.disabled]).slice(0,8)))
