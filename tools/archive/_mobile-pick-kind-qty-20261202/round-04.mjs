/**
 * round-04.mjs — 探针:登录页的「登录工厂」下拉到底是哪个元素(2026-12-02)
 * 只读:打印所有 el-select 的位置/占位文案,以及下拉选项。
 */
const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')

// 先退出登录,回到登录页
await page.goto('http://localhost:5173/?mobile=0#/logout', { timeout: 40000 })
await page.waitForTimeout(1500)
await page.goto('http://localhost:5173/?mobile=0#/login', { timeout: 40000 })
await page.waitForTimeout(3000)

const selects = await page.evaluate(() => [...document.querySelectorAll('.el-select')].map((s, i) => ({
  i,
  cls: s.className,
  text: (s.textContent || '').replace(/\s+/g, ' ').trim(),
  inForm: !!s.closest('.el-form'),
  placeholder: (s.querySelector('.el-select__placeholder')?.textContent || '').trim(),
})))
console.log('=== selects ===')
console.log(JSON.stringify(selects, null, 2))

// 点第一个在 form 里的 select,看选项
await page.evaluate(() => {
  const s = [...document.querySelectorAll('.el-select')].find((x) => x.closest('.el-form')) || document.querySelector('.el-select')
  if (s) s.click()
})
await page.waitForTimeout(900)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((o) => (o.textContent || '').replace(/\s+/g, ' ').trim()))
console.log('=== options ===')
console.log(JSON.stringify(opts, null, 2))
await task.finish({ keep: [] })
