/**
 * 生产服务器菜单覆盖:把「不合格品处理单(来料)」(qcTcIn)放进 品质管理 › 质量单据 末尾。
 *
 * 背景:生产库 yj_menu_node 有一份 2026-11-29 的整树快照(220 行),但**没有 qcTcIn 行**
 *   ⇒ 该节点现在按代码基线显示在「来料品质」里(现场截图的位置)。
 *   菜单设计(=覆盖层)本来就是给"不重新打包部署也能改位置"用的 ⇒ 这里整表回写:
 *   原样保留 220 行,只多插一行 qcTcIn(parent=qcDoc, seq=167)。
 *
 * 用法:node server-menu-post.mjs            (只打印将要提交的行,不写库)
 *       node server-menu-post.mjs --apply    (真写)
 */
const BASE = 'http://36.140.66.163:8090'

const apply = process.argv.includes('--apply')

async function login() {
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456' }),
  })
  const j = await r.json()
  if (!j?.data?.token) throw new Error('login failed: ' + JSON.stringify(j).slice(0, 300))
  return j.data.token
}

const token = await login()
const headers = { Authorization: `Bearer ${token}` }

const got = await fetch(`${BASE}/api/sys/menu/nodes`, { headers }).then((r) => r.json())
const rows = got?.data?.nodes || []
console.log(`[读取] 覆盖行 ${rows.length} 行`)

const fs = await import('node:fs/promises')
const dir = 'D:/workspace/yinjia/tools/archive/_menu-qctcin-qcdoc-20261208'
await fs.mkdir(dir, { recursive: true })
const stamp = '20261208'
await fs.writeFile(`${dir}/server-menu-nodes-before-${stamp}.json`, JSON.stringify(rows, null, 2), 'utf8')
console.log(`[备份] ${dir}/server-menu-nodes-before-${stamp}.json`)

const qcDocSeq = Math.max(
  0,
  ...rows
    .filter((r) => r.parentCode === 'qcDoc' && r.menuCode !== 'qcTcIn')
    .map((r) => Number(r.seq) || 0),
)
const payload = rows.map((r) => ({
  menuCode: r.menuCode,
  parentCode: r.parentCode,
  title: r.title,
  seq: r.seq,
  hidden: r.hidden,
  isNew: r.isNew,
  icon: r.icon,
}))
const exists = payload.some((r) => r.menuCode === 'qcTcIn')
if (exists) {
  const hit = payload.find((r) => r.menuCode === 'qcTcIn')
  hit.parentCode = 'qcDoc'
  hit.title = '不合格品处理单(来料)'
  hit.seq = qcDocSeq + 1
  console.log('[改] 已有 qcTcIn 行,就地改 parent=qcDoc')
} else {
  payload.push({
    menuCode: 'qcTcIn',
    parentCode: 'qcDoc',
    title: '不合格品处理单(来料)',
    seq: qcDocSeq + 1,
    hidden: false,
    isNew: false,
    icon: 'DocumentAdd',
  })
  console.log(`[加] 插入 qcTcIn(parent=qcDoc, seq=${qcDocSeq + 1});qcDoc 现有最大 seq=${qcDocSeq}`)
}

// 2026-11-29 那份快照漏了 qcNcdpFin ⇒ 它靠基线顺序掉到组末、把来料单顶成"倒数第二"。
// 补一行(seq 同「不合格品处理单(制程)」,靠基线顺序排在它后面)⇒ 成品回到制程与自制物料之间,
// 来料单成为真正的最后一行(与用户截图箭头一致)。
if (!payload.some((r) => r.menuCode === 'qcNcdpFin')) {
  const ncdp = payload.find((r) => r.menuCode === 'qcNcdp')
  if (ncdp) {
    payload.push({
      menuCode: 'qcNcdpFin',
      parentCode: 'qcDoc',
      title: '不合格品处理单(成品)',
      seq: ncdp.seq,
      hidden: false,
      isNew: false,
      icon: 'Box',
    })
    console.log(`[补] 补 qcNcdpFin(parent=qcDoc, seq=${ncdp.seq} —— 与制程同 seq,基线顺序排在它之后)`)
  }
}
console.log(`[提交] 共 ${payload.length} 行`)

if (!apply) {
  console.log('[dry-run] 未写库;加 --apply 才提交')
  process.exit(0)
}

const post = await fetch(`${BASE}/api/sys/menu/nodes`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
})
const pj = await post.json()
console.log('[写库] ' + JSON.stringify(pj))

const after = await fetch(`${BASE}/api/sys/menu/nodes`, { headers }).then((r) => r.json())
const rows2 = after?.data?.nodes || []
const hit = rows2.find((r) => r.menuCode === 'qcTcIn')
console.log(`[复核] 行数 ${rows2.length};qcTcIn = ${hit ? JSON.stringify({ parent: hit.parentCode, title: hit.title, seq: hit.seq }) : '缺失'}`)
await fs.writeFile(`${dir}/server-menu-nodes-after-${stamp}.json`, JSON.stringify(rows2, null, 2), 'utf8')
