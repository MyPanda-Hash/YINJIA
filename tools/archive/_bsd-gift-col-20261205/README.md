# 分批送料「赠品数量」列显示 `可加入/已完成` —— 真因与修复（2026-12-05）

> 现场报障（截图）：分批送料弹窗里「赠品数量」那一列显示的是 `可加入 / 已完成`，右侧「状态」列倒是空的。
> **结论：不是列顺序、不是 `v-if`、不是行缓存，而是一个拼错的函数名让该单元格渲染时抛异常。**
> 修复：`103fcd79d`（已部署，生产实测 17 th / 每行 17 td 对齐）。

## 一、真因（一行代码）

`frontend/src/core/views/BatchSendDialog.vue` 的「赠品数量」单元格里写的是：

```html
<el-input-number v-model="giftOf[row.lineKey]" ...
  :disabled="!selectableRow(row) || pickRowLocked(pickedKeys, row.lineKey)" />
```

**本组件没有 `selectableRow` 这个函数** —— 真名是 `rowSelectable`（`function rowSelectable(row) { return capOf(row) > 0 }`），
两个词被写反了。于是这一列的 `renderCell` 每次都抛：

```text
TypeError: _ctx.selectableRow is not a function
    at http://localhost:5173/src/core/views/BatchSendDialog.vue:756:41
    at Proxy.renderFnWithContext
    at column2.renderCell          ← el-table 的单元格渲染
```

el-table 无法为这一列生成 `<td>`：

| 环境 | 表现 |
|---|---|
| dev（源码不压缩，5173） | **表体整块 0 行**（弹窗空白，看着像"没数据"） |
| 生产包（压缩） | **表头 17 个 `th` / 每行 16 个 `td`** ⇒ 后面整体左移，「状态」的内容顶到「赠品数量」列下面、状态列空白 |

另外 dev 控制台还有一条直接点名的告警：
`Property "selectableRow" was accessed during render but is not defined on instance.`
—— 也就是说**开发时早就在报警**，只是没人看控制台。

## 二、怎么定位到的（弯路记下来）

前面试过两版**都无效**，因为都没打到真因，已回滚（`2af2d3d58` / `3c29a3ad1`）：

| 尝试 | 做法 | 结果 |
|---|---|---|
| ① | 给 `el-table` 绑 `:key="…giftEnabled…"` 强制整表重建 | ❌ 仍 17/16（resize、重新勾选也无效） |
| ② | 赠品数量列改成「常驻 + 宽度归零」，去掉条件列 | ❌ 仍 17/16 |
| ③ | 排除 `span-method` 合并吃掉 td | 该表根本没有 `span-method` |

**转折点**：在 **5173 dev** 上（生产包拿不到 `__vueParentComponent`）读 `el-table` 内部
`store.states.columns` —— 发现 store 里 **16/17 列都在**、`hasRender` 也是 true、`hidden` 都是 false，
说明"列注册"没问题；随后挂 `window.onerror` / `console.error` / `unhandledrejection` 收集器再开弹窗，
**直接抓到了 `_ctx.selectableRow is not a function`**。

> 教训：**先抓运行时异常，再猜渲染机制**。前两轮都是在没有错误信息的情况下按"列/缓存"猜的，
> 白改两版还白部署两次生产。

## 三、验证

**dev（5173，测试库 `HSDZ_MES_TEST`，单号 `YJ-20261012-07`）**

| | 修复前 | 修复后 |
|---|---|---|
| 表体行数 | **0** | **3** |
| `th` / `td` / `store.columns` | 16 / — / 16 | 16 / **16** / 16 ✅ |

**生产（8090，正式库，`YJ-20261123-05`）** —— 修完部署后实测：

| | 修复前 | 修复后 |
|---|---|---|
| 表头 `th` | 17 | 17 |
| 每行 `td` | **16** | **17** ✅ |
| 赠品数量格子里是不是真输入框 | 否（是"可加入"文本） | **是 `.el-input-number`** ✅ |
| 状态列 | 空白 | 显示 `已完成` / `可加入` |

截图：`round-60-fixed.png`。

## 四、复跑

```powershell
# 1) 在测试库找一张"分批送料弹窗真的有行"的采购订单
node tools/archive/_bsd-gift-col-20261205/_q-find-test-doc.mjs

# 2) 抓渲染异常(关键一步):挂 error/console 收集器 → 开弹窗 → dump
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/bsd-gift-errs/round-01.mjs')"

# 3) 数 th/td 并读 el-table 内部列(dev 才能读)
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/bsd-gift-rootcause3/round-03.mjs')"

# 4) 生产复验
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-60.mjs')"
```

## 五、踩到的两个操作坑（下次省时间）

1. **ego 浏览器切测试库**：工厂写在 `localStorage.mes_factory`（`{"code":"YJ"}`）且 **token 里带 `factory` 声明**
   ⇒ 切库必须**重新登录**（`POST /api/auth/login` 传 `factory:'YJ_TEST'`）再把 `mes_token/mes_factory/mes_user`
   写回 localStorage，光改 `mes_factory` 无效。右上角那个"工厂切换"下拉在自动化里点不到（找到的是面包屑）。
2. **PowerShell 回写 JS 文件会把中文弄坏**（`Get-Content -Raw` 按 ANSI 解码 + `Set-Content` UTF8）——
   踩了两次，一次直接把脚本写成 `Illegal return statement`。改 JS/带中文的文件一律用编辑器写，别用 PowerShell 替换。

## 六、顺带确认（同一单的业务数据变化，与本次修复无关）

`YJ-20261123-05` 行 3 在修完后再看，已从「剩余 1050 / 可加入」变成「剩余 0 / 已完成」——
查金蝶真实账套：该行 **已入库 1084 / 未执行 -34**（此前是 0 / 1050）⇒ **有人已在金蝶重新收货**，
MES 按"金蝶已收满即已完成"的正确口径把它标成已完成。`已退回 1064` 仍在（退货回冲没丢）。
