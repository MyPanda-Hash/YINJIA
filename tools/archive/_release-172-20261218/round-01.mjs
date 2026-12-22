const task = await createTaskSpace('mix-release-20261218-1308')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/?release=e1d3b53b7e', {timeout:30000})
await page.waitForFunction(() => !!document.querySelector('#app')?.innerText?.trim(), undefined, {timeout:25000})
await page.waitForTimeout(1500)
const state = await page.evaluate(() => ({
    entry: [...document.scripts].map(s => s.getAttribute('src')).find(p => p?.includes('assets/index-')),
    login: document.querySelectorAll('input[type=password]').length,
    blank: [...document.querySelectorAll('input:not([readonly])')].every(el => !el.value),
    rendered: !!document.querySelector('#app')?.innerText.trim()
}))
console.log(state)
if (!state.rendered || !state.entry?.endsWith('index-CM-HRfDZ.js')) throw Error('entry')
if (state.login === 1 && state.blank) {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    await task.cdp('Browser.setWindowBounds', {windowId: w.windowId, bounds: {windowState: 'normal'}})
    await page.waitForTimeout(500)
    await page.screenshot({path: new URL('public-login.png', import.meta.url).pathname.substring(1)})
}
