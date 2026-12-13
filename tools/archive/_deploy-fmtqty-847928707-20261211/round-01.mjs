// 部署验收 round-01:打开生产 8090 登录页,确认可访问并取快照(不填不点)
const task = await taskSpace('deploy-fmtqty-847928707-20261211');
const page = task.page('p1');
await page.goto('http://36.140.66.163:8090/', { timeout: 30000 });
await page.waitForTimeout(2500);
console.log(JSON.stringify({ url: await page.url(), title: await page.title() }));
const shot = await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_deploy-fmtqty-847928707-20261211/round-01-login.png' });
console.log('shot=' + shot);
console.log(await page.snapshot());
