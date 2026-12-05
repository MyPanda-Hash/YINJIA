# 采购入库单还要再选一次仓库 —— 成因与修复(2026-12-08)

> 客户报障原话:「他在生单的时候已经选了一次仓库了,为什么采购入库的时候还要再选一次」
> 现场截图:合单生单(采购订单 → 送料暂收单)已逐行选好仓库=恒亿仓;随后采购入库单
> `PI-2026-12-0059` 保存报「明细第 1 行仓库不能为空 / 明细第 2 行仓库不能为空」。

---

## 0. 一句话

**不是设计要选两次,是「送料暂收单 → 采购入库单」这一跳的行映射把「仓库」漏掉了。**
生单选的值已经正常落进暂收单明细(库里有值),但生单/选单建采购入库单时带不过去 ⇒ 必填拦下 ⇒ 只能再选。

## 1. 根因(代码位置)

`PanelConfigService.buildSelectConfig()` 的明细行映射分两步(`PanelConfigService.java` 同名循环 / 同义词循环):

1. **同名映射上限 14 条**,按来源明细 `seq` 升序先到先得;
2. 收满 14 条后才用「同义词表」补漏(同义词循环不占那 14 条名额,按目标字段去重)。

送料暂收单明细按 `seq` 排序,前 14 个能与采购入库单对上的字段正好占满,末位是 `现存量`(seq=360):

```
 1 采购订单行号(40)  2 规格型号(60)   3 批次号(70)   4 单价(90)   5 赠品数量(110)
 6 计量单位(110)     7 计量单位2(130) 8 金额(140)    9 税率%(160) 10 含税单价(170)
11 含税金额(190)    12 部门名称(320) 13 备注(350)   14 现存量(360)   ← 这里已经满 14
                                                            仓库(370)  ← 被挤掉
```

而「仓库」在暂收行与入库行**都叫「仓库」**,本应由同名循环负责带走,同义词表里只登记了异名的
`仓库→仓库代码`、`仓库代码→仓库` —— **没有 `仓库→仓库`** ⇒ 没有任何一步能补上。

对照三条路径可以看清为什么只有它出问题:

| 跳 | 仓库怎么过去的 |
|---|---|
| 暂收 → 来料检验 | 同义词 `仓库 → 仓库代码`(检验行那列叫「仓库代码」) |
| 来料检验 → 采购入库 | 代码显式 `line.put("仓库", 仓库代码)`(`ButtonService.inspAutoPurchaseIn`) |
| **暂收 → 采购入库(免检直达)** | 两边同名,只能靠同名映射 ⇒ **被 14 条上限截断,恒空** |

## 2. 取证(正式库 HSDZ_MES,只读)

### 2.1 同一批货的上下游对照(最直接的证据)

`_q-chain-proof.sql`:

```
暂收行 SL-2026-12-0001  YJ-SX-003-1  华北工控仓  / YJ-SX-035  华北工控仓 / YJ-SX-012  华北工控仓
入库行 PI-2026-12-0003  五行(3 行 + 2 赠品行)  仓库全是 <空>
链路  QC_RECV → PURCHASE_IN  ACTIVE 5 条
```

### 2.2 全库分布:仓库为空的入库行**全部**是免检直达

`_q-pi-whgap.sql`:

| 是否来料检验 | 行数 | 仓库空 | 仓位有值 |
|---|---|---|---|
| (空/历史) | 851 | 0 | 0 |
| **否**(免检直达) | 123 | **20** | 0 |
| 是(检验后入库) | 19 | 0 | 0 |

### 2.3 字段元数据

`_q-whbin-field.sql`:`QC_RECV.仓库`(detail, seq=370)/`QC_INSP.仓库代码`(detail, seq=270)/
`PURCHASE_IN.仓库`(detail, seq=190, **required=1**)。

## 3. 修法

`PanelConfigService.FLOW_DETAIL_SYNONYMS` 补一条 `{"仓库", "仓库"}` 兜底(与之前为
`现存量`/`仓位`/`采购单号`/`采购订单行号` 补的那几条同一套口径:同义词循环不占 14 条名额)。

- 纯代码改动,**0 条迁移**(不动 `yj_field`,不需要两个账套跑脚本);
- 同义词循环按目标字段去重 ⇒ 本来就带过去的链路不会重复带入;
- 影响面见 `sim-dmap.ps1`(用 `_q-flowfields.out` 复算全部链路):

```
链路                       dmap条数  改前有仓库  改后有仓库  结论
QC_RECV->PURCHASE_IN      14      False    True    ★ 本次变化
QC_INSP->PURCHASE_IN      13      True     True    不变
QC_RECV->QC_INSP          15      False    False   不变
QC_INSP->QC_RETURN        12      False    False   不变
PU_ORDER->QC_RECV         14      True     True    不变
SO_ORDER->SALE_OUT        14      True     True    不变
SO_ORDER->SALE_IN         14      True     True    不变
SO_ORDER->WO_ORDER        0       False    False   不变
SO_ORDER->OUTSOURCE_ORDER 4       False    False   不变
PU_ORDER->OTHER_IN        14      True     True    不变
```

`mvn -o -DskipTests compile` 通过。

## 4. 复跑方式

工作目录 = 仓库根:

```powershell
# ① 取证(需 YINJIA_SQL_PASS;工作目录 tools)
$env:YINJIA_SQL_PASS="…"
java "-Dstdout.encoding=UTF-8" -cp lib\mssql-jdbc.jar archive\_q.java `
     archive\_pi-warehouse-carry-20261208\_q-chain-proof.sql HSDZ_MES archive\_pi-warehouse-carry-20261208\_q-chain-proof.out

# ② 映射影响面(只读 baseline,不连库)
powershell -ExecutionPolicy Bypass -File tools\archive\_pi-warehouse-carry-20261208\sim-dmap.ps1
```

## 5. 端到端验收(部署后做)

打包换 jar(部署需记账,见 `deploy/部署台账.md`)后,在现场走一遍:

1. 采购订单 → **合单生单** → 送料暂收单(逐行选仓库);
2. 暂收单 → 生单分流到采购入库单(免检直达);
3. 打开这张采购入库单:**明细「仓库」应已有值**(不再是空),点保存不再报「明细第 N 行仓库不能为空」。
   `SELECT 仓库 FROM bl_purchase_in WHERE 单据编号=…` 应非空。

## 6. 客户当前可用应急操作(改前)

- 采购入库单里逐行选「仓库」;或
- 用表头 **「多仓库入库」** 一次性给各行分派仓库(原行没有仓库时要求分派完才让存)。

---

## 7. 部署(2026-12-08)**被服务器 5985 阻断,尚未上服务器**

### 7.1 已就绪

| 项 | 状态 |
|---|---|
| 提交 | `a19c63cef` fix: 暂收→采购入库 行级仓库带不过去(明细映射 14 条上限) |
| 推送 | 已推 `origin/main`(`c4635b2a9..a19c63cef`),服务器可拉到 |
| 迁移 | **0 条**(纯 Java,不动 `yj_field`;`yj_schema_log` 前后应仍是 923) |
| 本地构建 | `mvn -o -DskipTests compile` 通过 |

### 7.2 阻断点:从本机**连不到**服务器 5985(WinRM)

`py -3 deploy/winrm/deploy_src.py --check` 在第 0 步就失败(日志 `deploy-check-20261208.txt`):

```
[连接失败] http://36.140.66.163:5985/wsman
  ConnectTimeout: ... Connection to 36.140.66.163 timed out. (connect timeout=30)
```

端口实测(`_probe-ports.py`,裸 socket,25s 上限):

| 端口 | 用途 | 结果 |
|---|---|---|
| 8090 | 应用 | **OK 0.1s** |
| 5985 | WinRM | FAIL 21.0s `WSAETIMEDOUT 10060` |
| 3389 | RDP | FAIL 21.0s `WSAETIMEDOUT 10060` |
| 1433 | SQL | FAIL 21.0s `WSAETIMEDOUT 10060` |

⇒ **应用活着,但 5985/3389/1433 的 SYN 被丢**(不是"慢":21s 是 Windows 的 SYN 重传放弃时间;
`SELECT` 里的 `WSAETIMEDOUT` 是真失败)。经本地代理(127.0.0.1:7890)访问 5985 同样 502,
访问 8090 则 200 ⇒ 与本机出网路径无关,是**服务器侧安全组/防火墙按来源 IP 放行**。

本机当前出口 IP(DNS 法测,不经代理):**`14.150.0.227`**;
台账 #93 时代记录过的开发机出口是 `119.132.147.228` —— 出口 IP 变了,而 5985 被收敛到固定来源
(台账 #93/#94/#96 均提示「5985 仍需收敛安全组到开发机出口 IP」)。

### 7.3 解除后的一条命令(无需再改代码)

```powershell
$env:NO_PROXY='36.140.66.163,127.0.0.1,localhost'; $env:HTTP_PROXY=''; $env:HTTPS_PROXY=''
$env:YJ_WINRM_TRANSPORT='basic'
py -3 deploy/winrm/deploy_src.py --ref a19c63cef        # 先 --check 再正式跑
```

> ⚠ 2026-12-08 期间为排查试过给 `winrm_client.py` 加宽超时,**已 `git checkout` 复原**,未入库 ——
> 加宽超时救不了 SYN 被丢(`connect timeout=180` 同样失败),真因是来源 IP 不在放行名单里。

### 7.4 部署后验收(§5)

生单后 `SELECT 仓库 FROM bl_purchase_in WHERE 单据编号=<新单>` 应非空;界面保存不再报
「明细第 N 行仓库不能为空」。
