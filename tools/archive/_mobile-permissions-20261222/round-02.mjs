const task=await useTaskSpace('手机扫码独立授权验证')
const page=task.page('p1')
await page.click('text=权限测试')
console.log((await page.snapshot()).slice(-680))
