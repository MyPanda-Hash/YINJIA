// round-06: 查询弹窗里按标签文本找「单据编号」→ 填号 → 查询(更宽的匹配:标签节点 + 相邻 input)
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

// 打开查询弹窗
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.tools button')].find((b) => (b.textContent || '').includes('查询'));
  if (btn) btn.click();
});
await sleep(1800);

const filled = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('单据编号') && el.getBoundingClientRect().height > 0);
  if (!dlg) return 'no dialog';
  // 找文本恰为「单据编号」的叶子节点,再往上/往后找 input
  const leaf = [...dlg.querySelectorAll('*')]
    .filter((el) => el.children.length === 0 && (el.textContent || '').trim().replace(/[:：]$/, '') === '单据编号');
  for (const node of leaf) {
    let box = node.parentElement
    for (let i = 0; i < 4 && box; i++) {
      const inp = box.querySelector('input')
      if (inp) {
        const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
        set.call(inp, 'YJ-20261105-01')
        inp.dispatchEvent(new Event('input', { bubbles: true }))
        inp.dispatchEvent(new Event('change', { bubbles: true }))
        return { ok: true, cls: box.className, value: inp.value }
      }
      box = box.parentElement
    }
  }
  return 'no input near label'
});
console.log('填单据编号:', JSON.stringify(filled));
await sleep(500);

const submitted = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && (el.textContent || '').includes('查询'));
  if (!dlg) return false;
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询');
  if (!btn) return false;
  btn.click();
  return true;
});
console.log('提交查询:', submitted);
await sleep(4500);
console.log('查询后单据:', await page.evaluate(() => (document.body.innerText.match(/单据：\S+/) || [''])[0]));
console.log('每页:', await page.evaluate(() => (document.body.innerText.match(/第\s*\d+\/\d+\s*张/) || [''])[0]));
