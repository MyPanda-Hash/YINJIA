// round-15: 试着截一张弹窗图(失败就算了),然后关掉弹窗收尾
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
await sleep(500);

// 只截弹窗区域(整页太重,CDP 15s 超时)
const box = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('打印材料码') && el.getBoundingClientRect().height > 0);
  if (!d) return null;
  const b = d.getBoundingClientRect();
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
});
console.log('弹窗区域:', JSON.stringify(box));

if (box) {
  try {
    const png = await page.cdp('Page.captureScreenshot', {
      format: 'png',
      clip: { ...box, scale: 1 },
      captureBeyondViewport: false,
    });
    const fs = await import('node:fs/promises');
    await fs.writeFile(`${SHOT}/round-15-dialog.png`, Buffer.from(png.data, 'base64'));
    console.log('截图 OK:', `${SHOT}/round-15-dialog.png`);
  } catch (e) {
    console.log('截图失败(已接受):', e.message.split('\n')[0]);
  }
}

// 关掉弹窗(取消),把浏览器还给用户原样
const closed = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('打印材料码') && el.getBoundingClientRect().height > 0);
  if (!d) return 'no dialog';
  const btn = [...d.querySelectorAll('.el-dialog__footer button')].find((b) => /取消|关闭/.test(b.textContent || ''));
  if (btn) { btn.click(); return 'clicked 取消'; }
  const x = d.querySelector('.el-dialog__headerbtn');
  if (x) { x.click(); return 'clicked ×'; }
  return 'no close btn';
});
console.log('关闭弹窗:', closed);
await sleep(800);
const left = await page.evaluate(() => [...document.querySelectorAll('.el-dialog')].filter((d) => d.getBoundingClientRect().height > 0).length);
console.log('残留可见弹窗数:', left);
