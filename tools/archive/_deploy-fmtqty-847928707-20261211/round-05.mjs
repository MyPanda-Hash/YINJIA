// 部署验收 round-05:展开已完成 + 收集全部卡片文案 + 定位可见的「页面脚本异常」提示
const task = await taskSpace('deploy-fmtqty-847928707-20261211');
const page = task.page('p1');
await page.reload({ timeout: 30000 });
await page.waitForTimeout(4500);

// 展开「已完成」(若存在)
try {
  await page.click('css=.mp-grp-title:has-text("已完成")', { label: '展开已完成分组' });
  await page.waitForTimeout(1500);
} catch (e) { console.log('doneClick=' + e.message); }

// 也展开「未完成」确保全部渲染
try {
  await page.click('css=.mp-grp-title:has-text("未完成")', { label: '展开未完成分组' });
  await page.waitForTimeout(1200);
} catch (e) { console.log('openClick=' + e.message); }

const info = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('[class*="mp-doc"]')]
    .filter((el) => el.children.length >= 0)
    .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 3);
  const mix = rows.filter((t) => t.includes('混料'));
  const errNodes = [...document.querySelectorAll('div,span,p')]
    .filter((el) => el.children.length === 0 && (el.textContent || '').includes('页面脚本异常'))
    .map((el) => ({ cls: String(el.className).slice(0, 60), txt: (el.textContent || '').trim().slice(0, 200) }));
  const body = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
  return {
    rowCount: rows.length,
    mixRowCount: mix.length,
    mixSample: mix.slice(0, 5),
    anyRowSample: rows.slice(0, 3),
    errNodes: errNodes.slice(0, 3),
    bodyHasScriptErr: body.includes('页面脚本异常'),
    bodyHas400: body.includes('status code 400'),
    bodyLen: body.length,
  };
});
console.log(JSON.stringify(info, null, 1));
console.log('shot=' + await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_deploy-fmtqty-847928707-20261211/round-05-full.png', fullPage: true }));
