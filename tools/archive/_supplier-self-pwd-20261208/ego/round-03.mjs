const task = await taskSpace('supplier-password-ui-20261208')
const page = task.page('p1')

// 打开右上角账号下拉
await page.click('.psb-user')
await page.waitForTimeout(700)
const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item')]
  .map((i) => (i.textContent || '').replace(/\s+/g, ' ').trim()))
console.log('dropdown items: ' + JSON.stringify(items))
const s1 = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r03-dropdown.png' })

// 点「修改密码」
await page.click('text=修改密码')
await page.waitForTimeout(900)
const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('修改密码'))
  return {
    open: !!d,
    title: d ? (d.querySelector('.el-dialog__title')?.textContent || '').trim() : '',
    placeholders: d ? [...d.querySelectorAll('input')].map((i) => i.placeholder) : [],
    buttons: d ? [...d.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean) : [],
  }
})
console.log('dialog: ' + JSON.stringify(dlg))
const s2 = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r03-dialog.png' })
console.log(JSON.stringify({ dropdownShot: s1, dialogShot: s2 }))
