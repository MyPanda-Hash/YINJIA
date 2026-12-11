// 部署验收 round-04:重载(清掉误路由留下的 toast)后核对「混料」卡片与脚本异常来源
const task = await taskSpace('deploy-fmtqty-847928707-20261211');
const page = task.page('p1');
await page.reload({ timeout: 30000 });
await page.waitForTimeout(4500);

const info = await page.evaluate(() => {
  const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
  // 错误提示元素(含"脚本异常"的最小节点)
  const errEls = [...document.querySelectorAll('*')]
    .filter((el) => el.children.length === 0 && (el.textContent || '').includes('脚本异常'))
    .map((el) => ({ cls: el.className, txt: (el.textContent || '').trim().slice(0, 160) }));
  const rows = [...document.querySelectorAll('[class*="mp-doc"]')].slice(0, 40)
    .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const mixRows = rows.filter((t) => t.includes('混料'));
  const progress = text.match(/已领\s*[\d.,]+\s*\/\s*[\d.,]+/g) || [];
  return {
    cards: document.querySelectorAll('.mp-card').length,
    rowCount: rows.length,
    mixRowCount: mixRows.length,
    mixSample: mixRows.slice(0, 3),
    progressSample: progress.slice(0, 5),
    emptyDone: text.includes('还没有已完成的单据'),
    errEls: errEls.slice(0, 3),
    textLen: text.length,
  };
});
console.log(JSON.stringify(info, null, 1));
console.log('shot=' + await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_deploy-fmtqty-847928707-20261211/round-04-reload.png', scope: 'full_page' }));
