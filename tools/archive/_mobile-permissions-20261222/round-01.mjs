const task=await createTaskSpace('手机扫码独立授权验证')
const page=task.page('p1')
await page.goto('http://localhost:5173/mobile-perm-check.html')
console.log((await page.snapshot()).slice(-700))
