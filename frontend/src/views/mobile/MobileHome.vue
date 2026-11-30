<!--
  MobileHome.vue — 手机扫码 · **首页(图标面板导航)**(2026-12-02)

  【用户口径】「手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面,
    并且每个面版的导航加入图标,方便工人操作。」

  ⇒ 本页 = 手机端的唯一落地页(`/m`,见 router/index.js;登录后也直接到这里):
    · 顶部:标题 + 当前账号/工厂(让工人确认登的是自己、连的是哪个厂);
    · 下面:按分组(生产扫码登记 / 实验室记录手机登记)平铺**图标块**,一块 = 一张面板,
      一次点到、命中区 ≥88px(手套/湿手也好按);
    · 面板清单与顺序**全部来自菜单真源**(business/menus.js + yj_menu_node 覆盖层),
      这里只按登录账号的 visiblePanels 过滤 —— 没授权的面板不出现,
      与左栏、路由守卫、后端 requirePanelView 同源。

  【为什么不再用抽屉下钻】手机扫码下有 12+ 张面板,抽屉要点三下才能到面板;
    工人到现场是"抬手就扫",第一屏就该看见图标。

  【规范】与其它手机页同一套:375 宽不横滚、命中区 ≥44px、文案全部走 tt()(译名进 locales)。
-->
<template>
  <div class="mh">
    <div class="mh-top">
      <div class="mh-id">
        <el-icon class="mh-id-ico"><FullScreen /></el-icon>
        <div class="mh-id-text">
          <span class="mh-title">{{ tt('手机扫码') }}</span>
          <span class="mh-who">{{ whoText }}</span>
        </div>
      </div>
      <el-button class="mh-refresh" size="small" :loading="loading" @click="reload">{{ tt('刷新') }}</el-button>
    </div>

    <div class="mh-tip">{{ tt('选一个面板开始扫码作业') }}</div>

    <div v-if="!sections.length" class="mh-empty">
      {{ tt('当前账号没有手机扫码面板的权限，请联系管理员授权') }}
    </div>

    <section v-for="sec in sections" :key="sec.code" class="mh-sec">
      <div class="mh-sec-head">
        <el-icon class="mh-sec-ico"><component :is="sec.icon" /></el-icon>
        <span class="mh-sec-title">{{ tt(sec.title) }}</span>
        <span class="mh-sec-num">{{ sec.items.length }}</span>
      </div>
      <div class="mh-grid">
        <div
          v-for="m in sec.items"
          :key="m.code"
          class="mh-tile"
          role="button"
          tabindex="0"
          :title="tt(m.title)"
          @click="open(m)"
          @keyup.enter="open(m)"
        >
          <span class="mh-tile-ico"><el-icon><component :is="m.icon || 'Grid'" /></el-icon></span>
          <span class="mh-tile-label">{{ tt(m.title) }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useTabsStore } from '@/stores/tabs'
import { useMenuStore } from '@/stores/menu'
import { filterMenuTree } from '@/business/menus'
import { mobileSections } from '@/business/mobileNav'
import { tt } from '@/i18n'

const router = useRouter()
const user = useUserStore()
const tabs = useTabsStore()
const menuStore = useMenuStore()
const loading = ref(false)

// 菜单覆盖层只拉一次;拉不到就用代码基线(MenuStore 内部已兜底),导航不会因此变空
menuStore.load()

/** 顶部身份行:姓名 + 工厂(缺值就不显示,不留空括号) */
const whoText = computed(() => [user.realName || user.account, user.factoryName].filter(Boolean).join(' · '))

/**
 * 分组 → 图标块。
 * 权限口径与左栏/路由守卫同源:filterMenuTree 按 visiblePanels(+ adminOnly/permKey)裁,
 * 再交给 mobileSections 只取「手机扫码」这一支并拆成组。
 */
const sections = computed(() => mobileSections(
  filterMenuTree(menuStore.visibleTree, user.visiblePanels, user.isAdmin, user.$state)
))

async function reload() {
  loading.value = true
  try { await menuStore.load(true) } finally { loading.value = false }
}

/** 点一块 = 进那张面板,并开一个页签(与左栏 go() 同一条口径) */
function open(menu) {
  if (!menu?.path) return
  router.push(menu.path)
  tabs.open(menu)
}
</script>

<style scoped>
/* 375 宽为基准:2 列图标块;命中区 ≥88px;无装饰动画。 */
.mh {
  box-sizing: border-box;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding-bottom: calc(16px + var(--yj-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: var(--el-bg-color-page);
  min-height: calc(100vh - 130px);
}
.mh * { box-sizing: border-box; }

.mh-top {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 56px;
  padding: 8px 12px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.mh-id { display: flex; align-items: center; gap: 10px; min-width: 0; }
.mh-id-ico { font-size: 20px; color: var(--el-color-primary); flex: none; }
.mh-id-text { display: flex; flex-direction: column; min-width: 0; }
.mh-title { font-size: 17px; font-weight: 600; line-height: 1.25; }
.mh-who {
  font-size: 12px; color: var(--el-text-color-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mh-refresh { flex: none; margin-left: auto; height: 36px; }

.mh-tip {
  margin: 10px 12px 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.mh-empty {
  margin: 24px 12px;
  padding: 24px 16px;
  text-align: center;
  font-size: 14px;
  line-height: 1.7;
  color: var(--el-text-color-secondary);
  background: var(--el-bg-color);
  border: 1px dashed var(--el-border-color);
  border-radius: 10px;
}

.mh-sec { margin: 14px 12px 0; }
.mh-sec-head { display: flex; align-items: center; gap: 6px; min-height: 32px; }
.mh-sec-ico { font-size: 15px; color: var(--el-color-primary); flex: none; }
.mh-sec-title { font-size: 14px; font-weight: 600; }
.mh-sec-num {
  min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  font-size: 12px;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}

/* 图标块:2 列(≥520px 三列);一屏能看见 6 块,不用滚动就能点常用的那几张 */
.mh-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 8px;
}
@media (min-width: 520px) {
  .mh-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.mh-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 92px;
  padding: 12px 8px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.mh-tile:active {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-5);
}
.mh-tile-ico {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 10px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.mh-tile-ico :deep(.el-icon) { font-size: 22px; }
.mh-tile-label {
  font-size: 14px;
  line-height: 1.3;
  text-align: center;
  color: var(--el-text-color-primary);
  word-break: break-all;
}
/* 窄机(≤359)字号收一档,长面板名不换三行 */
@media (max-width: 359px) {
  .mh-tile-label { font-size: 13px; }
  .mh-tile { min-height: 86px; }
}
</style>
