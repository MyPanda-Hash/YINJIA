const NAME = 'mix-job-20261214'
const entry = (await listTaskSpaces()).find(s => s.name === NAME)
const task = !entry ? await createTaskSpace(NAME) : entry.ownership === 'user' ? await claimTaskSpace(NAME)
  : entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(NAME) : await useTaskSpace(NAME)
console.log((await task.tabs()).map(t=>t.label))
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST')
await page.waitForFunction(() => !!document.querySelector('.mr-doc,input[type=password],.mr-side-empty,.mr-empty'), undefined, {timeout:12000})
console.log((await page.snapshot()).slice(-920))
