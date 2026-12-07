# 生产过程四项修正（2026-12-03）· ego 走查证据

复跑方式（仓库根，服务已起）：

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_prod-4req-20261203/round-XX.mjs')"
```

地址 `http://localhost:5173`（vite 源码版），登录 `admin/123456`，工厂 `YJ`（正式库）。
脚本里的绝对路径按本机（D:/workspace/yinjia）写死，换机时改截图输出目录即可。

## 各轮做了什么

| 脚本 | 验证内容 |
|---|---|
| `round-05.mjs` | 工单排产：1 号车间 → 明细表底部出现「合计」条（本线排产 2500 / 已报 600 / 未完成 1900 件），`.wb-unf` 已不存在；工艺路线左侧选择栏 10 条路线、当前行高亮；生产工单筛选按钮弹层两组条件 |
| `round-07/09/10.mjs` | 生产工单筛选行为：未排产 17 行全为未排产 → 已排产 16 行（未完工/完工/已结案）→ 叠加已完工 4 行全为完工 → 清空回 33 行（日期段 11-04~12-03） |
| `round-14.mjs` | 工序报工新增行：选工单号 GD-2026-11-0012 + 行号 3 后，产品编码 A-48-02 / 产品名称 A+级烧结炭棒\/滤芯 / 产品规格 45\*16\*109 / 生产线 1号车间 自动带入；三格只读（disabled=true） |
| `round-17/24.mjs` | 测试账套新建报工单：GD-2026-11-0023-1 行 1 带入 T410 / A级烧结炭棒\/滤芯 / 63\*40\*193 / 装箱2(新厂)，「保存为草稿」后单据 BG-2026-12-0001 |
| `cleanup-test-report.sql` | 删除上一步草稿的 scjl 行 + yj_doc_status + yj_form_approval（执行结果 0/0） |
| `round-26.mjs` | 走查完成后切回正式库 YJ（避免把用户会话留在测试库） |
| `round-27/28/29.mjs` | 报工记录列表：新增「产品名称」列，值取 scjl.mc（样例 C-95-43 → 1217项目/后置副龙头芯） |

## 截图

- `shot-board-total.png`：工单排产底部「合计」框（红框内：本线排产 2500 / 已报 600 / 未完成 1900 件 + 历史未完成欠产）。
- `shot-board-total-net.png`：2026-12-03 第二轮修正后 —— 历史欠产改净额，2 号车间两处都显示 10700（悬停可见「超报抵扣 63」）。
- `shot-wo-filter.png`：生产工单一个「筛选」按钮，内含 工单状态 + 排产状态 两组。
- `shot-report-product.png`：工序报工明细填完工单号 + 行号后带入产品编码/名称/规格（灰底只读）。
- `shot-report-list.png`：报工记录「产品名称」列。
- `shot-route-rail.png`：工艺路线左侧「工艺路线选择」栏（10 条，当前行高亮）。

以下为全屏取证（未裁剪）：

- `v2-board-total.png`：工单排产合计框（未完成数量 1900 件 + 历史未完成欠产）。
- `v2-wo-list-filter.png` / `v2-filter-scheduled*.png`：生产工单一个「筛选」按钮 + 两组条件。
- `v2-route-rail.png`：工艺路线左侧「工艺路线选择」栏。
- `v2-report-form-filled.png`：工序报工明细自动带入产品编码/名称/规格（只读灰底）。
- `v2-test-report-saved2.png`：测试账套保存草稿后的单据号（BG-2026-12-0001）。
- `v2-report-list-product-name.png`：报工记录「产品名称」列。


## DB 取证（测试账套 HSDZ_MES_TEST，造数已清理）

```sql
SELECT [报工单号],gldh,[工单行号],wzdm,mc,gg,jldw,scx,wgzt
  FROM scjl WHERE [报工单号]=N'BG-2026-12-0001';
-- BG-2026-12-0001 | GD-2026-11-0023-1 | 1 | T410 | A级烧结炭棒/滤芯 | 63*40*193 | 支 | 装箱2(新厂) | NULL
```
