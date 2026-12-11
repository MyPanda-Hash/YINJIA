// 收尾:关闭任务空间(本次只是标签预览截图,不保留页面)
const task = await taskSpace(20);
await task.finish({ keep: [] });
console.log('finished task space 20');
