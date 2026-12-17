const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { console.log('restore skip: ' + e.message); }
await page.waitForTimeout(500);
const shot = await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-unified-batch-20261217/merge-unified-batch.png' });
const info = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('合单生单'));
  const r = dlg?.getBoundingClientRect();
  return { rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, viewport: { w: innerWidth, h: innerHeight } };
});
console.log(JSON.stringify({ shot, ...info }, null, 2));
