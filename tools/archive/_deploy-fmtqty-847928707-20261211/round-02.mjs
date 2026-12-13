// 部署验收 round-02:登录生产 8090 → 生产领料列表 → 切「混料」筛选 / 展开「已完成」,验证不再空白
const task = await taskSpace('deploy-fmtqty-847928707-20261211');
const page = task.page('p1');

// 1) 登录
await page.fill('css=input[placeholder="请输入登录账号"]', 'admin');
await page.fill('css=input[placeholder="请输入登录密码"]', '123456');
await page.click('css=button.el-button--primary');
await page.waitForTimeout(4000);
console.log(JSON.stringify({ afterLoginUrl: await page.url() }));

// 2) 生产领料列表
await page.goto('http://36.140.66.163:8090/#/panelx/list/MOBILE_PICK_LIST', { timeout: 30000 });
await page.waitForTimeout(3500);

const probe = async () => page.evaluate(() => {
  const cards = document.querySelectorAll('.mp-card');
  const rows = document.querySelectorAll('.mp-doc, .mp-doc-row, [class*="mp-doc"]');
  const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
  return {
    cardCount: cards.length,
    docEls: rows.length,
    textLen: text.length,
    head: text.slice(0, 240),
    hasMixProgress: /已领\s*\d/.test(text),
    emptyDone: text.includes('还没有已完成的单据'),
  };
});

console.log('initial=' + JSON.stringify(await probe()));

// 3) 切「混料」筛选(el-radio-button)
const clip = 'css=label.el-radio-button:has-text("混料")';
try {
  await page.click(clip, { label: '切换混料筛选' });
  await page.waitForTimeout(1200);
} catch (e) {
  console.log('mixFilterClickErr=' + e.message);
}
console.log('afterFilter=' + JSON.stringify(await probe()));

// 4) 展开「已完成」
try {
  await page.click('css=.mp-grp-title:has-text("已完成")', { label: '展开已完成分组' });
  await page.waitForTimeout(1200);
} catch (e) {
  console.log('doneGroupClickErr=' + e.message);
}
const after = await probe();
console.log('afterDone=' + JSON.stringify(after));
const shot = await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_deploy-fmtqty-847928707-20261211/round-02-picklist.png' });
console.log('shot=' + shot);
console.log(await page.snapshot());
