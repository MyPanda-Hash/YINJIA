// 第 5 轮:后端重启期间可能把会话踢掉了 —— 先看 localStorage 里的令牌还在不在,再试一次
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const ls = await page.evaluate(() => ({
  token: (localStorage.getItem('mes_token') || '').slice(0, 30) + '…',
  tokenLen: (localStorage.getItem('mes_token') || '').length,
  user: (localStorage.getItem('mes_user') || '').slice(0, 120),
  factory: localStorage.getItem('mes_factory'),
}));
console.log('localStorage:', JSON.stringify(ls, null, 2));
await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.waitForTimeout(5000);
const st = await page.evaluate(() => ({
  url: location.href,
  hasRail: !!document.querySelector('.doc-select-rail'),
  sortVisible: !!document.querySelector('.dsr-sort'),
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
}));
console.log(JSON.stringify(st, null, 2));
