const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const s = await page.snapshot()
console.log(s.slice(-500))
if (s.includes('text "YINJIA-MES"')) {
  await page.click('text="YINJIA-MES"')
  console.log((await page.snapshot()).slice(-480))
}
