// round-01: 登录(YJ_TEST 测试库) → 采购订单面板 → 打印第一张可打印单的「打印材料码」→ 取弹窗事实
const SPACE = 'pu-label-two-stage-20261202';
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';

const entry = (await listTaskSpaces()).find((s) => s.name === SPACE);
const task = entry ? await taskSpace(entry.id) : await taskSpace(SPACE);
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page));
console.log({ taskSpaceId: task.spaceId, page: page.label });

const sleep = (ms) => page.waitForTimeout(ms);

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await sleep(3000);

// —— 登录态兜底(会话过期就现场登录,登录工厂选 YJ_TEST 测试库) ——
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'));
if (needLogin) {
  console.log('需要登录 ...');
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      s.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const ins = [...document.querySelectorAll('input')];
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin');
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456');
  });
  // 登录工厂下拉:选 YJ_TEST
  await page.evaluate(() => {
    const trig = [...document.querySelectorAll('.el-select')].find((el) => (el.textContent || '').includes('登录工厂') || (el.textContent || '').includes('YINJIA'));
    if (trig) trig.click();
  });
  await sleep(800);
  const picked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')];
    const t = items.find((el) => (el.textContent || '').includes('测试'));
    if (t) { t.click(); return (t.textContent || '').trim(); }
    return '';
  });
  console.log('登录工厂 =', JSON.stringify(picked));
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'));
    if (btn) btn.click();
  });
  await sleep(4000);
  await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
  await sleep(4000);
}

// —— 取列表前几行的单号(供下一轮挑一张有可打量的单) ——
const rows = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-table')].find((el) => el.getBoundingClientRect().height > 100);
  if (!t) return [];
  return [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => ({
    text: [...tr.querySelectorAll('td')].slice(0, 6).map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  }));
});
console.log('列表前几行:', JSON.stringify(rows, null, 2));

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
  await sleep(400);
} catch (e) { console.log('restore skip: ' + e.message); }
await page.screenshot({ path: `${SHOT}/round-01-list.png` });
console.log('screenshot:', `${SHOT}/round-01-list.png`);
