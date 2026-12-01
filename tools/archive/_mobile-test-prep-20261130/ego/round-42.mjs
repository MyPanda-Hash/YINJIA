const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

// 在「扫工单」输入框里填一个**还没开过单**的工单行,点「添加」——只到弹框为止,不点生成
const r = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    s.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const input = [...document.querySelectorAll('input')].filter(vis)
    .find((i) => (i.placeholder || '').includes('扫工单码或输入工单号'));
  if (!input) return { ok: false, why: 'no input' };
  setVal(input, 'GD-2026-11-0034#3');
  const add = [...document.querySelectorAll('button')].filter(vis).find((b) => (b.innerText || '').replace(/\s+/g, '') === '添加');
  if (!add) return { ok: false, why: 'no 添加' };
  add.click();
  return { ok: true, typed: input.value };
});
console.log('type+add: ' + JSON.stringify(r));
await page.waitForTimeout(3000);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const dlg = [...document.querySelectorAll('.el-dialog, .el-drawer, .el-message-box')].filter(vis);
  return {
    dialogs: dlg.map((d) => ({
      title: ((d.querySelector('.el-dialog__title, .el-drawer__title, .el-message-box__title') || {}).innerText || '').trim(),
      text: (d.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
      buttons: [...d.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
    })),
    msgs: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim()),
  };
});
console.log(JSON.stringify(state, null, 2));
await page.screenshot({ path: outDir + '/mpc-kindcheck.png' });
