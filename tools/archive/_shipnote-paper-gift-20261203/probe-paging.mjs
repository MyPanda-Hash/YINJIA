// 探针:确认 queryFormDataList 的分页语义(page 起始值/是否重叠),以及 totalSize
const BASE = 'http://36.140.66.163:8090'
const login = await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.data.token }
const get = async (page, pageSize) => {
  const res = await fetch(BASE + '/api/px/queryFormDataList', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'SALE_OUT', page, pageSize, keyword: '' }),
  }).then((r) => r.json())
  const list = (res?.data?.list) || []
  return { totalSize: res?.data?.totalSize, n: list.length, first: list[0]?.['单据编号'], last: list.at(-1)?.['单据编号'], nos: list.map((x) => x['单据编号']) }
}
const a = await get(1, 500)
const b = await get(2, 500)
const c = await get(0, 500)
const uniqA = new Set(a.nos).size
console.log(JSON.stringify({
  totalSize: a.totalSize,
  page1: { n: a.n, uniq: uniqA, first: a.first, last: a.last },
  page2: { n: b.n, uniq: new Set(b.nos).size, first: b.first, last: b.last },
  page0: { n: c.n, uniq: new Set(c.nos).size, first: c.first, last: c.last },
  overlap12: a.nos.filter((x) => b.nos.includes(x)).length,
  samePage1And0: JSON.stringify(a.nos) === JSON.stringify(c.nos),
}, null, 2))
