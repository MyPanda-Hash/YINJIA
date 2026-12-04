/**
 * menuCard.js —— 左侧导航「悬停浮层」的列构造(纯函数,从 layout/LeftNav.vue 抽出,2026-11-30)
 *
 * 为什么抽出来:浮层的列怎么分,过去写在组件里、只能靠读代码推;而它直接决定
 * 「二级分组在浮层里看不看得出层级」—— 2026-11-30 用户报「为什么我在这个一级菜单中查看没有分离?」
 * 就是这里把 样品检验 的分组「样品管理」连同它的两个面板一起"穿"进同一列,看上去四个菜单平铺。
 * 现在纯函数 + 单测钉住三种形态(纯分组 / 纯叶子 / 混排)。
 *
 * 三种列形态:
 *   · 纯分组(如 智能供应链 › 销售管理/采购管理):每个二级分组各成一列;
 *   · 纯叶子(如 手机扫码 › 三个页面):合并成一列竖排(标题取一级模块名);
 *   · **混排**(如 样品检验 = 检验委托单[叶子] + 样品管理[分组]):直属叶子自成一列、
 *     每个直接含面板的分组各成一列 —— **不许把分组里的面板并进父列平铺**。
 */

/** 把一棵子树按「有 path 的节点」摊平成浮层项;纯分组层会被穿过(不占行),深度只按"带 path 的父"累加 */
export function flattenCardItems(nodes) {
  const out = []
  const walk = (node, depth) => {
    if (node.path) out.push({ ...node, depth })
    if (node.children) node.children.forEach((child) => walk(child, node.path ? depth + 1 : depth))
  }
  ;(nodes || []).forEach((node) => walk(node, 0))
  return out
}

/**
 * 以「直接含面板(叶子)的分组」为列,递归穿过纯分组层 ——
 * 既不产生空列,也不会把不同分组的叶子混进同一列(如 数据记录表 / 实验室使用记录表 各成一列)。
 */
export function leafGroupColumns(node) {
  const out = []
  const walk = (parent) => {
    const children = parent.children || []
    const leaves = children.filter((c) => !c.children || !c.children.length)
    const groups = children.filter((c) => c.children && c.children.length)
    if (leaves.length) out.push({ title: parent.title, items: flattenCardItems(leaves) })
    groups.forEach(walk)
  }
  walk(node)
  return out
}

/**
 * 一级模块 → 浮层列。
 * @param {{code:string,title:string,path?:string,children?:Array}} m 菜单节点(applyMenuOverrides 合并后的树)
 * @returns {Array<{title:string, items:Array}>} 每项 = 一列(列头 title + 竖排 items)
 */
export function cardColumnsFor(m) {
  if (!m) return []
  if (!m.children || !m.children.length) return [{ title: m.title, items: [m] }]

  // 研发管理:二级目录全是分组 → 以「直接含面板的分组」为列(项目管理/数据记录表/实验室使用记录表/产品文件),
  // 不再额外拼一列「研发管理」直属叶子(改版后直属叶子为空,会多出一个空列)。
  // (2026-10-14 已删除 `m.code === 'mfg'` 特判:生产制造的空壳层已在 menus.js 拍平。)
  if (m.code === 'rd') return leafGroupColumns(m)

  const hasLeaves = m.children.some((c) => !c.children || !c.children.length)
  const hasGroups = m.children.some((c) => c.children && c.children.length)

  if (hasLeaves && hasGroups) {
    // 2026-11-30:**混排**一律按「直属叶子一列 + 每个分组各一列」(与研发管理同款)。
    // 旧逻辑只看第一个子节点:样品检验首项是叶子 ⇒ 走"全叶子"分支,把 样品管理 的两个面板
    // 并进同一列平铺 ⇒ 用户看到的是四个同级菜单,分组名都不见了。
    return leafGroupColumns(m)
  }
  if (hasGroups) {
    // 子节点全是分组(如 单据/明细表/统计表)→ 按分组分列
    return m.children.map((cat) => ({ title: cat.title, items: flattenCardItems(cat.children || [cat]) }))
  }
  // 子节点全是叶子 → 合并为一列竖排
  return [{ title: m.title, items: m.children.flatMap((mod) => flattenCardItems([mod])) }]
}
