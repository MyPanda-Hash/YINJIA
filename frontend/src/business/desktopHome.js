import { filterMenuTree, flatMenus, menuTree } from './menus.js'
import { canViewPanel } from '../core/auth/panelAccess.js'

export const NO_MENU_PATH = '/no-menu'

/** 常驻页签和路由共用，同一账号两处必须选中同一个实际可见入口。 */
export function desktopHome(user, tree = menuTree) {
  if (!user || user.supplierCode || canViewPanel(user, 'DASHBOARD')) return null
  const allowed = flatMenus(filterMenuTree(tree, user.visiblePanels, false, user))
    .filter(m => m.panelCode && m.path && m.path !== '/panelx/list/MOBILE_WO_BOM_SHEET')
  const purchase = allowed.find(m => m.panelCode === 'PU_ORDER')
  const home = purchase || allowed[0]
  // 角色尚未授权或入口已全部隐藏时，不挂载会请求业务数据的桌面。
  return home ? { path: home.path, title: home.title } : { path: NO_MENU_PATH, title: '暂无可用菜单' }
}
