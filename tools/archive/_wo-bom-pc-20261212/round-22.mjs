const task = await useTaskSpace("工单物料表电脑打印验证-20261212")
const page = task.page("p1")
await task.finish({keep:[]})
