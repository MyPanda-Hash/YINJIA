const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
const dir = String.raw`C:\SQLBackup\YINJIA-MES`
const target = dir+'\\before-rd-trial-20261216'
const field = '.bk-page input[placeholder^="如 D:"]'
const rowSelector = '.bk-page table.el-table__body tbody tr:first-child'
const guard = async expected => {
  const ok = await page.evaluate(({field,expected})=>location.origin==='http://36.140.66.163:8090'
    && location.hash==='#/sys/backup' && document.body.innerText.replace(/\s/g,'').includes('当前库:HSDZ_MES')
    && !document.body.innerText.includes('HSDZ_MES_TEST')
    && !document.querySelector('.bk-page input[type=checkbox]').checked
    && document.querySelector('.bk-page input[type=number]').value==='14'
    && document.querySelector(field)?.value===expected,{field,expected})
  if(!ok) throw Error('备份设置与现场核对值不一致')
}
const changeDir = async (from,to) => {
  await guard(from)
  await page.fill(field,to)
  await guard(to)
  await page.click('loc=role:button[name="保存设置"]')
  await page.waitForFunction(()=>document.body.innerText.includes('设置已保存'),undefined,{timeout:10000})
  await page.reload()
  await page.waitForFunction(({field,to})=>document.querySelector(field)?.value===to && !!document.querySelector('.bk-page table.el-table__body tbody tr'),{field,to},{timeout:20000})
  await guard(to)
}
const latest = () => page.evaluate(sel=>[...document.querySelector(sel).cells].map(c=>c.innerText),rowSelector)
await guard(dir)
if((await latest())[0]!=='2026-12-08 13:17:12') throw Error('已有更新的备份')
await changeDir(dir,target)
try {
  await page.click('loc=role:button[name="立即备份"]')
  await page.waitForFunction(({rowSelector,target})=>document.querySelector(rowSelector)?.innerText.includes(target),{rowSelector,target},{timeout:100000})
  console.log('backup',await latest())
} finally {
  await changeDir(target,dir)
}
console.log('restored directory',dir,'latest record',await latest())
