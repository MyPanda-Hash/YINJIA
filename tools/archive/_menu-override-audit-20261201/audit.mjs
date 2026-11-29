// 菜单覆盖层漂移审计(一次性探针):比较「代码基线 business/menus.js」与「服务器 yj_menu_node 覆盖行」
// 用法:node audit.mjs <menu-nodes.json>
//   menu-nodes.json = GET /api/sys/menu/nodes 的 data.nodes 数组
// 输出:parentCode / title 与基线不一致的覆盖行(这些行会把代码里已经搬过位置的菜单钉回旧位置)
import { readFileSync } from 'node:fs'
import { menuTree } from '../../../frontend/src/business/menus.js'

const file = process.argv[2]
const rows = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const rowByCode = new Map(rows.map((r) => [String(r.menuCode), r]))

/** 基线扁平化:code -> { parentCode, title, path } */
const base = new Map()
const walk = (list, parent) => {
  for (const n of list) {
    if (!n || !n.code) continue
    base.set(n.code, { parentCode: parent, title: n.title ?? '', path: n.path ?? '' })
    if (Array.isArray(n.children)) walk(n.children, n.code)
  }
}
walk(menuTree, null)

const diff = []
for (const [code, b] of base) {
  const r = rowByCode.get(code)
  if (!r) continue // 库里没快照 → 按基线显示,不算漂移
  const rowParent = r.parentCode == null || r.parentCode === '' ? null : String(r.parentCode)
  const titleDiff = String(r.title ?? '') !== b.title
  const parentDiff = rowParent !== b.parentCode
  if (titleDiff || parentDiff) {
    diff.push({
      code,
      base: `${b.parentCode ?? '(一级)'} / ${b.title}`,
      db: `${rowParent ?? '(一级)'} / ${r.title}`,
      hidden: !!r.hidden,
      updatedAt: r.updatedAt,
    })
  }
}

console.log(`覆盖行 ${rows.length} 条 / 基线节点 ${base.size} 个 / 漂移 ${diff.length} 条`)
for (const d of diff) {
  console.log(`- ${d.code}\n    基线: ${d.base}\n    库里: ${d.db}   (updatedAt ${d.updatedAt}${d.hidden ? ', hidden' : ''})`)
}

// 库里引用了基线上不存在的父级 → 该节点会被顶到一级(宁可位置错也不丢菜单)
const orphans = rows.filter((r) => r.parentCode && !base.has(String(r.parentCode)))
if (orphans.length) {
  console.log(`\n孤立父级 ${orphans.length} 条:`)
  for (const o of orphans) console.log(`- ${o.menuCode} → parentCode=${o.parentCode}(基线无此节点)`)
}
