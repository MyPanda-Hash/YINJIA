import { defineStore } from 'pinia'
// 相对路径 + 显式 .js:stores/tabs 被 node --test 直接 import(tabs.test / sessionSwitchTabs.test),
// 走 '@/' 别名在 Node 里解析不了(实测 ERR_MODULE_NOT_FOUND,2026-12-02)。
import { isMobileMode, MOBILE_HOME } from '../business/mobileMode.js'

/**
 * 首页 = 常驻的「关不掉」那条页签。
 *
 * 2026-12-02(用户口径「手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面」):
 * 手机端没有「我的桌面」,常驻页签改成**手机扫码首页**(`/m`,图标导航)。
 * 电脑端仍是「我的桌面」。判据见 business/mobileMode.js。
 */
function homeTab() {
  return isMobileMode()
    ? { title: '手机扫码', path: MOBILE_HOME }
    : { title: '我的桌面', path: '/dashboard' }
}

/**
 * 页签身份 = **不含 query 的路径**。
 *
 * 为什么单独抽出来(2026-11-11「打开多个单,这个单的名字反复横跳」的一半原因):
 *   页签的 `path` 同时被三处当键用 —— 菜单建页签、PortalLayout 的 keep-alive `:key`、
 *   面板"按路径找自己那个页签再改标题"。只要有一处传了 `route.fullPath`(带 `?code=`/`?docNo=`),
 *   去重就失效(← 页签栏出现两个同名页签),面板也找不到自己那条(← 标题改不动/改到别人头上)。
 *   query 是"同一页签内的位置",不该参与身份判定。
 */
export function tabKey(path) {
  return String(path || '').split('?')[0].split('#')[0]
}

export const useTabsStore = defineStore('tabs', {
  state: () => {
    const home = homeTab()
    return {
      tabs: [{ ...home, affix: true }],
      active: home.path,
      accountHome: null,
    }
  },
  actions: {
    setAccountHome(entry) {
      const previous = this.accountHome || homeTab()
      this.accountHome = entry ? { path: entry.path, title: entry.title } : null
      const next = this.accountHome || homeTab()
      if (previous.path !== next.path) {
        this.tabs = this.tabs.filter(t => t.path !== previous.path)
        if (this.active === previous.path) this.active = next.path
      }
      this.ensureHome()
    },
    /**
     * 首页页签是**不变量**(2026-11-30 用户报障:「明明已经到桌面了,上面还是显示是退料单」)。
     *
     * 现象:桌面内容在,页签栏却只剩一条 `暂收退料单`(标题是面板名、还是可关闭的普通页签)。
     * 成因有两类,都在这里收口:
     *   ① 谁用面板标题 `open({ path: '/dashboard', title: '暂收退料单' })` 走过一遍,
     *      首页那条 affix 页签的**标题就被改写**了(tabs.open 只按 path 认页签,不看它叫什么);
     *   ② 首页页签因为任何原因不在列表里(被清空/被当普通页签关掉)⇒ 桌面不再是 affix 页签,
     *      而变成一条"名字来自菜单/面板"的普通页签。
     * 所以每次开/关/激活页签都先跑这一道:缺了就补回第一位,标题与 affix 一律以 homeTab() 为准。
     */
    ensureHome() {
      const home = this.accountHome || homeTab()
      let t = this.tabs.find((x) => x.path === home.path)
      if (!t) {
        this.tabs.unshift({ ...home, affix: true })
        t = this.tabs[0]
      }
      t.title = home.title
      t.affix = true
      return t
    },
    open(menu) {
      const path = tabKey(menu.path)
      const homePath = (this.accountHome || homeTab()).path
      // 首页:标题/affix 由 homeTab() 说了算,调用方传什么都不许改(见 ensureHome 注释 ①)
      if (path === homePath) {
        this.ensureHome()
        this.active = homePath
        return
      }
      this.ensureHome()
      const ex = this.tabs.find((t) => t.path === path)
      if (ex) {
        // 同一路径再次打开：更新标题与查询参数（如单据表单的 ?code=）
        // 防污染：已打开具体单据标签时，忽略「X-新增」标签请求（避免标题/查询被覆盖）
        const isNewReq = typeof menu.title === 'string' && menu.title.endsWith('-新增')
        const exIsNew = typeof ex.title === 'string' && ex.title.endsWith('-新增')
        if (isNewReq && !exIsNew) {
          this.active = path
          return
        }
        if (menu.title) ex.title = menu.title
        if (menu.query) ex.query = { ...menu.query }
      } else {
        this.tabs.push({ title: menu.title, path, query: menu.query ? { ...menu.query } : {}, affix: false })
      }
      this.active = path
    },
    // 直接从地址进入的表单、单据和工单草稿可能没有对应菜单，也要能从页签返回。
    activateRoute(route, menu) {
      const { path, query, meta } = route
      this.setActive(path)
      if (this.tabs.some(t => t.path === path)) return
      if (menu) this.open({ ...menu, query })
      else if (meta.code === 'workOrderCreate' || (path.startsWith('/panelx/') && route.params.panelCode)) {
        this.open({ path, title: meta.title || route.params.panelCode, query })
      }
    },
    locationFor(path) {
      const tab = this.tabs.find(t => t.path === path)
      const query = { ...tab?.query }
      // 即使在首次加载完成前切走，返回也不能重放新增指令。
      if (path.startsWith('/panelx/list/')) delete query.new
      return { path, query }
    },
    sync(route) {
      // 只同步查询参数（如 ?code=单据号），不覆盖标题——标题由打开方设置（如 生产加工单-MO-xxx）
      const t = this.tabs.find((x) => x.path === route.path)
      if (t) t.query = { ...route.query }
    },
    setActive(path) {
      this.ensureHome() // 路由已经到桌面了 ⇒ 桌面页签必须存在(否则页签栏显示的是上一张单)
      this.active = path
    },
    close(path) {
      this.ensureHome()
      const idx = this.tabs.findIndex((t) => t.path === path)
      if (idx === -1) return
      const tab = this.tabs[idx]
      if (tab.affix) return
      this.tabs.splice(idx, 1)
      if (this.active === path) {
        this.active = this.tabs[Math.min(idx, this.tabs.length - 1)]?.path || this.ensureHome().path
      }
    },
    closeOthers(path) {
      this.ensureHome()
      this.tabs = this.tabs.filter((t) => t.affix || t.path === path)
      this.active = path
    },
    closeAll() {
      this.tabs = this.tabs.filter((t) => t.affix)
      // 首页按当前端决定(手机端 = /m),不能硬写 /dashboard —— 那会把手机端送回一个不存在的桌面
      this.ensureHome()
      const home = (this.accountHome || homeTab()).path
      this.active = this.tabs.some((t) => t.path === home) ? home : (this.tabs[0]?.path || home)
    },
  },
})
