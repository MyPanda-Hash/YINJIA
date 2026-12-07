const SPACE_ID = null
const entry = SPACE_ID === null ? undefined : (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = !entry
  ? await taskSpace('qc-ship-required-20261208')
  : entry.ownership === 'user'
    ? await claimTaskSpace(SPACE_ID)
    : entry.ownership === 'agentDelegatedToUser'
      ? await takeOverTaskSpace(SPACE_ID)
      : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
await page.goto('http://localhost:5173/#/panelx/list/QC_PROC_INSP', { timeout: 30000 })
await page.waitForTimeout(3500)
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  hasLogin: !!document.querySelector('.login-page, .login-box, input[placeholder*="账号"]'),
  text: (document.body.innerText || '').slice(0, 1200),
}))
console.log(JSON.stringify({ taskSpaceId: task.spaceId, page: page.label, info }, null, 2))
console.log(await page.snapshot())
