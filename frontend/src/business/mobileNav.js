/**
 * mobileNav.js — 手机端导航的**纯逻辑**(2026-12-02)
 *
 * 【用户口径】「手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面,
 *   并且每个面版的导航加入图标,方便工人操作。」
 *
 * 两件事,一处实现、多处复用(手机扫码首页 MobileHome.vue / 左栏抽屉 LeftNav / 顶栏搜索 TopBar):
 *   · {@link mobileNavTree}  —— 从整棵(已按权限过滤的)菜单树里**只留「手机扫码」这一支**;
 *   · {@link mobileSections} —— 把「手机扫码」拆成「分组 → 面板(带 icon)」两段,
 *     抽屉和首页都按这个结构平铺:工人在手机上一眼看到图标、一次点到面板。
 *
 * 为什么不在这里再写一份面板清单:菜单真源仍只有 business/menus.js 一份
 * (外加 yj_menu_node 覆盖层)。这里只做**视图裁剪** —— 增删面板 / 改名 / 改图标仍然改菜单本身,
 * 不会出现"菜单改了、手机端还是旧清单"的两套账。
 */

/** 「手机扫码」一级目录在菜单树里的 code(只用于认这一支,与 panelCode / 路由无关) */
export const MOBILE_MENU_CODE = 'mobileScan'

/**
 * 从整棵树里只留「手机扫码」这一支。
 *
 * @param {Array} tree 菜单树(通常是 filterMenuTree 之后的)
 * @returns {Array} 长度 0(树里没有这一支,如被菜单设计器隐藏)或 1(那一支)——
 *                  保持数组形态,左栏 `menuTree` 可以直接当根用,不必分两种分支。
 *
 * ⚠ 取不到时**不回落整棵树**:那等于把研发/采购/财务全放回工人手机里。
 *   取不到就让首页显示"没有权限"的空态,同时把「手机扫码」这支是否被隐藏变成一件看得见的事。
 */
export function mobileNavTree(tree) {
  const list = Array.isArray(tree) ? tree : []
  const hit = list.find((n) => n && n.code === MOBILE_MENU_CODE)
  return hit ? [hit] : []
}

/**
 * 手机扫码 → 分组 → 面板(带 icon)。
 *
 * <p>结构:一级「手机扫码」下面是两个分组(生产扫码登记 / 实验室记录手机登记),
 * 分组下才是面板。手机端不做两点下钻,直接把分组当小标题、面板平铺成图标块。
 * 万一将来有面板直接挂在「手机扫码」下面(不进分组),归到「手机扫码」这个小标题里、排在分组之后。
 *
 * @param {Array|Object} treeOrRoot 菜单树,或已经是「手机扫码」那个节点
 * @returns {Array<{code:string,title:string,icon:string,items:Array<Object>}>}
 */
export function mobileSections(treeOrRoot) {
  const root = pickRoot(treeOrRoot)
  if (!root) return []
  const out = []
  for (const child of root.children || []) {
    if (!child || !child.children || !child.children.length) continue
    const items = collectLeaves(child.children)
    if (items.length) {
      out.push({ code: child.code, title: child.title, icon: child.icon || 'Memo', items })
    }
  }
  const direct = collectLeaves(root.children || [], true)
  if (direct.length) {
    out.push({ code: root.code, title: root.title, icon: root.icon || 'FullScreen', items: direct })
  }
  return out
}

/** 数组 ⇒ 取「手机扫码」那个节点(取不到就用第一个);对象 ⇒ 原样返回 */
function pickRoot(treeOrRoot) {
  if (!treeOrRoot) return null
  if (!Array.isArray(treeOrRoot)) return treeOrRoot
  return treeOrRoot.find((n) => n && n.code === MOBILE_MENU_CODE) || treeOrRoot[0] || null
}

/**
 * 深度优先收集**可点的叶子**(有 `path` 才算),保持菜单里的原顺序 —— 顺序就是现场作业顺序。
 *
 * @param {Array} nodes 节点数组
 * @param {boolean} onlyDirect true = 只要本层自己带 `path` 的(不往分组里钻)
 * @returns {Array<Object>} 叶子节点(原对象,含 icon/path/panelCode)
 */
function collectLeaves(nodes, onlyDirect = false) {
  const out = []
  for (const n of nodes || []) {
    if (!n) continue
    if (n.path) out.push(n)
    if (!onlyDirect && n.children && n.children.length) out.push(...collectLeaves(n.children, false))
  }
  return out
}
