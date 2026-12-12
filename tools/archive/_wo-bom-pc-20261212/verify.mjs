// 在项目根目录运行，使用本机专用测试账号。只查询并请求本机纸面，不派发打印任务。
import assert from 'node:assert/strict'

const { MES_USER: userName, MES_PASSWORD: password } = process.env
assert.ok(userName && password, 'Set MES_USER and MES_PASSWORD')
const orderNo = 'GD-2026-10-0229'
const root = 'http://127.0.0.1:8090/api/'
const prefix = 'px/woBomSheet/'
let token
async function call(path, body, expected = 200) {
  const res = await fetch(root + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  assert.equal(json.code, expected, path + ' ' + json.message)
  return json.data
}
for (const factory of ['YJ','YJ_TEST']) {
  token = undefined
  const login = await call('auth/login', { userName, password, factory })
  assert.equal(login.user.factory, factory)
  token = login.token
  const { list } = await call(prefix+'lines?orderNo='+orderNo)
  assert.deepEqual(list.map(r=>r.工单行号), factory==='YJ'?[1,2,5]:[5])
  const row = list[0]
  const params = { orderNo, lineNo: row.工单行号, rowId: row.行id }
  const view = (query,code) => call(prefix+'preview?'+new URLSearchParams(query),undefined,code)
  await view({...params,kind:'组装',rowId:-1},400)
  for (const kind of ['组装','混料']) {
    const data = await view({...params,kind})
    if (factory==='YJ_TEST' && kind==='混料') {
      assert.equal(data.可打印,false)
      continue
    }
    assert.equal(data.可打印,true)
    const local = { 工单号:orderNo, 工单行号:row.工单行号, 行id:row.行id, 清单类型:kind,
      子件行id:data.半成品?.子件行id, 目标:'local', 预览标识:data.预览标识 }
    const print = (extra,code) => call(prefix+'print',{...local,...extra},code)
    assert.deepEqual(await print({}),data)
    await print({预览标识:''},400)
    await print({预览标识:'expired'},409)
    await print({目标:'station',预览标识:'expired'},400)
    await print({目标:undefined,预览标识:'expired'},400)
    if (kind==='混料') {
      assert.deepEqual(data.明细.map(r=>r.应配量),['568.56','0.0247'])
      await view({...params,kind,semiId:'-1'},409)
    }
  }
  for (const 类型 of ['WO_ASM_BOM_SHEET','WO_MIX_BOM_SHEET']) {
    await call('px/print/enqueue',{类型},400)
  }
  console.log(factory,'PASS')
}
