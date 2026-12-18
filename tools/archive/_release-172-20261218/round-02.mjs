const task = await useTaskSpace('mix-release-20261218-1308')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId: w.windowId, bounds: {windowState: 'normal'}})
// 只在截图时遮挡可能经浏览器自动填充的表单内容。
await page.evaluate(() => {
    if (document.querySelectorAll('input[type=password]').length !== 1) throw Error('login required')
    const mask = document.createElement('style')
    mask.id = 'release-privacy'
    mask.textContent = 'input, textarea {visibility:hidden!important}'
    document.head.appendChild(mask)
})
try {
    await page.waitForTimeout(500)
    await page.screenshot({path: new URL('login-masked.png', import.meta.url).pathname.substring(1)})
} finally {
    await page.evaluate(() => document.getElementById('release-privacy')?.remove())
}
