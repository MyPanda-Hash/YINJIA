// 部署验收 round-03:正确的路由是 MOBILE_PICK(不是 MOBILE_PICK_LIST)
const task = await taskSpace('deploy-fmtqty-847928707-20261211');
const page = task.page('p1');
await page.goto('http://36.140.66.163:8090/#/panelx/list/MOBILE_PICK', { timeout: 30000 });
await page.waitForTimeout(4000);

const probe = async () => page.evaluate(() => {
  const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
  return {
    cards: document.querySelectorAll('.mp-card').length,
    docEls: document.querySelectorAll('[class*="mp-doc"]').length,
    textLen: text.length,
    head: text.slice(0, 260),
    hasMixProgress: /已领\s*\d/.test(text),
    emptyDone: text.includes('还没有已完成的单据'),
    scriptErr: text.includes('页面脚本异常'),
  };
});
console.log('initial=' + JSON.stringify(await probe()));

try {
  await page.click('css=label.el-radio-button:has-text("混料")', { label: '切换混料筛选' });
  await page.waitForTimeout(1500);
} catch (e) { console.log('filterErr=' + e.message); }
console.log('afterMixFilter=' + JSON.stringify(await probe()));

try {
  await page.click('css=.mp-grp-title:has-text("已完成")', { label: '展开已完成' });
  await page.waitForTimeout(1500);
} catch (e) { console.log('doneErr=' + e.message); }
const after = await probe();
console.log('afterDone=' + JSON.stringify(after));
console.log('shot=' + await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_deploy-fmtqty-847928707-20261211/round-03-picklist.png' }));
console.log(await page.snapshot({ scope: 'full_page' }));
