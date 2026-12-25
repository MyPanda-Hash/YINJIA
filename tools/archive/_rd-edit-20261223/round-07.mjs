const task = await useTaskSpace('pick-main-material-20261104-rd-edit-1223')
const page = task.page('p1')
const base='http://127.0.0.1:15173/'
const other=await task.newPage()
for(const [p,code] of [[page,'RD_PROD_INFO'],[other,'RD_APPROVAL']])await p.goto(base+'#/panelx/list/'+code)
console.log(await task.pages().then(list=>list.map(x=>x.label)))
