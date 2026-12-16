import { defineStore } from 'pinia'
import { apiLogin, apiGetUserInfo } from '@/business/api'
import { pickCurrentFactory } from '@core/auth/factory'
import { useTabsStore } from '@/stores/tabs'
import { useMenuStore } from '@/stores/menu'

export const useUserStore = defineStore('user', {
  state: () => {
    let ui = null
    try { ui = JSON.parse(localStorage.getItem('mes_user') || 'null') } catch {}
    return {
      token: (() => { const t = localStorage.getItem('mes_token'); return t && t !== 'undefined' ? t : '' })(),
      userInfo: ui,
      factory: (() => { try { return JSON.parse(localStorage.getItem('mes_factory') || 'null') } catch { return null } })(),
      factories: [],
      loginDate: '',
      roleCode: ui?.roleCode || '',
      isAdmin: !!ui?.isAdmin,
      visiblePanels: Array.isArray(ui?.visiblePanels) ? ui.visiblePanels : [],
      approvePanels: Array.isArray(ui?.approvePanels) ? ui.approvePanels : [],
      // 可配置「自定义字段」的面板(2026-10-09):管理员=['*'],其余=角色在该面板被勾了「自定义字段」
      fieldPanels: Array.isArray(ui?.fieldPanels) ? ui.fieldPanels : [],
      // 可配置「预警配置」(库存预警数量)的面板(2026-10-15,同 fieldPanels 机制):
      // 管理员=['*'],其余=角色在该面板被勾了「预警配置」
      warnPanels: Array.isArray(ui?.warnPanels) ? ui.warnPanels : [],
      // 「改他人行」权限面板(2026-11-06 内部样品单,机制同 fieldPanels/warnPanels)
      editOtherRowsPanels: Array.isArray(ui?.editOtherRowsPanels) ? ui.editOtherRowsPanels : [],
      // 样品申请单「可见全部单据」(2026-11-11):勾了 view_all 的面板码。真闸门在服务端
      // QueryService.queryDocs / loadOneDoc,这里只用于前端提示与「全部/仅本人」范围文案。
      viewAllPanels: Array.isArray(ui?.viewAllPanels) ? ui.viewAllPanels : [],
      // 可「本人自审」的面板(2026-10-28):管理员=['*'],其余=角色在该面板被勾了「本人自审」。
      // 前端据此把「审批通过」对**提交人本人**放开(展示层);真闸门 ButtonService.canSelfAudit。
      selfAuditPanels: Array.isArray(ui?.selfAuditPanels) ? ui.selfAuditPanels : [],
      // 页面级虚拟面板的动作词(2026-10-16):订单结转/快速排产/工单排产/生产工单,code → perms csv。
      // 管理员=每码 '*'。判定走 core/auth/panelAccess.canDo(与后端 requireButton 同源)。
      pagePerms: ui?.pagePerms && typeof ui.pagePerms === 'object' ? ui.pagePerms : {},
      // **单据面板**权限词（2026-11-17）：panel_code → perms csv。
      // 为什么要它：pagePerms 只有页面级虚拟面板（看板/流程管控那批），
      // 真实单据面板（RD_SPEC_DOC 等）不在里面 —— 产品文件列表的「批准」按钮
      // 曾因此对非管理员恒不显示（数据库勾了 specapprove 也没用）。
      // 只用于**显示层判显隐**；真闸门在服务端 PanelPermissionService。
      panelPerms: ui?.panelPerms && typeof ui.panelPerms === 'object' ? ui.panelPerms : {},
      // 供应商会话(2026-10-24):后端在登录/会话还原时,凡 yj_supplier_account 里的账号都会把
      // visiblePanels 裁到只剩 SUPPLIER_PRINT 并下发 supplierCode(= 绑定的供应商编码)。
      // 前端据此把界面收成「供应商门户」(无侧栏、只有采购打印一页),路由守卫也认这个键。
      supplierCode: typeof ui?.supplierCode === 'string' ? ui.supplierCode : '',
      supplierName: ui?.supplierName || '',
      // 能否配置供应商账号(2026-10-25 用户口径「不只是管理员可以来配置,需要能够通过组织架构添加
      // 可以配置的账号」):管理员 ∪ 角色在组织架构里被勾了「供应商权限配置 · 配置供应商账号」。
      // 前端据此显隐「采购管理 → 供应商权限配置」菜单与入口;真闸门在后端
      // SupplierPortalService.requireAccountConfig(同一个 supplier 词)。
      canConfigSupplierAccount: !!ui?.canConfigSupplierAccount,
      // 供应商会话下**单据面板的只读词清单**(2026-10-25 用户口径「供应商打印面版的前端要与采购订单一致,
      // 只是显示和权限不一样」):供应商端直接渲染采购订单面板(PU_ORDER),这份清单 = 它在该面板上被授予的
      // 权限词(当前恒为 view,query,print)。PanelxList 据此只留浏览动作;真闸门在后端过滤器与 SQL 范围过滤。
      supplierPanelPerms: ui?.supplierPanelPerms && typeof ui.supplierPanelPerms === 'object' ? ui.supplierPanelPerms : {},
    }
  },
  getters: {
    isLogin: (s) => !!s.token,
    realName: (s) => s.userInfo?.realName || s.userInfo?.userName || '',
    factoryName: (s) => s.factory?.name || '',
    // T+ 顶栏中区：登录日期（登录时记录）
    loginDateText: (s) => s.loginDate || localStorage.getItem('mes_login_date') || '--',
    // T+ 顶栏中区：服务到期时间（后续由 SQL 后端账号信息提供）
    serviceEnd: (s) => s.userInfo?.serviceEnd || '2027-08-13',
    account: (s) => s.userInfo?.userName || '',
  },
  actions: {
    async login(payload) {
      const res = await apiLogin(payload)
      // 换账号或账套后重新取得菜单覆盖，避免继承上一会话隐藏的入口。
      useMenuStore().clear()
      this.token = res.token
      this.userInfo = res.user
      this.applyPerms(res.user)
      const today = new Date().toISOString().slice(0, 10)
      this.loginDate = today
      localStorage.setItem('mes_token', res.token)
      localStorage.setItem('mes_user', JSON.stringify(res.user))
      localStorage.setItem('mes_login_date', today)
      // 换账号必须清页签（2026-11-17 用户报障）：
      //   「使用一个账号打开一些面板的时候，中途退出，切换账号进来的时候还是在对应的面板」。
      //   根因不是路由（登出确实回 #/login、登录确实 replace('/dashboard')），而是
      //   **pinia 的页签 store 活在内存里**：登出只清了 token/userInfo，tabs 与 active 原样留着，
      //   PortalLayout 重新挂载后 TabsBar 仍渲染上一个账号的面板页签、并把 active 指回那一页。
      //   closeAll() = 只留 affix（我的桌面）+ active='/dashboard'，正是换账号要的干净状态。
      //   ⚠ 登出与登录**两处都清**：登出清是为了不留痕；登录清是为了兜住
      //   「401 被动登出 / 直接改 localStorage / 另一个标签页登录」这些没走 logout() 的路径。
      try { useTabsStore().closeAll() } catch { /* 无 pinia 实例（单测）时忽略 */ }
      // 账套以**登录响应**为准(后端把令牌声明里的 factory 一并返回):
      // 顶栏/桌面显示的名字必须等于"正在被查询的那个库",不能由可陈旧的缓存说了算。
      // 账套清单可能还没加载(直接调 API 登录的场景),先记 code,名字由 fetchFactories 补齐。
      if (res.user && res.user.factory) {
        const code = res.user.factory
        const hit = this.factories.find((f) => f && f.code === code)
        this.factory = hit || { code, name: this.factory && this.factory.code === code ? this.factory.name : '' }
        localStorage.setItem('mes_factory', JSON.stringify(this.factory))
      }
      return res
    },
    // 从登录/用户信息中提取角色权限
    applyPerms(u) {
      this.roleCode = u?.roleCode || ''
      this.isAdmin = !!u?.isAdmin
      this.visiblePanels = Array.isArray(u?.visiblePanels) ? u.visiblePanels : []
      this.approvePanels = Array.isArray(u?.approvePanels) ? u.approvePanels : []
      this.fieldPanels = Array.isArray(u?.fieldPanels) ? u.fieldPanels : []
      this.warnPanels = Array.isArray(u?.warnPanels) ? u.warnPanels : []
      this.editOtherRowsPanels = Array.isArray(u?.editOtherRowsPanels) ? u.editOtherRowsPanels : []
      this.viewAllPanels = Array.isArray(u?.viewAllPanels) ? u.viewAllPanels : []
      this.selfAuditPanels = Array.isArray(u?.selfAuditPanels) ? u.selfAuditPanels : []
      this.pagePerms = u?.pagePerms && typeof u.pagePerms === 'object' ? u.pagePerms : {}
      this.panelPerms = u?.panelPerms && typeof u.panelPerms === 'object' ? u.panelPerms : {}
      this.supplierCode = typeof u?.supplierCode === 'string' ? u.supplierCode : ''
      this.supplierName = u?.supplierName || ''
      this.canConfigSupplierAccount = !!u?.canConfigSupplierAccount
      this.supplierPanelPerms = u?.supplierPanelPerms && typeof u.supplierPanelPerms === 'object' ? u.supplierPanelPerms : {}
    },
    // 刷新权限（角色/面板配置变更后调用）
    async fetchPerms() {
      const { apiGetPerms } = await import('@/business/api')
      const p = await apiGetPerms()
      if (!p) return
      this.roleCode = p.roleCode || ''
      this.isAdmin = !!p.isAdmin
      this.visiblePanels = Array.isArray(p.visiblePanels) ? p.visiblePanels : []
      this.approvePanels = Array.isArray(p.approvePanels) ? p.approvePanels : []
      this.fieldPanels = Array.isArray(p.fieldPanels) ? p.fieldPanels : []
      this.editOtherRowsPanels = Array.isArray(p.editOtherRowsPanels) ? p.editOtherRowsPanels : this.editOtherRowsPanels || []
      this.viewAllPanels = Array.isArray(p.viewAllPanels) ? p.viewAllPanels : this.viewAllPanels || []
      this.warnPanels = Array.isArray(p.warnPanels) ? p.warnPanels : []
      this.selfAuditPanels = Array.isArray(p.selfAuditPanels) ? p.selfAuditPanels : []
      this.pagePerms = p.pagePerms && typeof p.pagePerms === 'object' ? p.pagePerms : {}
      // 同 fetchPerms 的其它字段：后端 /perms 一并下发，缺了这里会导致
      // 「点一次刷新权限，规格书批准按钮消失」（2026-11-17）
      this.panelPerms = p.panelPerms && typeof p.panelPerms === 'object' ? p.panelPerms : this.panelPerms || {}
      this.supplierCode = typeof p.supplierCode === 'string' ? p.supplierCode : ''
      this.supplierName = p.supplierName || ''
      // /auth/perms 不下发该布尔位时保持原值(只有登录/userinfo 是它的真源)
      if (p.canConfigSupplierAccount !== undefined) this.canConfigSupplierAccount = !!p.canConfigSupplierAccount
      this.supplierPanelPerms = p.supplierPanelPerms && typeof p.supplierPanelPerms === 'object' ? p.supplierPanelPerms : {}
      if (p.supplierCode !== undefined) this.supplierCode = typeof p.supplierCode === 'string' ? p.supplierCode : this.supplierCode
      if (this.userInfo) {
        this.userInfo = { ...this.userInfo, roleCode: this.roleCode, isAdmin: this.isAdmin, visiblePanels: this.visiblePanels, approvePanels: this.approvePanels, fieldPanels: this.fieldPanels, warnPanels: this.warnPanels, selfAuditPanels: this.selfAuditPanels, pagePerms: this.pagePerms, panelPerms: this.panelPerms, supplierCode: this.supplierCode, supplierName: this.supplierName, canConfigSupplierAccount: this.canConfigSupplierAccount, supplierPanelPerms: this.supplierPanelPerms }
        localStorage.setItem('mes_user', JSON.stringify(this.userInfo))
      }
    },
    async fetchUserInfo() {
      const info = await apiGetUserInfo()
      this.userInfo = info
      this.applyPerms(info)
      localStorage.setItem('mes_user', JSON.stringify(info))
    },
    async fetchFactories() {
      const { apiGetFactories } = await import('@/business/api')
      this.factories = await apiGetFactories()
      // 当前账套 = 会话里那个(令牌声明随登录响应进来),缓存只作兜底 —— 见 core/auth/factory.js
      const latest = pickCurrentFactory(this.factories, {
        sessionCode: this.userInfo && this.userInfo.factory,
        cachedCode: this.factory && this.factory.code,
      })
      if (latest) {
        // Replace the whole cached object so corrected names/addresses take effect
        // after a database repair without requiring users to clear localStorage.
        this.factory = latest
        localStorage.setItem('mes_factory', JSON.stringify(this.factory))
      }
    },
    /**
     * 切换账套(工厂)。2026-09-22 修正:原先这里只改本地对象 + localStorage,令牌没换,
     * 后端仍按旧令牌声明路由到旧库 —— 名字变了数据没变,用户报的"无效、并未切换"就是这个。
     * 现在按 ADR-0003 走"用目标账套的密码重新登录"(调用方传入 login):
     *   · 验密在**目标账套**上做(AuthController 先路由再查 yj_user);
     *   · 换掉令牌 ⇒ 后续请求由 JwtAuthFilter 按新声明路由到新库;
     *   · 成功后调用方负责刷新页面,让菜单/面板/数据全部按新库重建。
     * 失败原样抛出(密码错/该账套无此账号),由调用方展示,不改动当前会话。
     */
    async switchFactory(target, password) {
      if (!target || !target.code) throw new Error('未选择账套')
      const res = await this.login({
        userName: this.account || (this.userInfo && this.userInfo.userName),
        password,
        factory: target.code,
      })
      return res
    },
    logout() {
      this.token = ''
      this.userInfo = null
      this.roleCode = ''
      this.isAdmin = false
      this.visiblePanels = []
      this.approvePanels = []
      this.fieldPanels = []
      this.warnPanels = []
      this.selfAuditPanels = []
      this.pagePerms = {}
      this.panelPerms = {}
      this.supplierCode = ''
      this.supplierName = ''
      this.canConfigSupplierAccount = false
      this.supplierPanelPerms = {}
      localStorage.removeItem('mes_token')
      localStorage.removeItem('mes_user')
      // 页签一并清空（同 login() 的注释）：否则同一浏览器里换账号会继承上一个账号的页签与 active，
      // 表现就是「切换账号进来还停在原来那个面板」。
      try { useTabsStore().closeAll() } catch { /* 无 pinia 实例（单测）时忽略 */ }
    },

  },
})
