import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
export async function verify(task, page, side) {
  const pick = side === 'PICK'
  const code = 'MOBILE_OTHER_' + side
  const expected = {panel: pick ? 'OTHER_OUT' : 'MATERIAL_RET', page:code, action:'提交'}
  const qty = '.mo-scan .mo-qty input'
  await page.snapshot()
  await page.fill(qty, '3')
  await page.press(qty, 'Tab')
  await page.waitForFunction(() => !document.querySelector('.mo-qty .el-button')?.disabled)
  assert.equal(await page.evaluate(() => document.querySelector('.mo-qty input').value), '3')
  await page.snapshot()
  await page.press('loc=role:button[name="加入清单"]', 'Enter')
  await page.waitForFunction(() => document.querySelectorAll('.mo-list .mo-line').length === 1)
  const win = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', { windowId:win.windowId, bounds:{windowState:'normal'} })
  for (const [name, response, alert] of [
    ['403',{code:403,message:'模拟拒绝：无提交权限',data:null},'模拟拒绝：无提交权限'],
    ['empty',{code:200,data:{编号:'  '}},'提交失败']
  ]) {
    await page.snapshot()
    const before = await page.evaluate(({response,code}) => {
      if (window.slipMock?.factory !== 'YJ_TEST' || XMLHttpRequest.name !== 'FixtureXHR'
           || location.hash !== '#/panelx/list/' + code) throw new Error('Invalid test context')
      window.slipMock.replies.push(response)
      return window.slipMock.calls.length
    }, {response,code})
    await page.press('loc=role:button[name="提交"]', 'Enter')
    await page.waitForFunction(({before,alert}) => window.slipMock.calls.length === before + 1
      && document.querySelector('.mo-alert.el-alert--warning')?.textContent.includes(alert), {before,alert})
    const data = await page.evaluate(() => ({
      call:window.slipMock.calls.at(-1), prints:window.slipMock.prints,
      alert:document.querySelector('.mo-alert')?.textContent.trim(),
      rows:document.querySelectorAll('.mo-list .mo-line').length,
      material:document.querySelector('.mo-line .mo-line-meta')?.textContent,
      qty:document.querySelector('.mo-line .mo-line-qty')?.textContent.trim(),
      success:document.querySelectorAll('.mo-alert.el-alert--success,.el-message--success').length,
    }))
    assert.deepEqual(data.call, expected)
    assert.equal(data.rows, 1)
    assert.match(data.material, /TEST-001.*TEST-B1/)
    assert.equal(data.qty, '3 件')
    assert.equal(data.prints, 0)
    assert.equal(data.success, 0)
    assert.equal(data.alert, alert)
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))
    await page.screenshot({path:fileURLToPath(new URL('./' + side + '-' + name + '.png', import.meta.url))})
    console.log('PASS', side, name, data)
  }
}
