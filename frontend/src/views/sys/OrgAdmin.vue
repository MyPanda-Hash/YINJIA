<!-- OrgAdmin.vue — 组织架构（仅管理员）：部门树 + 用户管理（分配角色/部门）+ 角色管理（面板勾选、审批权限） -->
<template>
  <div class="org-wrap">
    <!-- 左：部门 -->
    <div class="org-col dept">
      <div class="col-head">
        <span class="col-title">{{ tt('部门') }}</span>
        <el-button type="primary" size="small" @click="newDept(0)">{{ tt('新增部门') }}</el-button>
      </div>
      <el-tree
        class="dept-tree"
        :data="deptTree"
        node-key="id"
        :props="{ label: 'deptName', children: 'children' }"
        highlight-current
        :expand-on-click-node="false"
        @node-click="onDeptClick"
      >
        <template #default="{ data }">
          <div class="dept-node">
            <span>{{ data.deptName }}</span>
            <span class="dept-ops" @click.stop>
              <el-button size="small" link type="primary" @click="newDept(data.id)">+{{ tt('子') }}</el-button>
              <el-button size="small" link type="primary" @click="editDept(data)">{{ tt('改') }}</el-button>
              <el-button v-if="data.id !== 1" size="small" link type="danger" @click="delDept(data)">{{ tt('删') }}</el-button>
            </span>
          </div>
        </template>
      </el-tree>
      <div class="col-tip">{{ tt('支持多级部门；「+子」新增下级部门') }}</div>
    </div>

    <!-- 中：用户 -->
    <div class="org-col users">
      <div class="col-head">
        <span class="col-title">{{ tt('用户（组织调整）') }}</span>
        <span class="col-head-btns">
          <el-button size="small" :disabled="!userSel.length" @click="batchRoleVisible = true">{{ tt('批量分配角色') }}({{ userSel.length }})</el-button>
          <el-button type="primary" size="small" @click="openUser()">{{ tt('新增用户') }}</el-button>
        </span>
      </div>
      <el-table :data="users" size="small" border height="620" highlight-current-row @row-click="openUser" @selection-change="onUserSel">
        <el-table-column type="selection" width="38" :selectable="(row) => !row.isAdmin" />
        <el-table-column prop="userName" :label="tt('账号')" width="100" />
        <el-table-column prop="realName" :label="tt('姓名')" min-width="80" />
        <el-table-column :label="tt('部门')" min-width="110">
          <template #default="{ row }">{{ row.deptName || '-' }}</template>
        </el-table-column>
        <el-table-column :label="tt('角色')" min-width="100">
          <template #default="{ row }">{{ row.roleName || '-' }}</template>
        </el-table-column>
        <el-table-column :label="tt('状态')" width="64" align="center">
          <template #default="{ row }">
            <el-tag :type="row.enabled ? 'success' : 'info'" size="small">{{ row.enabled ? tt('启用') : tt('停用') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="tt('操作')" width="104" align="center">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click.stop="openUser(row)">{{ tt('编辑') }}</el-button>
            <el-button v-if="canDelUser(row)" size="small" link type="danger" @click.stop="delUser(row)">{{ tt('删除') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="col-tip">{{ tt('点击用户行可分配部门 / 角色 / 启停用') }}{{ tt('；管理员账号与当前登录账号不可删除') }}</div>
    </div>

    <!-- 右：角色与面板权限 -->
    <div class="org-col roles">
      <div class="col-head">
        <span class="col-title">{{ tt('角色与面板权限') }}</span>
        <el-button type="primary" size="small" @click="newRoleVisible = true">{{ tt('创建角色') }}</el-button>
      </div>
      <el-table ref="roleTableRef" :data="roles" size="small" border height="200" highlight-current-row @current-change="onRoleSelect">
        <el-table-column prop="roleName" :label="tt('角色名称')" min-width="110" />
        <el-table-column prop="roleCode" :label="tt('编码')" width="100" />
        <el-table-column :label="tt('类型')" width="64" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.isAdmin" type="danger" size="small">{{ tt('超级') }}</el-tag>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column :label="tt('操作')" width="56" align="center">
          <template #default="{ row }">
            <el-button v-if="!row.isAdmin" size="small" link type="danger" @click.stop="delRole(row)">{{ tt('删除') }}</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="selRole" class="perm-box">
        <div class="perm-head">
          <!-- 返回:退出权限配置态、回到三列布局(2026-10-15 用户报「变成上下模式退不回去,只能退出网页再进来」)。
               必须**同时清掉角色表的 currentRow** —— el-table 的 current-change 对"再点同一行"不触发,
               只清 selRole 的话,返回后点原来那个角色**再也打不开**了。 -->
          <el-button size="small" link type="primary" class="perm-back" @click="closeRolePerms">← {{ tt('返回') }}</el-button>
          「{{ selRole.roleName }}」{{ tt('面板操作权限') }}
          <span class="perm-sub">{{ tt('（勾选对应操作权限;可见=能看到面板,其余为操作级别）') }}</span>
          <span class="perm-copy">
            {{ tt('复制自') }}
            <el-select v-model="copyFromRoleId" size="small" style="width: 130px" clearable :placeholder="tt('选择角色')">
              <el-option v-for="r in copyableRoles" :key="r.id" :label="r.roleName" :value="r.id" />
            </el-select>
            <el-button size="small" type="primary" plain :disabled="!copyFromRoleId || !panelRows.length || saving" @click="copyRolePerms">{{ tt('复制权限') }}</el-button>
          </span>
        </div>
        <div v-if="selRole.isAdmin" class="admin-tip">{{ tt('管理员为超级权限：默认拥有全部操作权限，无需配置。') }}</div>
        <template v-else>
          <div v-if="resultBanner" class="result-banner">{{ resultBanner }}</div>
          <el-collapse v-model="openGroups" class="perm-collapse">
            <!-- 框选矩形:容器内绝对定位(内容坐标),直接 DOM 更新(不走 Vue 响应式,防拖动卡顿) -->
            <div ref="rectRef" class="paint-rect" style="display: none"></div>
            <el-collapse-item v-for="g in groupedPanels" :key="g.code" :name="g.code">
              <template #title>
                <span class="g-title">{{ tt(g.name) }}</span>
                <span class="g-count">{{ g.panels.length }} {{ tt('个面板') }}</span>
                <span class="g-granted">{{ grantedOf(g) }} / {{ grantableOf(g) }}</span>
                <span class="g-actions" @click.stop>
                  <!-- 2026-10-10：组内筛选。展开模块后组内最多 28 个面板，逐个滚动查找费力；
                       输入即过滤本组行，不改变权限数据，只改可见行。 -->
                  <el-input
                    v-model="groupFilter[g.code]"
                    size="small"
                    clearable
                    :placeholder="tt('筛选面板')"
                    class="g-filter"
                    @click.stop
                    @keydown.stop
                  />
                  <el-button link size="small" type="primary" @click="setGroupPerms(g, 'all')">{{ tt('全选') }}</el-button>
                  <el-button link size="small" @click="setGroupPerms(g, 'none')">{{ tt('清空') }}</el-button>
                </span>
              </template>
              <div class="perm-table-wrap">
                <table class="perm-table" :class="{ 'mobile-perms': g.name === '手机扫码' }">
                  <thead>
                    <tr>
                      <th class="pt-panel">{{ tt('面板') }}</th>
                      <th v-for="act in actsOf(g)" :key="act.key" class="pt-act" :data-action="act.code" :title="tt(act.label)">{{ tt(act.label) }}</th>
                      <th class="pt-all">{{ tt('全选') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <template v-for="r in visiblePanels(g)" :key="r.panelCode">
                      <tr>
                        <td class="pt-panel" :title="tt(r.panelName)">{{ tt(r.panelName) }}</td>
                        <td v-for="act in actsOf(g)" :key="act.key" class="pt-act pt-sweep"
                            @mousedown.prevent="rowHasAct(r, act) && canAct(r, act.code) && startSweep(r, act.code)"
                            @mouseenter="rowHasAct(r, act) && sweepOver(r, act.code)">
                          <input
                            v-if="rowHasAct(r, act)"
                            type="checkbox"
                            class="pt-cb"
                            :checked="hasPerm(r, act.code)"
                            :disabled="!canAct(r, act.code)"
                          />
                          <span v-else class="pt-na">—</span>
                        </td>
                        <td class="pt-all">
                          <el-checkbox
                            :model-value="isAllPerms(r)"
                            @update:model-value="toggleAllPerms(r, $event)"
                          />
                        </td>
                      </tr>
                      <tr v-if="r.sampleActions.length && r === visiblePanels(g).findLast(p => p.sampleActions.length)" class="sample-stock-perms">
                        <td class="pt-panel">{{ tt('样品生单') }}</td>
                        <td :colspan="actsOf(g).length + 1">
                          <label v-for="grant in sampleGrants" :key="grant.code">
                            <input type="checkbox" :data-action="grant.code" :checked="grant.checked"
                                   :indeterminate.prop="grant.mixed" :disabled="grant.disabled" @change="grant.set($event.target.checked)" />
                            {{ tt(grant.label) }}
                          </label>
                          <span>{{ tt('开发与非开发样品共用，仅适用于已勾选可见的申请单。') }}</span>
                          <span v-if="sampleGrants.some(a => a.mixed)">{{ tt('半选表示原权限不一致，重新勾选可统一。') }}</span>
                          <span>{{ tt('生单还需对应出入库单的可见和新增权限。') }}</span>
                        </td>
                      </tr>
                    </template>
                    <tr v-if="!visiblePanels(g).length">
                      <td class="pt-empty" :colspan="actsOf(g).length + 2">{{ tt('无匹配面板') }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </el-collapse-item>
          </el-collapse>
          <div class="perm-actions">
            <el-button type="primary" size="small" :disabled="!panelRows.length" :loading="saving" @click="savePanels">{{ tt('保存面板权限') }}</el-button>
            <el-button size="small" @click="loadRolePanels(selRole)">{{ tt('刷新') }}</el-button>
            <span class="paint-tip">{{ tt('提示：按住左键拖动框选，批量勾选/取消经过的权限') }}</span>
          </div>
        </template>
      </div>
    </div>

    <!-- 批量分配角色 -->
    <el-dialog v-model="batchRoleVisible" :title="tt('批量分配角色')" width="380px" append-to-body>
      <div class="batch-tip">{{ tt('已选') }} {{ userSel.length }} {{ tt('个用户（管理员账号自动跳过）') }}</div>
      <el-select v-model="batchRoleId" clearable style="width: 100%" :placeholder="tt('选择目标角色')">
        <el-option v-for="r in roles.filter((x) => !x.isAdmin)" :key="r.id" :label="r.roleName" :value="r.id" />
      </el-select>
      <template #footer>
        <el-button @click="batchRoleVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" @click="applyBatchRole">{{ tt('确定') }}</el-button>
      </template>
    </el-dialog>

    <!-- 新增/编辑部门 -->
    <el-dialog v-model="deptVisible" :title="editingDept ? tt('编辑部门') : tt('新增部门')" width="360px" append-to-body>
      <el-form label-width="80px">
        <el-form-item :label="tt('上级部门')">
          <el-tree-select v-model="deptForm.parentId" :data="deptSelectData" check-strictly clearable style="width: 100%" />
        </el-form-item>
        <el-form-item :label="tt('部门名称')" required>
          <el-input v-model="deptForm.deptName" :placeholder="tt('如 车间 / 质检部')" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="deptVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="savingDept" @click="saveDept">{{ tt('保存') }}</el-button>
      </template>
    </el-dialog>

    <!-- 新增/编辑用户 -->
    <el-dialog v-model="userVisible" :title="(editingUser ? tt('编辑用户：') + editingUser.userName : tt('新增用户'))" width="min(420px, 95vw)" append-to-body>
      <el-form label-width="80px">
        <el-form-item :label="tt('账号')" required>
          <el-input v-model="userForm.userName" :disabled="!!editingUser" :placeholder="tt('登录账号')" />
        </el-form-item>
        <el-form-item :label="tt('姓名')">
          <el-input v-model="userForm.realName" :placeholder="tt('真实姓名')" />
        </el-form-item>
        <!-- 密码：新建必填；编辑时由「重置密码」开关控制(2026-10-15)。
             原先这里写死 `v-if="!editingUser"` —— 编辑保存时 password 恒为空串，后端
             SysAdminService:148 以 isBlank() 判定「保持原口令」⇒ 管理员**无法重置他人密码**，
             且不报任何错。开关默认关 = 不动口令，避免"只想改个姓名却把口令改了"。 -->
        <el-form-item v-if="!editingUser" :label="tt('密码')" required>
          <el-input v-model="userForm.password" type="password" show-password :placeholder="tt('默认 123456')" />
        </el-form-item>
        <template v-else>
          <el-form-item :label="tt('重置密码')">
            <el-switch v-model="userForm.resetPassword" />
          </el-form-item>
          <el-form-item v-if="userForm.resetPassword" :label="tt('新密码')" required>
            <el-input v-model="userForm.password" type="password" show-password
                      :placeholder="tt('新密码')" />
          </el-form-item>
        </template>
        <el-form-item :label="tt('部门')">
          <el-tree-select v-model="userForm.deptId" :data="deptSelectData" check-strictly clearable style="width: 100%" />
        </el-form-item>
        <!-- 生产车间(9.29 批次③「排产界面按车间过滤」):账号车间 → 排产界面只出本车间产线;留空=不受限 -->
        <el-form-item :label="tt('生产车间')">
          <el-select v-model="userForm.workshop" :placeholder="tt('留空=不受限(计划组/管理员)')" clearable filterable style="width: 100%">
            <el-option v-for="w in workshops" :key="w" :label="w" :value="w" />
          </el-select>
        </el-form-item>
        <el-form-item :label="tt('角色')">
          <el-select v-model="userForm.roleId" :placeholder="tt('选择角色')" clearable style="width: 100%">
            <el-option v-for="r in roles" :key="r.id" :label="r.roleName" :value="r.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="tt('启用')">
          <el-switch v-model="userForm.enabled" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="userVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="savingUser" @click="saveUser">{{ tt('保存') }}</el-button>
      </template>
    </el-dialog>

    <!-- 创建角色 -->
    <el-dialog v-model="newRoleVisible" :title="tt('创建角色')" width="400px" append-to-body>
      <el-form label-width="80px">
        <el-form-item :label="tt('角色编码')" required>
          <el-input v-model="roleForm.roleCode" placeholder="operator / workshop" />
        </el-form-item>
        <el-form-item :label="tt('角色名称')" required>
          <el-input v-model="roleForm.roleName" :placeholder="tt('如 车间操作员')" />
        </el-form-item>
        <el-form-item :label="tt('备注')">
          <el-input v-model="roleForm.remark" :placeholder="tt('说明该角色的职责范围')" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="newRoleVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="savingRole" @click="saveRole">{{ tt('创建') }}</el-button>
      </template>
    </el-dialog>

    <!-- 拖动框选跟随提示(直接 DOM 更新;矩形本体在 .perm-collapse 内部,受容器裁剪) -->
    <div ref="badgeRef" class="paint-badge" style="display: none"></div>
  </div>
</template>

<script setup>
import { sampleStockRoleActions, sharedSampleGrants, isSampleStockGrant } from '@core/views/sampleStock'
import { groupActs, rowHasAct } from '@/business/permissionColumns'
import { ref, reactive, computed, onMounted, onBeforeUnmount, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { unwrapStrict } from '@core/panel-engine'
import { useUserStore } from '@/stores/user'
import { tt } from '@/i18n'
import { buildUserSaveBody, emptyUserForm, REASON_LABEL, toSwitchEnabled } from '@core/sys/userForm'
import PermRow from './PermRow.vue'

const user = useUserStore()

// YINJIA-MES 适配:面板模块分组由后端按真实模块(yj_panel.module_group,
// 对齐 HSDZ permission.GROP)返回,前端不再硬编码 light-mes 面板清单
const panelModules = ref([])
const openGroups = ref([])
const permActions = ref([])  // [['view','可见'],['query','查询'],...]
// 组内筛选关键字:模块 code -> 关键字(2026-10-10)
const groupFilter = ref({})

function applyPanelModules(modules, actions) {
  panelModules.value = (modules || []).filter((m) => (m.panels || []).length)
  // 2026-10-10:分组默认折叠(原先全量展开,124 个面板一次铺开导致盲选/卡顿);
  // 分组名由后端按导航一级模块归并返回(ReportService.navGroup)
  openGroups.value = []
  groupFilter.value = {}
  permActions.value = actions || []
}

// 组内可见行:按关键字过滤(面板名 / 面板编码,忽略大小写)。
// 只影响渲染的行,不触碰 permsSet——被筛掉的行权限原样保留,保存时仍按全部行提交。
// 传空关键字即全量(默认),故未输入时与改前行为完全一致。
function visiblePanels(g) {
  const kw = (groupFilter.value[g.code] || '').trim().toLowerCase()
  if (!kw) return g.panels
  return g.panels.filter((r) =>
    String(r.panelName || '').toLowerCase().includes(kw) ||
    String(r.panelCode || '').toLowerCase().includes(kw)
  )
}

// 按模块分组渲染（行对象与 panelRows 同引用，勾选联动保存）
const groupedPanels = computed(() => {
  const rowsByCode = {}
  for (const r of panelRows.value) rowsByCode[r.panelCode] = r
  const buckets = panelModules.value.map((m) => ({
    code: m.code,
    name: m.name,
    panels: (m.panels || []).map((p) => rowsByCode[p.panelCode]).filter(Boolean),
  }))
  const known = new Set(buckets.flatMap((b) => b.panels.map((p) => p.panelCode)))
  const other = { code: 'other', name: '其他', panels: panelRows.value.filter((r) => !known.has(r.panelCode)) }
  return other.panels.length ? buckets.concat(other) : buckets
})

// ---- 操作权限工具(行对象 permsSet 为 Set;动作集按行,文件面板 8 项/通用面板 11 项) ----
/** 组内动作列缓存(computed 一次),避免每格每轮渲染重算并集导致卡顿 */
const groupActsMap = computed(() => {
  const m = {}
  for (const g of groupedPanels.value) m[g.code] = groupActs(g)
  return m
})
function actsOf(g) {
  return groupActsMap.value[g.code] || []
}
/** 该格可操作:可见列恒可操作,其余需先勾可见 */
function canAct(row, code) {
  return code === 'view' || hasPerm(row, 'view')
}
// ---------- 滑动勾选:按下即切换,按住拖过多格批量套用同一状态 ----------
const sweeping = ref(false)
const sweepMode = ref(true)
function startSweep(row, code) {
  sweeping.value = true
  sweepMode.value = !hasPerm(row, code)
  togglePerm(row, code, sweepMode.value)
}
function sweepOver(row, code) {
  if (!sweeping.value || !canAct(row, code)) return
  if (hasPerm(row, code) !== sweepMode.value) togglePerm(row, code, sweepMode.value)
}
function stopSweep() {
  sweeping.value = false
}
onMounted(() => window.addEventListener('mouseup', stopSweep))
onUnmounted(() => window.removeEventListener('mouseup', stopSweep))
function hasPerm(row, code) {
  return row.permsSet ? row.permsSet.has(code) : false
}
function togglePerm(row, code, val) {
  if (!row.permsSet) row.permsSet = new Set()
  if (val) {
    if (code === 'view' && row.sampleActions.length) {
      for (const grant of sampleGrants.value) if (grant.checked) row.permsSet.add(grant.code)
    }
    row.permsSet.add(code)
    if (code !== 'view') row.permsSet.add('view') // 其他权限隐含可见
  } else {
    row.permsSet.delete(code)
    if (code === 'view') row.permsSet.clear() // 取消可见则清空全部
  }
}
function isAllPerms(row) {
  return (row.actions || []).length > 0 && row.actions.every((a) => row.permsSet && row.permsSet.has(a[0]))
}
function toggleAllPerms(row, val) {
  if (val) {
    togglePerm(row, 'view', true)
    for (const [code] of row.actions) row.permsSet.add(code)
  } else {
    row.permsSet = new Set()
  }
}
function setGroupPerms(g, mode) {
  for (const r of g.panels) toggleAllPerms(r, mode === 'all')
  if (g.panels.some(r => r.sampleActions.length)) {
    for (const grant of sampleGrants.value) grant.set(mode === 'all')
  }
  refreshHeadMarks()
}

// ---- 组头已勾计数(2026-09-28):勾选进度即时反馈,防盲选 ----
function grantedOf(g) {
  let n = 0
  for (const r of g.panels) for (const a of r.actions || []) if (hasPerm(r, a[0])) n++
  return n
}
function grantableOf(g) {
  let n = 0
  for (const r of g.panels) n += (r.actions || []).length
  return n
}

// ---- 拖动框选:按住左键拉出矩形,框内格子实时应用按下格的状态;框缩小则实时回退 ----
// 语义:pointerdown 切换按下格并记下"涂选值"(单击=只切换该格,无反馈标识);
// 移动超过阈值后出现框选矩形,矩形当前覆盖到的格子应用涂选值,退出覆盖的格恢复拖动前状态
// —— 最终结果恒等于松手时框住的格子,与常规框选体验一致。
// 滚动:拖动中指针到达滚动容器上下边缘自动滚动;滚轮滚动同样实时跟进(锚点按内容坐标存储)。
// 性能:拖动周期内的一切 UI(显隐/矩形/徽标/面板 painting 类/列头三态)全部直接操作 DOM,
// 不经 Vue 响应式——否则按下/松手/每次移动都会触发本组件(744 格+部门树+用户表+130 个
// 下拉列头)全量重渲染,dev 模式单次 ~300ms,是拖动卡顿的根因。
const ALL_COL = '__all__'
const rectRef = ref(null)
const badgeRef = ref(null)
const paint = {
  active: false, moved: false, col: '', value: false, count: 0,
  x: 0, y: 0,   // 当前指针(视口坐标)
  ax: 0, ay: 0, // 按下锚点(视口坐标,每帧由内容坐标换算——滚动时跟随内容)
  rx: 0, ry: 0, // 矩形随指针移动的当前角(视口坐标)
  acy: 0,       // 按下锚点的纵向内容坐标(相对滚动容器内容原点,滚动不变)
}
let paintCells = []       // 全部可涂格 {panel,col,x,y,w,h}(按下时收集)
let panelRowMap = new Map() // panelCode -> 行对象(拖动期查表,避免逐格线性扫描)
let dragOrig = new Map()  // 本次拖动改过状态的格 → 拖动前状态(框缩小时实时回退)
let paintRaf = 0
let paintScrollEl = null  // 拖动目标所在的纵向滚动容器(边缘自动滚动作用对象)
let paintHostEl = null    // 矩形渲染宿主(.perm-collapse,容器内绝对定位 + 裁剪)
let paintBoxEl = null     // .perm-box(painting 类的直接开关)
let autoScrollRaf = 0
const AUTOSCROLL_EDGE = 28  // 距容器边缘多少像素触发自动滚动
const AUTOSCROLL_STEP = 9   // 每帧基础滚动量(px,按深入边缘比例加速)
function trailKey(panelCode, col) {
  return panelCode + ':' + col
}
function colLabel(col) {
  if (col === ALL_COL) return tt('全选')
  const act = permActions.value.find((a) => a[0] === col)
  return act ? tt(act[1]) : col
}
/** 滚动容器层级补偿(2026-09-28 修):滚动结构改为每组 wrap 独立滚动后,
 *  锚点/矩形的纵向换算除宿主(collapse,现不滚)外,还要减去按下时所在 wrap 的滚动量 ——
 *  否则 wrap 滚轮滚动时框选矩形与锚点格漂移。 */
function hostScrollExtra() {
  return paintScrollEl && paintScrollEl !== paintHostEl ? paintScrollEl.scrollTop : 0
}
/** 由内容坐标换算锚点的视口纵坐标(容器自身滚动/页面滚动均自动跟随) */
function anchorViewportY() {
  if (!paintHostEl) return paint.ay
  const r = paintHostEl.getBoundingClientRect()
  return r.top + (paint.acy - paintHostEl.scrollTop - hostScrollExtra())
}
/** 找 td 的最近纵向可滚动祖先(如权限分组的 .perm-collapse) */
function findScrollContainer(el) {
  let p = el && el.parentElement
  while (p) {
    const s = getComputedStyle(p)
    if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p
    p = p.parentElement
  }
  return null
}
function cellState(row, col) {
  return col === ALL_COL ? isAllPerms(row) : hasPerm(row, col)
}
function setCellState(row, col, val) {
  if (col === ALL_COL) toggleAllPerms(row, val)
  else togglePerm(row, col, val)
}
function collectPaintCells() {
  paintCells = []
  panelRowMap = new Map(panelRows.value.map((r) => [r.panelCode, r]))
  document.querySelectorAll('.perm-box .perm-table tbody td[data-col]').forEach((td) => {
    const r = td.getBoundingClientRect()
    paintCells.push({ panel: td.dataset.panel, col: td.dataset.col, x: r.x, y: r.y, w: r.width, h: r.height })
  })
}
/** 矩形/徽标的直接 DOM 同步(高频路径,不经 Vue 响应式) */
function syncPaintUi() {
  if (rectRef.value && paintHostEl) {
    const r = paintHostEl.getBoundingClientRect()
    // 渲染盒与容器可视区取交集:布局级钳制,不产生横向滚动条,绝不超出面板
    const vx1 = Math.max(Math.min(paint.ax, paint.rx), r.left)
    const vx2 = Math.min(Math.max(paint.ax, paint.rx), r.left + paintHostEl.clientWidth)
    const vy1 = Math.max(Math.min(paint.ay, paint.ry), r.top)
    const vy2 = Math.min(Math.max(paint.ay, paint.ry), r.top + paintHostEl.clientHeight)
    const s = rectRef.value.style
    s.left = (vx1 - r.left) + 'px'
    s.width = Math.max(0, vx2 - vx1) + 'px'
    s.top = (vy1 - r.top + paintHostEl.scrollTop + hostScrollExtra()) + 'px'
    s.height = Math.max(0, vy2 - vy1) + 'px'
  }
  if (badgeRef.value) {
    badgeRef.value.style.left = (paint.x + 14) + 'px'
    badgeRef.value.style.top = (paint.y + 18) + 'px'
    badgeRef.value.textContent = (paint.value ? tt('勾选') : tt('取消')) + ' ' + colLabel(paint.col) + ' · ' + paint.count
  }
}
function processPaintRect() {
  paintRaf = 0
  if (!paint.active || !paint.moved) return
  paint.ay = anchorViewportY() // 滚动后锚点跟随内容(矩形不漂移)
  const x1 = Math.min(paint.ax, paint.rx)
  const x2 = Math.max(paint.ax, paint.rx)
  const y1 = Math.min(paint.ay, paint.ry)
  const y2 = Math.max(paint.ay, paint.ry)
  const covered = new Set()
  for (const c of paintCells) {
    // 框选语义:格子盒子与框选矩形相交即命中(中心点判定会因亚像素取整漏掉边界格)
    if (c.x + c.w < x1 || c.x > x2 || c.y + c.h < y1 || c.y > y2) continue
    const key = trailKey(c.panel, c.col)
    covered.add(key)
    const row = panelRowMap.get(c.panel)
    if (!row || cellState(row, c.col) === paint.value) continue
    if (!dragOrig.has(key)) dragOrig.set(key, { panel: c.panel, col: c.col, val: cellState(row, c.col) })
    setCellState(row, c.col, paint.value)
  }
  // 实时回退:本次拖动改过、现已退出框内的格恢复拖动前状态
  for (const [key, o] of dragOrig) {
    if (covered.has(key)) continue
    const row = panelRowMap.get(o.panel)
    if (row && cellState(row, o.col) !== o.val) setCellState(row, o.col, o.val)
    dragOrig.delete(key)
  }
  paint.count = covered.size
  syncPaintUi()
}
function scheduleProcess() {
  // rAF 节流:每帧最多重算一次(高频鼠标/触控下避免重复全量遍历造成卡顿)
  if (!paintRaf) paintRaf = requestAnimationFrame(processPaintRect)
}
/** 拖动期间持续运行:指针贴近/越过滚动容器上下边缘时按比例自动滚动 */
function autoScrollTick() {
  autoScrollRaf = 0
  if (!paint.active) return
  const el = paintScrollEl
  if (el && paint.moved) {
    const r = el.getBoundingClientRect()
    let d = 0
    if (paint.y < r.top + AUTOSCROLL_EDGE) {
      d = -AUTOSCROLL_STEP * Math.min(1, (r.top + AUTOSCROLL_EDGE - paint.y) / AUTOSCROLL_EDGE)
    } else if (paint.y > r.bottom - AUTOSCROLL_EDGE) {
      d = AUTOSCROLL_STEP * Math.min(1, (paint.y - (r.bottom - AUTOSCROLL_EDGE)) / AUTOSCROLL_EDGE)
    }
    if (d) {
      const before = el.scrollTop
      el.scrollTop = before + d
      if (el.scrollTop !== before) {
        collectPaintCells() // 滚动改变格子视口坐标,刷新几何后立即重算
        scheduleProcess()
      }
    }
  }
  autoScrollRaf = requestAnimationFrame(autoScrollTick)
}
function onPaintDown(row, col, e) {
  if (e.button !== 0) return
  e.preventDefault() // 禁止拖选时触发文本选择/原生点击
  paint.active = true
  paint.moved = false
  paint.col = col
  paint.value = col === ALL_COL ? !isAllPerms(row) : !hasPerm(row, col)
  paint.count = 0
  paint.ax = paint.rx = paint.x = e.clientX
  paint.ay = paint.ry = paint.y = e.clientY
  dragOrig.clear()
  setCellState(row, col, paint.value) // 单击=只切换该格(此时 moved=false,无反馈标识)
  collectPaintCells()
  // 锚点内容坐标 + 滚动容器(边缘自动滚动);无滚动容器时自动滚动自然失效
  paintScrollEl = findScrollContainer(e.currentTarget)
  paintHostEl = e.currentTarget.closest('.perm-collapse') || null
  paintBoxEl = e.currentTarget.closest('.perm-box') || null
  if (paintHostEl) {
    paint.acy = e.clientY - paintHostEl.getBoundingClientRect().top + paintHostEl.scrollTop
  }
  if (!autoScrollRaf) autoScrollRaf = requestAnimationFrame(autoScrollTick)
}
/** 框选 UI(矩形/徽标/painting 类)显隐:直接 DOM,不走 Vue 响应式 */
function setPaintUiVisible(v) {
  if (rectRef.value) rectRef.value.style.display = v ? 'block' : 'none'
  if (badgeRef.value) badgeRef.value.style.display = v ? 'block' : 'none'
  if (paintBoxEl) paintBoxEl.classList.toggle('painting', v)
}
function onPaintMove(e) {
  if (!paint.active) return
  paint.x = e.clientX
  paint.y = e.clientY
  if (!paint.moved) {
    // 位移超过阈值才认定拖动:普通单击不出现框选矩形/徽标/轨迹
    if (Math.hypot(e.clientX - paint.ax, e.clientY - paint.ay) < 4) return
    paint.moved = true
    setPaintUiVisible(true)
    syncPaintUi() // 显示前先就位(零尺寸矩形+徽标),避免首帧闪跳
  }
  paint.rx = e.clientX
  paint.ry = e.clientY
  scheduleProcess()
}
function onPaintUp() {
  if (!paint.active) return
  if (autoScrollRaf) { cancelAnimationFrame(autoScrollRaf); autoScrollRaf = 0 }
  if (paintRaf) { cancelAnimationFrame(paintRaf); paintRaf = 0 }
  if (paint.moved) processPaintRect() // 松开前补算:最终状态=松手时矩形覆盖
  paint.active = false
  setPaintUiVisible(false)
  dragOrig.clear()
  paintCells = []
  paintScrollEl = null
  paintHostEl = null
  paintBoxEl = null
  refreshHeadMarks() // 列头三态取松手后的最新值(直接 DOM,不触发重渲染)
}
function onPaintScroll() {
  // 拖动中滚动(滚轮/触摸板/程序滚动):格子视口坐标变化,刷新几何并重算覆盖
  // (锚点存内容坐标,processPaintRect 内自动换算回视口——矩形跟随内容不漂移)
  if (paint.active && paint.moved) {
    collectPaintCells()
    scheduleProcess()
  }
}

// ---- 列头三态下拉:全勾✓/部分"−"/全空(无标) → 菜单批量设置仅作用于当前模块分组 ----
// 性能:三态标记永远读"快照缓存"(普通 Map,非响应式)——thead 不实时依赖行 permsSet,
// 否则任何一格变更都会把 OrgAdmin(整个页面,dev 模式单次渲染 ~300ms)拉进重渲染。
// 缓存在权限变化点(拖动起止/菜单命令/分组按钮/载入)由 refreshHeadMarks() 重建,
// 并直接同步到 DOM(130 个标记节点,<1ms);菜单打开时弹层按当前缓存惰性渲染,天然新鲜。
let headMarkCache = new Map() // 分组 panels 数组 -> col -> {mark, cls, text}
function buildHeadMarkCache() {
  headMarkCache = new Map()
  const cols = [ALL_COL, ...permActions.value.map((a) => a[0])]
  for (const g of groupedPanels.value) {
    const m = new Map()
    for (const c of cols) {
      const n = colCount(g.panels, c)
      const total = g.panels.length
      m.set(c, {
        mark: n === 0 ? '' : n === total ? '✓' : '−',
        cls: n === 0 ? '' : n === total ? 'is-all' : 'is-part',
        text: n + '/' + total + ' ' + tt('已选'),
      })
    }
    headMarkCache.set(g.panels, m)
  }
}
/** 重建三态快照并直接同步到列头 DOM(不经 Vue 重渲染) */
function refreshHeadMarks() {
  buildHeadMarkCache()
  const items = document.querySelectorAll('.perm-collapse .el-collapse-item')
  groupedPanels.value.forEach((g, idx) => {
    const table = items[idx] && items[idx].querySelector('.perm-table')
    const m = headMarkCache.get(g.panels)
    if (!table || !m) return
    table.querySelectorAll('thead th[data-col]').forEach((th) => {
      const info = m.get(th.dataset.col)
      if (!info) return
      const caret = th.querySelector('.pt-head-caret')
      if (caret) {
        caret.classList.toggle('is-all', info.cls === 'is-all')
        caret.classList.toggle('is-part', info.cls === 'is-part')
      }
      const mark = th.querySelector('.pt-head-mark')
      if (mark) mark.textContent = info.mark
    })
  })
}
function colCount(panels, col) {
  if (col === ALL_COL) return panels.filter((r) => isAllPerms(r)).length
  return panels.filter((r) => hasPerm(r, col)).length
}
function colMark(panels, col) {
  const m = headMarkCache.get(panels)
  return (m && m.get(col) && m.get(col).mark) || ''
}
function colStateClass(panels, col) {
  const m = headMarkCache.get(panels)
  return (m && m.get(col) && m.get(col).cls) || ''
}
function colCountText(panels, col) {
  const m = headMarkCache.get(panels)
  return (m && m.get(col) && m.get(col).text) || ''
}
function setCol(panels, col, val) {
  let changed = 0
  for (const r of panels) {
    // 全选列:行有任意权限即视为"已选"(清空=清掉整行);普通列:按该列权限判断
    const cur = col === ALL_COL ? (!!r.permsSet && r.permsSet.size > 0) : hasPerm(r, col)
    if (cur === val) continue
    if (col === ALL_COL) toggleAllPerms(r, val)
    else togglePerm(r, col, val)
    changed++
  }
  return changed
}
function colClearMsg(col) {
  return tt('即将清空当前角色下所有面板的【{act}】权限').replace('{act}', colLabel(col))
}
function onHeadCommand(cmd, col, panels) {
  if (cmd === 'all') {
    const n = setCol(panels, col, true)
    showBanner(tt('已为{n}个面板开启【{act}】权限').replace('{n}', String(n)).replace('{act}', colLabel(col)))
  } else {
    ElMessage.info(colClearMsg(col)) // 清空属破坏性操作:执行前轻提示
    const n = setCol(panels, col, false)
    showBanner(tt('已清空{n}个面板的【{act}】权限').replace('{n}', String(n)).replace('{act}', colLabel(col)))
  }
  refreshHeadMarks()
}

// ---- 批量操作结果反馈:浅绿色横幅(4 秒自动消退) ----
const resultBanner = ref('')
let bannerTimer = null
function showBanner(text) {
  resultBanner.value = text
  if (bannerTimer) clearTimeout(bannerTimer)
  bannerTimer = setTimeout(() => { resultBanner.value = '' }, 4000)
}

const deptTree = ref([])
const deptVisible = ref(false)
const editingDept = ref(null)
const savingDept = ref(false)
const deptForm = reactive({ id: null, parentId: 0, deptName: '' })

const users = ref([])
const roles = ref([])

// ---------- 用户批量分配角色 ----------
const userSel = ref([])
function onUserSel(rows) {
  userSel.value = rows || []
}
const batchRoleVisible = ref(false)
const batchRoleId = ref(null)
// 登录仅区分 user/admin。角色调整完成后重新取本人的实际权限，刷新失败不重复提交。
function refreshPermissions() {
  return user.permissionsChanged().catch(() => ElMessage.warning(tt('刷新失败')))
}
async function applyBatchRole() {
  try {
    unwrapStrict(await request.post('/sys/user/batch-role', { userIds: userSel.value.map((u) => u.id), roleId: batchRoleId.value }))
    ElMessage.success(`${tt('已为')} ${userSel.value.length} ${tt('个用户分配角色')}`)
    batchRoleVisible.value = false
    batchRoleId.value = null
    await refreshPermissions()
    await loadUsers()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('批量分配失败'))
  }
}

// ---------- 复制角色权限(把源角色勾选载入当前编辑,保存后生效) ----------
const copyFromRoleId = ref(null)
const copyableRoles = computed(() => roles.value.filter((r) => !r.isAdmin && selRole.value && r.id !== selRole.value.id))
async function copyRolePerms() {
  const version = roleVersion
  const src = roles.value.find((r) => r.id === copyFromRoleId.value)
  if (!src) return
  try {
    await ElMessageBox.confirm(
      `${tt('将用')}「${src.roleName}」${tt('的面板权限覆盖当前编辑内容？')}${tt('保存后生效')}`,
      tt('复制权限'),
      { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
    )
  } catch (e) {
    return
  }
  try {
    const r = await request.get('/sys/role/' + src.id + '/panels')
    if (version !== roleVersion || !selRole.value || saving.value) return
    const granted = r?.data?.granted || []
    const byCode = {}
    for (const g of granted) byCode[g.panelCode] = g.perms || ''
    for (const p of panelRows.value) {
      p.permsSet = new Set((byCode[p.panelCode] || '').split(',').filter(Boolean))
    }
    ElMessage.success(`${tt('已复制')}「${src.roleName}」${tt('的权限，确认无误后请保存')}`)
  } catch (e) {
    ElMessage.error(tt('复制权限失败'))
  }
}
const selRole = ref(null)
/** 角色表实例:返回时要一并清 currentRow(否则同一个角色点不开第二次) */
const roleTableRef = ref(null)
const panelRows = ref([])
const sampleGrants = computed(() => sharedSampleGrants(panelRows.value))
let roleVersion = 0
const saving = ref(false)
const savingUser = ref(false)
const savingRole = ref(false)

const userVisible = ref(false)
const editingUser = ref(null)
const userForm = reactive(emptyUserForm())
const workshops = ref([])
const newRoleVisible = ref(false)
const roleForm = reactive({ roleCode: '', roleName: '', remark: '' })

// el-tree-select 数据（value/label/children）
const deptSelectData = computed(() => toSelect(deptTree.value))
function toSelect(nodes) {
  return (nodes || []).map((n) => ({
    value: n.id,
    label: n.deptName,
    children: n.children && n.children.length ? toSelect(n.children) : undefined,
  }))
}

async function load() {
  await Promise.all([loadDepts(), loadUsers(), loadRoles()])
}

async function loadDepts() {
  try {
    const r = await request.get('/sys/dept/tree')
    deptTree.value = r?.data || []
  } catch (e) {
    ElMessage.error(tt('部门加载失败'))
  }
}

async function loadUsers() {
  try {
    const r = await request.get('/sys/user/list')
    users.value = r?.data || []
  } catch (e) {
    ElMessage.error(tt('用户列表加载失败'))
  }
}

async function loadRoles() {
  try {
    const r = await request.get('/sys/role/list')
    roles.value = r?.data || []
  } catch (e) {
    ElMessage.error(tt('角色列表加载失败'))
  }
}

function onDeptClick() {}

function newDept(parentId) {
  editingDept.value = null
  deptForm.id = null
  deptForm.parentId = parentId
  deptForm.deptName = ''
  deptVisible.value = true
}

function editDept(d) {
  editingDept.value = d
  deptForm.id = d.id
  deptForm.parentId = d.parentId
  deptForm.deptName = d.deptName
  deptVisible.value = true
}

async function saveDept() {
  if (!deptForm.deptName.trim()) return ElMessage.warning(tt('请输入部门名称'))
  savingDept.value = true
  try {
    await request.post('/sys/dept/save', { id: deptForm.id, parentId: deptForm.parentId || 0, deptName: deptForm.deptName })
    ElMessage.success(tt('部门已保存'))
    deptVisible.value = false
    await loadDepts()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('保存失败'))
  } finally {
    savingDept.value = false
  }
}

async function delDept(d) {
  try {
    await ElMessageBox.confirm(
      tt('删除部门「{name}」？').replace('{name}', d.deptName),
      tt('提示'),
      { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
    )
  } catch (e) {
    return
  }
  try {
    await request.delete('/sys/dept/' + d.id)
    ElMessage.success(tt('部门已删除'))
    await loadDepts()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('删除失败'))
  }
}

/** 可删的账号:管理员账号与当前登录账号不给删(服务端同样拦,这里只是不显示按钮) */
function canDelUser(row) {
  return !!row && !row.isAdmin && String(row.userName) !== String(user.account || '')
}

/**
 * 删除账号(物理删除 yj_user 行)。
 * 历史单据上的制单人/审核人存的是账号与姓名**文本**,不随账号消失而改变 —— 故弹窗里明确写清
 * "历史单据记录不受影响",避免用户以为会把单据一起删掉而不敢用。
 * 确认按钮文案走 tt()(ElMessageBox 默认按钮文案来自 Element Plus 自带语言包,不随本系统切语言)。
 */
async function delUser(row) {
  try {
    await ElMessageBox.confirm(
      tt('删除账号「{name}」？删除后该账号无法再登录，历史单据上的记录不受影响。').replace('{name}', row.userName),
      tt('提示'),
      { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
    )
  } catch (e) {
    return
  }
  try {
    unwrapStrict(await request.delete('/sys/user/' + row.id))
    ElMessage.success(tt('账号已删除'))
    await refreshPermissions()
    if (editingUser.value && editingUser.value.id === row.id) editingUser.value = null
    userSel.value = []
    await loadUsers()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('删除失败'))
  }
}

function openUser(row) {
  editingUser.value = row || null
  // 先清成空表单(把上次残留的 password / 重置密码开关一起清掉),再填本行值
  Object.assign(userForm, emptyUserForm())
  userForm.userName = row?.userName || ''
  userForm.realName = row?.realName || ''
  userForm.deptId = row?.deptId ?? null
  userForm.roleId = row?.roleId ?? null
  userForm.workshop = row?.workshop || ''
  // enabled 必须归一:接口给的是字符串 "1"/"0",而 el-switch 的 active/inactive 是数字 ——
  // 不归一的话启用中的账号打开弹窗会显示成「关」,一保存就把账号停用了(2026-10-15 探针实测)
  userForm.enabled = toSwitchEnabled(row?.enabled)
  loadWorkshops()
  userVisible.value = true
}

/** 车间下拉 = 生产线档案里出现过的车间(取值域同 bs_prod_line.生产车间) */
async function loadWorkshops() {
  if (workshops.value.length) return
  try {
    const res = await request.post('/px/scheduleBoard/workshops', {})
    workshops.value = (res.data || []).map((x) => x['车间']).filter(Boolean)
  } catch { /* 不阻断 */ }
}

async function saveUser() {
  // 取数口径收敛在 core/sys/userForm.js(有单测):什么时候发 password、什么时候必须拦
  const built = buildUserSaveBody(userForm, editingUser.value?.id ?? null)
  if (!built.ok) return ElMessage.warning(tt(REASON_LABEL[built.reason]))
  savingUser.value = true
  try {
    unwrapStrict(await request.post('/sys/user/save', built.body))
    ElMessage.success(tt('用户已保存'))
    userVisible.value = false
    await refreshPermissions()
    await loadUsers()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('保存失败'))
  } finally {
    savingUser.value = false
  }
}

async function saveRole() {
  if (!roleForm.roleCode.trim() || !roleForm.roleName.trim()) return ElMessage.warning(tt('请填写编码与名称'))
  savingRole.value = true
  try {
    await request.post('/sys/role/save', { ...roleForm })
    ElMessage.success(tt('角色已创建'))
    newRoleVisible.value = false
    roleForm.roleCode = ''
    roleForm.roleName = ''
    roleForm.remark = ''
    await loadRoles()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('创建失败'))
  } finally {
    savingRole.value = false
  }
}

async function delRole(row) {
  try {
    await ElMessageBox.confirm(
      tt('删除角色「{name}」？其下用户角色将清空').replace('{name}', row.roleName),
      tt('提示'),
      { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
    )
  } catch (e) {
    return
  }
  try {
    unwrapStrict(await request.delete('/sys/role/' + row.id))
    ElMessage.success(tt('角色已删除'))
    await refreshPermissions()
    if (selRole.value && selRole.value.id === row.id) {
      selRole.value = null
      panelRows.value = []
    }
    await loadRoles()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('删除失败'))
  }
}

async function onRoleSelect(row) {
  roleVersion++
  panelRows.value = []
  copyFromRoleId.value = null
  selRole.value = row
  if (row && !row.isAdmin) await loadRolePanels(row)
}

/**
 * 退出权限配置态 → 回到最初的三列布局。
 * ⚠ 必须连 `setCurrentRow(null)` 一起做:el-table 的 `current-change` 只在"当前行发生变化"时触发,
 *   若只清 selRole 而表格仍把该行当作 current,用户返回后**再点同一个角色不会再触发**,
 *   表现为"这个角色的权限再也打不开了"(比退不回去更难查)。
 */
function closeRolePerms() {
  roleVersion++
  selRole.value = null
  roleTableRef.value?.setCurrentRow?.(null)
}

async function loadRolePanels(row) {
  const version = ++roleVersion
  panelRows.value = []
  try {
    const r = await request.get('/sys/role/' + row.id + '/panels')
    if (version !== roleVersion || selRole.value?.id !== row.id) return
    const d = unwrapStrict(r)
    applyPanelModules(d.modules, d.actions)
    const all = (d.modules || []).flatMap((m) => m.panels || [])
    const granted = d.granted || []
    const grantedPerms = {}
    for (const g of granted) grantedPerms[g.panelCode] = g.perms || ''
    panelRows.value = all.map((p) => ({
      panelCode: p.panelCode,
      panelName: p.panelName,
      hasApproval: !!p.hasApproval,
      sampleActions: sampleStockRoleActions(p),
      actions: (p.actions && p.actions.length ? p.actions : permActions.value).filter(([code]) => !isSampleStockGrant(code)),
      permsSet: new Set((grantedPerms[p.panelCode] || '').split(',').filter(Boolean)),
    }))
    buildHeadMarkCache() // 首次渲染前备好快照(thead 三态绑定读缓存)
  } catch (e) {
    ElMessage.error(tt('面板权限加载失败'))
  }
}

async function savePanels() {
  const role = selRole.value
  if (!role || role.isAdmin || !panelRows.value.length || saving.value) return
  saving.value = true
  try {
    const panels = panelRows.value
      .filter((p) => p.permsSet && p.permsSet.size > 0)
      .map((p) => ({ panelCode: p.panelCode, perms: [...p.permsSet].join(',') }))
    unwrapStrict(await request.post('/sys/role/' + role.id + '/panels', { panels }))
    ElMessage.success(tt('面板权限已保存'))
    await refreshPermissions()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || tt('保存失败'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  load()
  window.addEventListener('pointermove', onPaintMove)
  window.addEventListener('pointerup', onPaintUp)
  window.addEventListener('scroll', onPaintScroll, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPaintMove)
  window.removeEventListener('pointerup', onPaintUp)
  window.removeEventListener('scroll', onPaintScroll, true)
})
</script>

<style scoped>
.org-wrap {
  display: flex;
  gap: 12px;
  padding: 14px;
  height: 100%;
  box-sizing: border-box;
}
.org-col {
  background: #fff;
  border: 1px solid #e3e8ef;
  border-radius: 6px;
  padding: 12px;
  display: flex;
  flex-direction: column;
}
/* 2026-10-10:三栏比例 1/1.4/1.6 下 roles 栏最多约 475px,而权限矩阵 14 列固定宽
   1068px(面板 132 + 12 操作×74 + 全选 48)。三栏并列在几何上容不下该表。
   故选中角色后切为专注视图:左两栏(部门/用户)并排收在上方,权限矩阵独占整行。 */
.org-col.dept { flex: 1; min-width: 0; }
.org-col.users { flex: 1.4; min-width: 0; }
.org-col.roles { flex: 1.6; min-width: 0; }

/* 配置态:矩阵独占整行(左两栏限高,矩阵占满剩余高度) */
.org-wrap:has(.perm-box) {
  flex-wrap: wrap;
  align-content: flex-start;
}
.org-wrap:has(.perm-box) .org-col.dept,
.org-wrap:has(.perm-box) .org-col.users {
  flex: 0 0 auto;
  height: 200px;
}
.org-wrap:has(.perm-box) .org-col.dept { width: calc(38% - 6px); }
.org-wrap:has(.perm-box) .org-col.users { width: calc(62% - 6px); }
.org-wrap:has(.perm-box) .org-col.roles {
  flex: 1 0 100%;
  width: 100%;
  height: auto;
  min-height: 320px;
}
/* 配置态:角色列表压缩为单行表(选角色的入口),把高度让给下方权限矩阵 */
.org-wrap:has(.perm-box) .org-col.roles :deep(.el-table) { max-height: 220px; }
.col-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}
.col-title { font-size: 14px; font-weight: 600; color: #1c4f8a; }
.col-tip { margin-top: 8px; font-size: 12px; color: #999; }
.dept-tree { overflow: auto; flex: 1; }
.dept-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding-right: 6px;
}
.dept-ops { display: none; }
.dept-node:hover .dept-ops { display: inline-flex; gap: 2px; }
.perm-box { margin-top: 12px; border-top: 1px dashed #d0d7e3; padding-top: 10px; }
.perm-head { font-size: 13px; font-weight: 600; color: #333; margin-bottom: 8px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.perm-copy { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font-weight: 400; }
.col-head-btns { display: inline-flex; gap: 8px; }
.batch-tip { margin-bottom: 10px; font-size: 13px; color: #6b7280; }
.perm-sub { font-weight: 400; color: #888; font-size: 12px; }
.admin-tip { color: #c0392b; font-size: 12px; padding: 8px 0; }
.perm-actions { margin-top: 10px; display: flex; gap: 8px; }
/* 2026-08-25：按业务模块分组的权限配置
   2026-09-28 滚动结构修复(盲选根因):原先 .perm-collapse 限高 340px 滚 + .perm-table-wrap 70vh 再滚
   —— 双层滚动打架,thead 的 sticky 挂在内层而用户实际滚外层,列名与组头双双滚出视野。
   现改为:collapse 不滚(组头恒在表格上方),每组表格在自己的 wrap 里滚,thead sticky 生效
   —— 操作列名与模块组头在勾选全程恒可见。 */
.perm-collapse {
  position: relative; /* 框选矩形的定位宿主:矩形在容器内绝对定位,越界被裁剪 */
  border: 1px solid #e3e8ef;
  border-radius: 6px;
}
.perm-collapse :deep(.el-collapse-item__header) {
  /* EP 默认 height/min-height 均为 48px;只覆盖 height 会被 min-height:48px 顶回 48px,
     组头插入筛选框后仍占 48px 高。两者必须同时压到 34px。 */
  height: 34px;
  min-height: 34px;
  line-height: 34px;
  padding: 0 10px;
  font-size: 13px;
  font-weight: 600;
  color: #1c4f8a;
  background: #f7f9fc;
  /* 组头吸顶:多组连续展开、页面滚动时当前组头钉在面板顶部,模块说明不丢 */
  position: sticky;
  top: 0;
  z-index: 5;
}
.perm-collapse :deep(.el-collapse-item__wrap) {
  padding: 6px 10px 10px;
}
.g-count {
  font-weight: 400;
  color: #999;
  font-size: 12px;
  margin-left: 6px;
}
/* 组头已勾计数:勾选进度即时反馈,防盲选 */
.g-granted {
  font-weight: 500;
  color: #116a5b;
  font-size: 12px;
  margin-left: 8px;
  font-variant-numeric: tabular-nums;
}
.g-actions {
  margin-left: auto;
  margin-right: 14px;
  display: inline-flex;
  align-items: center;
}
/* 操作权限矩阵表 —— wrap 是唯一滚动容器:thead sticky 在此生效。
   2026-10-10:改为 fixed 布局后总宽由列宽决定，窄屏超出即在此横向滚动(首列钉左)。 */
.perm-table-wrap { overflow: auto; max-height: 50vh; }
/* 配置态:矩阵独占整行,wrap 撑高到 72vh(50vh 在专注视图下过矮,组内只能看两三行) */
.org-wrap:has(.perm-box) .perm-table-wrap { max-height: 72vh; }
.perm-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #eef1f6;
  box-shadow: 0 1px 0 #cdd5e0; /* 贴顶滚动时的列头分界线 */
}
/* 首列(面板名)钉左:横向滚动时始终知道这行是哪个面板 */
.perm-table th.pt-panel,
.perm-table td.pt-panel {
  position: sticky;
  left: 0;
  background: inherit;
}
.perm-table th.pt-panel { z-index: 3; background: #eef1f6; }
.perm-table td.pt-panel { z-index: 1; background: #fff; }
/* 行 hover:整行高亮(含钉左首列),定位行列交叉 */
.perm-table tbody tr:hover td { background: #f2f7fd; }
.perm-table tbody tr:hover td.pt-panel { background: #eaf2fb; }
.perm-table {
  width: 100%;
  min-width: 1068px; /* 面板 132 + 12 操作×74 + 全选 48;不足由此 wrap 横滚,列不被压切 */
  border-collapse: separate; /* 钉左首列+钉顶表头共存时，collapse 会让 sticky 边框丢失 */
  border-spacing: 0;
  table-layout: fixed; /* 2026-10-10:面板列曾被 12 个 min-width:40px 操作列挤成竖排 */
  font-size: 12px;
}
.perm-table th {
  border: 1px solid #e8ecf1;
  padding: 4px 6px;
  text-align: center;
  white-space: nowrap;
}
/* 面板列定宽:table-layout:fixed 下首列必须有宽度，否则退回等分被压成竖排。
   窄屏下收窄，给操作列让位。 */
.perm-table th.pt-panel,
.perm-table td.pt-panel {
  width: 168px;
  min-width: 168px;
  max-width: 168px;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 1440px) {
  .perm-table th.pt-panel,
  .perm-table td.pt-panel { width: 132px; min-width: 132px; max-width: 132px; }
}
/* 面板名过长时截断，完整名走 title 提示（见模板 :title） */
.perm-table td.pt-panel { color: #303133; }
.perm-table thead th {
  background: #f5f7fa;
  font-weight: 600;
  color: #333;
  font-size: 11px;
}
.perm-table th .pt-panel { text-align: left; }
/* 列头:操作名 + 三态标记(✓/−)+ ▾ 下拉(批量设置收进菜单,表头保持素净) */
.pt-head {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
}
.perm-table .pt-act { min-width: 40px; text-align: center; }
/* 2026-10-10:列头最长为「审核反审核」「复核反审核」「自定义字段」(5 字)。
   fixed 布局下不给列宽会让操作列平分剩余空间、长表头换行挤高行高。 */
.perm-table th.pt-act,
.perm-table td.pt-act { width: 74px; min-width: 74px; }
.perm-table.mobile-perms th.pt-act { white-space: normal; overflow-wrap: anywhere; }
.perm-table th.pt-act[data-action="bomapprove"] { width: 112px; white-space: normal; }
.perm-table .sample-stock-perms td { text-align: left; white-space: normal; }
.sample-stock-perms label { display: inline-flex; align-items: center; gap: 5px; margin-right: 20px; }
.sample-stock-perms input { width: 18px; height: 18px; accent-color: #409eff; }
.sample-stock-perms span { color: var(--el-text-color-secondary); }
.perm-table .pt-na { color: #d1d5db; }
/* 2026-10-10:组内筛选。输入框随组头吸顶(组头 z-index 5),关键字只过滤本组行。
   紧凑尺寸:组头恒高 34px,输入框不得超过该高度撑破吸顶行。 */
.g-filter { width: 132px; margin-right: 8px; }
/* 组头固定 34px。EP 输入框默认 32px 高,会把组头撑到 48px ⇒ 强制压到 24px。
   必须同时压 wrapper(行高来源)与 inner,只压 inner 仍被 wrapper 顶开。 */
.g-filter :deep(.el-input__wrapper) {
  padding: 0 8px;
  height: 24px;
  min-height: 24px;
  line-height: 24px;
}
.g-filter :deep(.el-input__inner) { height: 24px; line-height: 24px; font-size: 12px; }
/* 筛到 0 行时的占位行:不撑出空表格边框 */
.perm-table td.pt-empty { text-align: center; color: #909399; font-size: 12px; padding: 14px 0; }
/* 原生大号勾选框(18px)+滑动扫选:整格命中,按下即切换,拖动批量套用 */
.perm-table .pt-cb {
  width: 18px;
  height: 18px;
  margin: 0;
  cursor: pointer;
  accent-color: #409eff;
  vertical-align: middle;
  pointer-events: none; /* 状态由格子 mousedown 统一驱动,勾选/滑动一致 */
}
.perm-table td.pt-sweep { cursor: pointer; user-select: none; padding: 6px 4px; }
.perm-table td.pt-sweep:active { background: #f0f6ff; }
.perm-table .pt-all {
  min-width: 40px;
  background: #fafbfc;
  font-weight: 600;
}
.perm-table th.pt-all,
.perm-table td.pt-all { width: 48px; min-width: 48px; }
.pt-head-caret:hover { color: #409eff; background: rgba(64, 158, 255, 0.12); }
.pt-head-caret.is-all { color: #409eff; }
.pt-head-caret.is-part { color: #e6a23c; }
.pt-head-mark { font-weight: 700; }
.pt-head-arrow { font-size: 10px; }
/* 下拉菜单内的三态标记与计数行 */
.dd-mark { display: inline-block; width: 14px; color: #409eff; font-weight: 700; }
.dd-count {
  padding: 4px 16px 6px;
  margin: 0;
  font-size: 11px;
  color: #909399;
  cursor: default;
  border-top: 1px solid #ebeef5;
}
/* 批量操作结果横幅(浅绿) */
.result-banner {
  margin: 6px 0 8px;
  padding: 6px 10px;
  border-radius: 4px;
  background: #f0f9eb;
  border: 1px solid #e1f3d8;
  color: #529b2e;
  font-size: 12px;
}
/* ---- 拖动框选 ---- */
/* 框选中:禁止文本选区干扰(轨迹/格子样式见 PermRow 子组件) */
.perm-box.painting,
.perm-box.painting * { user-select: none; -webkit-user-select: none; }
/* 框选矩形(锚点到当前指针,主题蓝半透明+虚线边,不与勾选框蓝/表头灰冲突) */
.paint-rect {
  position: absolute; /* 容器内容坐标定位:随滚动移动,与容器可视区交集钳制 */
  z-index: 5;
  pointer-events: none;
  background: rgba(64, 158, 255, 0.10);
  border: 1px dashed rgba(64, 158, 255, 0.55);
}
/* 跟随光标的框选反馈徽标 */
.paint-badge {
  position: fixed;
  z-index: 3000;
  pointer-events: none;
  background: #1c4f8a;
  color: #fff;
  font-size: 12px;
  line-height: 18px;
  padding: 3px 10px;
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(28, 79, 138, 0.35);
  white-space: nowrap;
}
.paint-tip { margin-left: auto; font-size: 12px; color: #999; }
</style>
