<!--
  MobileMixConfirm.vue — 手机扫码 · **混料完成确认**(2026-12-07)

  【用户口径(原话)】
  「手机端加一个混料完成确认面版,进入这个界面可以看到混料记录里面未确认的已经完成秤重确认并打印的
   混料单据,然后点击确认后,列表里面的对应的单据就消失。电脑端的确认人就填入。
   不要之前确认人的填入逻辑了」
  ⇒ ① 提交混料单时**不再写确认人**(MixScanService.saveDoc 把 确认人 清空);
     ② 这个页面列出「已提交 + 确认人为空」的混料单,每行带半成品标识卡的打印情况;
     ③ 点「确认」→ `POST /px/mix/confirm` 把确认人写成当前账号 → 该单从列表消失;
     ④ 电脑端「混料记录」纸面的「确认人」由这一步填入。

  【为什么确认要二次确认】
  这是**签名**动作:点了就等于"我签了这锅料的记录",而且列表里就看不到了(再找要去电脑端)。
  与「提交」「退料」同一套防误触口径。
-->
<template>
  <div class="mc">
    <div class="mc-top">
      <div class="mc-head">
        <span class="mc-title">{{ tt('混料完成确认') }}</span>
        <span class="mc-sub">{{ tt('已提交、还没人确认的混料单；点「确认」＝ 以当前账号签名') }}</span>
      </div>
      <el-button class="mc-refresh" size="small" :loading="loading" :disabled="!canQuery" @click="load">{{ tt('刷新') }}</el-button>
    </div>

    <div v-if="errText" class="mc-err">{{ errText }}</div>
    <div v-if="okText" class="mc-ok">{{ okText }}</div>

    <section class="mc-card">
      <div class="mc-sec">
        <span>{{ tt('查找单据') }}</span>
        <span class="mc-sec-num">{{ tt('待确认') }} {{ rows.length }}</span>
      </div>
      <div class="mc-row">
        <el-input v-model="keyword" size="large" clearable
                  :placeholder="tt('主单号 / 记录号 / 配料批次号 / 工单 / 产品')"
                  @keyup.enter="load" />
        <el-button type="primary" size="large" :loading="loading" :disabled="!canQuery" @click="load">{{ tt('查询') }}</el-button>
      </div>
    </section>

    <section class="mc-card">
      <div class="mc-sec">
        <span>{{ tt('待确认单据') }}</span>
        <span class="mc-sec-num">{{ rows.length }}</span>
      </div>
      <div v-if="loading" class="mc-empty">{{ tt('加载中…') }}</div>
      <div v-else-if="!rows.length" class="mc-empty">
        {{ tt('没有待确认的混料单') }}
        <p class="mc-hint">{{ tt('混料提交后会自动出现在这里；确认过的单不再显示') }}</p>
      </div>
      <div v-for="d in rows" :key="d['单据编号']" class="mc-doc">
        <div class="mc-doc-l1">
          <span class="mc-doc-no mono">{{ tt('混料记录号') }} {{ d['单据编号'] }}</span>
          <span class="mc-doc-state">{{ d.件数 ? tt('待确认') : tt('待称重') }}</span>
        </div>
        <div v-if="d.混料主单号" class="mc-doc-l2">
          <span>{{ tt('混料主单号') }} {{ d.混料主单号 }}</span>
          <span>{{ tt('第') }} {{ d.混料批次 }} {{ tt('锅') }} · {{ d.配料批次号 }}</span>
        </div>
        <div class="mc-doc-l2">
          <span class="mc-doc-wo">{{ d['工单号'] }}<i v-if="d['工单行号']"> #{{ d['工单行号'] }}</i></span>
          <span class="mc-doc-t">{{ d['保存时间'] || '' }}</span>
        </div>
        <div class="mc-doc-l3">
          <span><i>{{ tt('产品') }}</i>{{ d['产品名称'] || d['产品编码'] || '—' }}</span>
          <span><i>{{ tt('配料人') }}</i>{{ d['配料人'] || '—' }}</span>
        </div>
        <div class="mc-doc-l4">
          <span><i>{{ tt('物料行数') }}</i>{{ d['行数'] || 0 }}</span>
          <span><i>{{ tt('投料合计') }}</i>{{ fmtQty(d['投料合计']) }} kg</span>
          <span v-if="d.复称次数"><i>{{ tt('本锅复称') }}</i>{{ d.复称次数 }} {{ tt('秤次') }} · {{ fmtQty(d.复称合计) }} kg</span>
          <span><i>{{ tt('已称件数') }}</i>{{ d['件数'] || 0 }}</span>
          <span><i>{{ tt('已打标') }}</i>{{ d['已打件数'] || 0 }}</span>
          <span v-if="(d['未打件数'] || 0) > 0" class="mc-warn">
            {{ tt('还有') }} {{ d['未打件数'] }} {{ tt('件没打标') }}
          </span>
          <span v-else-if="(d['件数'] || 0) === 0" class="mc-warn">
            {{ d.复称次数 ? tt('复称尚未提交') : tt('还没有称过的件') }}
          </span>
        </div>
        <div class="mc-doc-l5">
          <el-button v-if="!d.件数 && canViewPanel(user, 'SEMI_PRINT')" size="small" type="primary" @click="openWeigh(d.单据编号)">
            {{ d.复称次数 ? tt('继续复称') : tt('去称重 / 打半成品标') }}
          </el-button>
          <el-button v-else-if="d.件数 && canConfirm" size="small" type="primary" :loading="confirmingNo === d['单据编号']"
                     @click="confirm(d)">{{ tt('确认') }}</el-button>
          <el-button v-if="canViewPanel(user, 'MIX_SCAN')" size="small" @click="openDoc(d['单据编号'])">{{ tt('看明细') }}</el-button>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * 混料完成确认(2026-12-07)。
 *
 * 取数/写库都在 `business/mobileMixApi.js`(与「混料记录扫码」页共用);本页只做版面与交互。
 * 权限:混料完成确认面板(`MOBILE_MIX_CONFIRM`)—— 查看要 view 和 query,确认要 save(后端 also 拦一道)。
 */
import { useUserStore } from '@/stores/user'
import { canDo, canViewPanel } from '@core/auth/panelAccess'
import { computed, onActivated, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { fmtWeight as fmtQty } from '@/business/mobileWeight'
import { confirmDoc as apiConfirm, loadUnconfirmed } from '@/business/mobileMixApi'
import { weighError } from '@/business/mixWeighing'

const user = useUserStore()
const canQuery = computed(() => canDo(user, 'MOBILE_MIX_CONFIRM', 'query'))
const canConfirm = computed(() => canDo(user, 'MOBILE_MIX_CONFIRM', 'save'))
const router = useRouter()
const loading = ref(false)
const keyword = ref('')
const rows = ref([])
const errText = ref('')
const okText = ref('')
const confirmingNo = ref('')

function errMsgOf(e) {
  return weighError(e?.response?.data?.message || e?.message, tt) || tt('操作失败')
}

async function load() {
  if (!canQuery.value) return
  loading.value = true
  errText.value = ''
  try {
    rows.value = await loadUnconfirmed(keyword.value)
  } catch (e) {
    rows.value = []
    errText.value = errMsgOf(e)
  } finally {
    loading.value = false
  }
}

/** 确认:签名动作 → 先二次确认;成功后该行从列表里移除(不需要整表重拉) */
async function confirm(d) {
  const no = String(d?.['单据编号'] || '').trim()
  if (!canConfirm.value || !no || !d.件数 || confirmingNo.value) return
  try {
    await ElMessageBox.confirm(
      tt('确认后「确认人」记为你,并把这张单标记为已确认(列表里不再显示)。确定确认?') + `\n${no}`,
      tt('确认混料单'),
      { confirmButtonText: tt('确定确认'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  confirmingNo.value = no
  errText.value = ''
  okText.value = ''
  try {
    const r = await apiConfirm(no)
    if (r['是否已确认过']) {
      ElMessage.warning(`${tt('这张单已被')} ${r['确认人'] || ''} ${tt('确认过')}`)
    } else {
      ElMessage.success(`${tt('已确认')}:${no}`)
      okText.value = `${tt('已确认')}:${no} · ${tt('确认人')} ${r['确认人'] || ''}`
    }
    rows.value = rows.value.filter((x) => String(x['单据编号']) !== no)
    setTimeout(() => { if (String(okText.value).startsWith(tt('已确认'))) okText.value = '' }, 2600)
  } catch (e) {
    errText.value = errMsgOf(e)
  } finally {
    confirmingNo.value = ''
  }
}

function openWeigh(no) {
  if (no) router.push({ path: '/panelx/list/MOBILE_SEMI_PRINT/doc', query: { docNo: no, from: 'mix' } })
}

function openDoc(no) {
  const v = String(no || '').trim()
  if (!v) return
  router.push({ path: '/panelx/list/MOBILE_MIX_SCAN/doc', query: { docNo: v } })
}

onMounted(load)

/** keep-alive:从明细页回来时重拉(别人可能刚提交了新单) */
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  load()
})
</script>

<style scoped>
/* 与「扫码混料」列表页同一套视觉语言(灰底 + 顶栏 + 卡片 + 行卡片) */
.mc {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 0 0 16px;
  background: var(--el-bg-color-page);
  min-height: calc(100vh - 130px);
}
.mc * { box-sizing: border-box; }
.mc-top {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 14px; background: #fff; border-bottom: 1px solid var(--el-border-color-lighter);
}
.mc-head { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.mc-title { font-size: 16px; font-weight: 600; }
.mc-sub { font-size: 12px; color: var(--el-text-color-secondary); }
.mc-refresh { margin-left: auto; flex: none; }
.mc-err, .mc-ok { margin: 8px 14px 0; padding: 8px 12px; border-radius: 6px; font-size: 13px; }
.mc-err { color: #c45656; background: #fef0f0; border: 1px solid #fbc4c4; }
.mc-ok { color: #2f7d55; background: #f0f9eb; border: 1px solid #c2e7b0; }
.mc-card {
  margin: 10px 14px 0; background: #fff; border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px; padding: 10px 12px;
}
.mc-sec {
  display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; margin-bottom: 8px;
}
.mc-sec-num { font-size: 12px; font-weight: 400; color: var(--el-text-color-secondary); }
.mc-row { display: flex; gap: 8px; }
.mc-row :deep(.el-input) { flex: 1; min-width: 0; }
.mc-empty { font-size: 13px; color: var(--el-text-color-secondary); padding: 18px 4px; }
.mc-hint { margin: 6px 0 0; font-size: 12px; color: var(--el-text-color-placeholder); }
.mc-doc {
  border: 1px solid var(--el-border-color-lighter); border-radius: 8px; padding: 9px 10px; margin-bottom: 8px;
  background: #fcfdfe;
}
.mc-doc-l1 { display: flex; align-items: center; gap: 8px; }
.mc-doc-no { font-size: 14px; font-weight: 700; letter-spacing: .2px; }
.mc-doc-state { font-size: 11px; color: #b88230; background: #fdf6ec; border: 1px solid #f5dab1; border-radius: 999px; padding: 1px 8px; }
.mc-doc-l2 { display: flex; align-items: baseline; gap: 10px; margin-top: 2px; font-size: 12px; }
.mc-doc-wo { color: var(--el-text-color-regular); }
.mc-doc-t { color: var(--el-text-color-secondary); }
.mc-doc-l3, .mc-doc-l4 { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 4px; font-size: 12px; color: var(--el-text-color-regular); }
.mc-doc-l3 > span, .mc-doc-l4 > span { display: inline-flex; align-items: baseline; gap: 3px; min-width: 0; }
.mc-doc-l3 i, .mc-doc-l4 i { font-style: normal; color: var(--el-text-color-placeholder); }
.mc-warn { color: #b88230; }
.mc-doc-l5 { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.mono { font-family: Consolas, 'Courier New', monospace; }
</style>
