# 银嘉 MES · 安卓壳(`android/`)

> **最新构建 1.0.48 · 2026-12-14 · 对应服务器部署 #154**
>
> 文件为 `android/dist/yinjia-mes-1.0.48.apk`，入口 `assets/index-DHEngyzb.js`。与[部署台账 #154](../deploy/部署台账.md)同源，使用提交 `ac941baea` 的原始换行和锁定依赖构建。[发布清单](releases/1.0.48.json)记录整包和各项资源的 SHA-256。
>
> **不依赖 Gradle / Android Studio**:用 SDK 的 `aapt2 / javac / d8 / apksigner` 四步手搓出包,
> 离线、几十秒、可重复构建(本机没有 Gradle,也没有装 Studio)。

## 0. 版本与「直接更新」(2026-11-17)

| 项 | 值 |
|---|---|
| 包名 | `com.yinjia.mes.app`(**永不改**;改了就是另一个 App,旧图标/旧数据都不跟着走) |
| 1.0.48 内容 | 外部样品草稿改号时保留明细并按新编号回显，过滤空行。保留成品分仓、扫码拣货与移位、工单物料表、分锅称量和标签功能。 |
| 1.0.47 内容 | 成品分仓、扫码拣货与移位、仓位超量确认、历史标签预览及撤销权限修复。详见[验证记录](../tools/archive/_finish-review-20261214/README.md)。 |
| 1.0.46 内容 | 本地 `1a96dbb98` 重新构建，含生产领料申请与仓库发料、工单物料表、分锅称量、灌料框标、成品打码及补打。**待服务器配套**。 |
| 1.0.45 内容 | `847928707` 修复手机生产领料列表混料卡片白屏，入口 `index-Bi6hUtdc.js`。部署台账 #146 已记录网页端修复和验收。 |
| 1.0.44 内容 | **整站前端重打(原生壳代码未改)**,带 1.0.43 之后的 23 个前端提交(2026-12-09 16:56 → 12-11 14:23):① **扫码领料「用料表」可编辑 + 分批生单**(提交本批 / 结单,一工单多轮领料)+ **混料多轮领料**;② **送货单打印** —— 窄纸(≤700px)右边不再整块裁掉、新增 241×140 联单版式、联单行表按内容列宽;③ 扫码混料「物料水分」改到**半成品称重提交**且必填,「已投 / 剩余应投」按前面各锅实投计算;④ **合单生单加「选择送货单」**(按送货单带入批次号 / 本次送货 / 赠品数量)、送货单(无金额)去交期列、打材料码弹窗的批次号/生产日期改为整单统一填、生单页「领料单」打印默认不勾选;⑤ **标识卡**:商品标识卡改竖排、二维码内缩、内容整体下移 27mm(横版一次打全),新增**自制料标识卡**(75×100);⑥ **菜单**:「试验记录汇总表」改名「使用记录汇总表」,新增「设备使用汇总表」独立页(导出 / 权限);⑦ 产品信息表双列版式 + 产品名称输入带入规格书,标准库维护改完只刷配置、不再冲掉填写;⑧ 待检验目录「挂靠单据已作废」给原因并可关掉死行,规格书标准库勾选落点修复、修订记录只读补到 18 行。✅ **服务器已对齐**(部署台账 #145:`bc0cbb742` jar + `migrate-pick-batch-rounds-20261211.sql`),本包接口全在,只装 APK 即可 |
| 1.0.43 内容 | **整站前端重打(原生壳代码未改)**,带 1.0.42 之后对齐 origin/main 的 47 个提交(17 个动前端):**① 批次号改「日期-序号」**(`yyyyMMdd-NN`)—— 按**不同物料编码**取号(不同物料可以是同一个号)、打印与生单共用一个号池,**号落明细行、单头只在整单只有一个物料时带**,下游逐行继承,作废回收只数存活行;② **来料检验单「跳检审核」** —— 不填合格数量直接审核、整单全数进采购入库(生产加急),明细加「不合格率 / 是否全部入库」并随链带入入库行;③ **历史送货单打印**整条重做 —— 选单 → 弹窗填「每箱数量 / 批次号」→ 打印,下方打印记录可**补打**,**双击行**进入打材料码,合单的一批单一起打;④ **打印纸型可调**(自动 / 纵向 / 横向 / 联单)+ 全版式打印基线(`@page` 钉纸型、线宽 / 字号 / 纯黑),打印订单无金额弹窗补备注列;⑤ **混料** —— 同一物料一锅只能一个批次(不同批次拆锅编号)、分锅提示与后端拦截对齐,配料批次号只在同一天内复用(跨天取新号、流水超 99 加位);⑥ en 词条并集补 51 条。⚠ **依赖服务器更新 jar + 迁移**:服务器 jar 是 `e13a9b24b`(台账 #130),本包前端已到 HEAD `d8f2c7c9d` ⇒ 要再换 jar 并补齐迁移链(批次号号池 `yj_batch_no_seq` 等),否则送货单弹窗填数量 / 双击行、打印纸型、跳检审核会缺接口 |
| 1.0.42 内容 | **整站前端重打(原生壳代码未改)**,带 1.0.41 之后的前端:**① 生产工单「补工单」** —— 欠产按缺口(需求数量 − 已审核入库数量)另建独立工单(新 GD 号 +「是否补工单 / 补工单来源工单号 / 来源行 id」),原单数量与销售订单占用都不动;原单结案判据改「入库 + 补产计划量 ≥ 排产」(触发器同源),删补工单时原单结案退回;门槛 = 有已审核入库单、无未审核入库单、无存活补工单、路线已审核;列表多两列 + 权限词 `replenish`。**② 扫码混料** —— 配料批次号改按**物料批次组合复用**(同批次沿用同一个号、只加「第 N 锅」)、「最大混料重量」改**只在页面内缓存不写库**(输入防抖只重拉明细,提交后沿用下一锅),转速/物料水分提交后沿用。**③ 自制料** —— 子批次加「数量」列、二维码改 `材料名#主批次#总数量`(录入 / 查询 / 导出 / 打印同格式)。⚠ **依赖服务器新版 jar + 3 条迁移**(补工单 `plang` 三列+触发器+`replenish` 授权 / 自制料数量列与字段 / 混料新接口口径),服务器当前 `c079911d2` ⇒ 要连同 jar 与迁移一起部署;否则补工单按钮、混料本批应投、自制料数量都出不来 |
| 1.0.41 内容 | **整站前端重打(原生壳代码未改)**,分出 1.0.40 之后的前端:① **扫码混料分锅混料 + 配料批次号** —— 手机端在混料单上填「最大混料重量」(落库 `plang.混料最大重量`,关后台不丢)、按剩余量自动算**本锅应投**(剩余应投 × 本锅重量 ÷ 剩余合计,折 kg 加总),一锅 = 一张混料单 = 一条混料记录 = 一件半成品,按钮改「提交本锅」、提交后给结果卡(去称重 / 继续下一锅);电脑端混料记录与纸面显示**配料批次号 + 第 N 锅**;② 工序「参与排产」标识(投料不排产)+ 工序「默认车间」改真实车间并接入排产判据;③ 手机工序报工:有「本人自审」的账号**提交即直审**;④ 产成品入库不再覆盖手填仓库、自动草稿不预填仓库;⑤ 产品文件列表点状态改 `?docNo=` 深链(跨页签不停在上一张单);⑥ 混料物料清单加「超额数量%」(默认 3)、单支含量按理论最高灌料重量×比例。⚠ **分锅混料依赖服务器 2947c7239 那版 jar**(`/px/mix/weight` 等),服务器当前 `c079911d2` ⇒ 要一并换 jar,否则手机上分锅卡报错;其余前端项老 jar 可用 |
| 1.0.40 内容 | **整站前端重打(原生壳代码未改)**,与服务器同一份构建(合并 origin/main 后重打):① 出货检验(功能/表观)纸面**红框四项必填**;② **不合格品处理单(来料)**从「来料品质」搬进「质量单据」;③ 生产看板「待品质检验」改**逐单明细**(首件 / 出货检验(功能)分开、点哪行开哪张)+ 环下徽标;④ 待检验目录:作废单据行删不掉 修复;⑤ 出货检验「检验项目」行高守卫 **12 → 20**(长文本不再被截);⑥ 打印审计:首件/质量单据**单页化**;⑦ 检验报告检测结果换行。本版无新增后端接口,老 jar 也能开界面 |
| 1.0.39 内容 | **整站前端重打(原生壳代码未改)**,入口 `assets/index-bBTUFAYs.js` —— ① **半成品称重改「一件成品」**:删掉重量输入框 /「取秤值」中转 /「称重加一件」/ 自动打印勾选框,改成「成品称重 0/1」+ 整宽「称重提交」(读数稳定才可点,点一下直接拿秤上实时读数落库并打标识卡),已称过后只给「重新过秤」(用户口径「不能手动填数。不是重新加一件……只有一件就是混料bom表头的成品」);② **混料记录扫码 · 投料明细补全**:加上 `添加比例` / `规格型号` / `单位` / `应投合计·实投合计`(用户报「没有把数据混料记录的明细数据全部显示出来(如比例那些)」)。⚠ **依赖服务器新版 jar**:`weigh` 的单件闸门 + `bySemi` 带两个合计字段;老 jar 上合计会显示 0 |
| 1.0.38 内容 | **整站前端重打(原生壳代码未改)**,入口 `assets/index-DaubEpME.js` —— 与 8090 同一构建:**自制料拍照三段各自一张卡**(用户口径「每个展开应该是自己对应的,而不是合在一个大块里面」):没录子批次 / 待拍照 / 已拍照完成 各占一张卡(标题条 + 自己那几张单),收起只影响自己那张;同时带上云端那批前端(合单送货单 / 采购订单打印额度)。 |
| 1.0.37 内容 | **整站前端重打(原生壳代码未改)**,入口 `assets/index-ahmkfpBj.js` —— **与 8090 服务器上跑的那份完全同一构建**:① 自制料制程拍照**两面改称「流程卡 / 配料表」**(用户口径「这里不要叫正反叫流程卡和配料表」;**只改显示,附件锚点仍是 `正面照片-` / `反面照片-`**,存量照片不受影响);② 列表**只显示已保存的单据**(点过保存 / 录过子批次 / 已拍过照片,挡掉"一行子批次都没录"的空壳);③ 列表分**三段且每段可收缩**,「已拍照完成(照片数量完整)」单独一段排最下方、默认收起。依赖服务器 `928f30e46` 那版 jar(本版无新接口,老 jar 也能开界面 —— 列表过滤在前端还有第二道) |
| 1.0.36 内容 | **整站前端重打(原生壳代码未改)**,入口 `assets/index-BCTjmE9I.js` —— **与服务器上跑的那份完全同一构建**:① 制程记录查询:手机拍的**正面照并进「流程卡」、反面照并进「配料表」**(用户口径「正面图片就是对应流程卡,反面就是对应配料表,不用额外增加」,不额外加列);② 混料记录只收**已提交**的单(草稿不进记录),配料人 / 确认人 / 操作人一律印**姓名**;③ 扫码混料「已完成」行内的「去称重 / 打半成品标」+「补打标识卡」;④ 自制料制程拍照列表挡掉空壳单、点图看大图、重拍按钮放大。依赖服务器 `4b77ee56d` 那版 jar |
| 1.0.35 内容 | **整站前端重打(原生壳代码未改)**:① 扫码混料**去掉顶部「半成品称重 · 打标」独立入口卡**(用户口径「这个要包在整个流程里,不要再出现了」)—— 称重包在流程里(提交即跳这一单的称重页),事后接着称件/补打落在「已完成」每张单的行内:「去称重 / 打半成品标」+「补打标识卡」;没称过件的单点补打**直接进这一单称重页**(不再给"先去别处称重"的死路提示);称重页返回箭头按历史退回;② 来料品质流程看板:暂收退回格与不合格行带「退货数量」;③ 自制料制程拍照列表挡掉空壳单、点照片看大图、重拍按钮放大。依赖服务器 `f36c1aebd` 那版 jar(本版无新接口,老 jar 也能开界面) |
| 1.0.34 内容 | **整站前端重打(原生壳代码未改)**:① 手机端新增「混料完成确认」页(列出已提交未确认的混料单,点确认 → 确认人记成当前账号、该单从列表消失;提交混料单不再写确认人);② 新增「混料记录扫码」页(扫半成品标识卡二维码 → 反查物料编码/批次号与这锅混料记录详情);③ 半成品标识卡改版:第一行**混料编号**、第二行**工单号#行号**;④ 扫码混料「已完成」单据可直接「补打标识卡」;⑤ 合并云端 origin/main 11 个提交(质量单据分章节签名 / 样品管理 / 生产过程隐藏 7 项记录类面板 / 出货检验审批后生成不合格处理单)。依赖服务器 2026-12-07 那版 jar(`/px/mix/unconfirmed`、`/px/mix/confirm`、`/px/mix/bySemi`、打印类型 `SEMI_LABEL`) |
| 本版 | `versionName=1.0.48`、`versionCode=49`(1.0.47 = 48;1.0.46 = 47;1.0.45 = 46;1.0.44 = 45;1.0.43 = 44;1.0.42 = 43;1.0.41 = 42;1.0.40 = 41;1.0.37 = 38;1.0.36 = 37;1.0.35 = 36;1.0.34 = 35;1.0.33 = 34;1.0.32 = 33;1.0.31 = 32;1.0.30 = 31;1.0.29 = 30;1.0.28 = 29)(1.0.27 = 28;1.0.26 = 27;1.0.25 = 26;1.0.24 = 25;1.0.23 = 24;1.0.22 = 23;1.0.21 = 22;1.0.20 = 21;1.0.19 = 20;1.0.18 = 19;1.0.17 = 18;1.0.16 = 17) |
| 签名证书 | `CN=Yinjia MES Debug`(仓库内 `android/debug.keystore`,SHA-256 `b455080b…9cbc`) |
| 覆盖升级 | 与旧版 **同一把钥匙 + versionCode 更大** ⇒ 手机上直接装新 APK 就是「更新」,不用卸载 |
| 1.0.30 内容 | **整站前端重打(原生壳代码未改)**:**领料部门的默认值改取「组织架构」** —— 上一版后端读的是金蝶部门档案(bs_dept),`jxg` 这类账号取不到部门 ⇒ 纸面「领料部门」空白;现改为按 `yj_user.dept_id → yj_dept` 取「登录人在组织结构里所属的部门」,下拉候选同样是组织架构里的部门,改完即时落库,纸面/补打印/提交后的单头都跟着变。依赖服务器 2026-11-30 17:46 那版 jar |
| 1.0.29 内容 | **整站前端重打(原生壳代码未改)**:**生产领料单带上《领料部门》** —— 手机端单据抬头「领料部门」改为**下拉**(候选 = 组织架构 `bs_dept` 的部门),默认值 = 生成时记下的**账号所属部门**,选完即时落库;纸面(含补打印)与提交后生成的生产领料单头都读这一份(之前纸面这一栏永远空白);下拉值按**部门 id** 取(组织架构里部门编码会重号,用编码当值会串到另一条上)。依赖服务器 2026-11-30 那版 jar(`/px/mobilePick/depts`、`/px/mobilePick/dept`)。前端入口 `assets/index-Cv9Bbnyk.js`,与 16:35 部署到服务器的完全同一份
| 1.0.28 内容 | **整站前端重打(原生壳代码未改)**:**手机扫码三件事** —— ① 生成工单领料/退料单**扫工单码先选**「组装领料 / 混料领料」,只建选中的那一种(不再一次两张);② 物料码里的**批号/数量**显示出来并**连带出仓库**(纯展示,不改领料逻辑),扫到的那批这次不领 ⇒ **标黄**提示;③ 生产领料数量默认=**需求数量**、其他领料/生产退料/其他退料默认 **0**,都不再带强制小数。验证与指纹见 §21 |
| 1.0.27 内容 | **整站前端重打(原生壳代码未改)**:**手机端只保留「手机扫码」模块** —— 落地页 = `/m` 图标首页(生产扫码登记 8 块 + 实验室记录手机登记 3 块,一块一张面板)、抽屉第一屏直接平铺全部面板带图标、顶栏搜索只在手机扫码内、常驻页签「手机扫码」;电脑端零改动。判定 `?mobile=1|0` > localStorage > 原生壳 > 手机 UA。取证 `tools/archive/_mobile-scan-home-20261202/` |
| 1.0.26 内容 | **整站前端重打(原生壳代码未改)**:合并 `origin/main` 后的新版前端 —— 研发样品链(「样品进度跟踪」只读页、外部开发样品单编号＝账号-年月日-序号 / 加「附件」行、客户名称手填新客户并建档打标记、样品开发单删除行二次确认)+ 产品信息表新版式(立项编号/立项名称、产品整体尺寸拆三格、5 标签 10 语种译名)。验证与指纹见 §19 |
| 1.0.25 内容 | **整站前端重打(原生壳代码未改)**:合并 `origin/main` 后的新版前端 —— 混料领料/扫码混料改按《混料物料清单》取数、工艺清单归档同步基础数据清单(组装/混料物料清单)、出货检验表观选单准入改为「进入末道工序」、排单计划「未完成总数」改为「工序未报工量」。验证与指纹见 §18 |
| 1.0.24 内容 | **整站前端重打(原生壳代码未改)**:**「手机扫码 · 其他退料」的退料仓库改成现场可选** —— 扫到物料就出「退到仓库」下拉,默认带库存行所在的仓、可改成别的仓;手选后**粘住**(连扫几条退同仓),提交/清空复位;下拉**排掉停用仓**;其他领料仍固定按库存所在仓。验证与指纹见 §17 |
| 1.0.23 内容 | **整站前端重打(原生壳代码未改)**:生产退料提交只生成【草稿】(不再自动审批),确认框改成「生成生产退料单(草稿),等仓管审核后库存才增加」 |
| 1.0.22 内容 | **整站前端重打(原生壳代码未改)**:修「生产退料扫组装/混料二维码都跳混料明细」——明细页单据标识改 computed 跟随路由 + watch 重取 |
| 1.0.21 内容 | **整站前端重打(原生壳代码未改)**:其他领料/退料**单据明细页**抬头与明细照「生产领料」补齐,外加生产退料「扫码到明细行再扫物料码退料」两页版 |
| 1.0.20 内容 | **整站前端重打(原生壳代码未改)**:扫码混料改成与「生产领料」同构的**两页** —— 列表页(查询单据 + 扫工单码定位 + 未完成/已完成两组)→ 明细页;扫物料码**解锁** → 电子秤取数 → 点「确认」写入;**全部物料确认完毕才可提交**;提交后自动打印并跳只读明细(可补打印) |
| 1.0.19 内容 | **整站前端重打(原生壳代码未改)**:生产退料的「退料作业」改成**弹窗到明细**里扫码退料(点行或「选这张退料」都弹),弹窗内直接给提示;「可退单据」分组**可展开/收起**;扫工单码弹窗选组装/混料,扫领料单码直接跳 |
| 1.0.18 内容 | **整站前端重打(原生壳代码未改)**:生产退料**可扫码退料**(扫领料单码/工单号→打开单据→扫物料→提交)且版面与生产领料对齐;扫**工单码**弹窗选组装/混料、扫**领料单纸面码**直接跳转;其他领料/其他退料/扫码混料顶栏与生产领料统一 |
| 1.0.17 内容 | **整站前端重打(原生壳代码未改)**:生产领料页扫**领料单纸面二维码**时按第 4 段标记打开对应那张单 —— 扫 @M(混料)开混料单、扫 @A(组装)开组装单;老的三段工单码仍按原口径(打开组装那张) |
| 1.0.16 内容 | **整站前端重打(原生壳代码未改)**:生成工单领料时**组装 + 混料两张单都自动出纸**(以前只出组装那张);纸面标题改「生产领料单（组装）/（混料）」;领料单二维码第 4 段加领料标记 **@A=组装 / @M=混料**(前 3 段口径不变,扫工单/报工/扫码混料照旧);连同 1.0.15 的多仓库入库等改到最新 |
| 1.0.15 内容 | **整站前端重打(原生壳代码未改)**:采购入库单「多仓库入库」按钮与明细分配界面、同一行明细拆多个仓库存放、仓库改多选弹窗、列表页内联表单同样可用;批量生单/合单生单弹窗表头总全选;连同 1.0.14 的手机端登录页默认服务器地址一起在包内 |
| 1.0.14 内容 | **接口号默认 = 服务器的 IP:端口**(用户口径「手机端的登录界面的配置默认为服务器的 ip 和端口」):`MainActivity.DEFAULT_BASE` 由占位地址 `192.168.1.10` 改为线上服务器 `http://36.140.66.163:8090`,`getBase()` 未设置时返回该默认值 ⇒ **首装不再强制弹「接口地址」框、直接进登录页**;登录页在壳里多一行**只读**的「服务器地址 http://36.140.66.163:8090(默认)」,改地址仍点顶部「设置」 |
| 1.0.13 内容 | **整站前端重打(原生壳代码未改)**:含 1.0.12 之后 287 个提交 / 163 个前端源文件的全部更新
(生产工单草稿箱与新增整页编制、品质管理「样品检验」、出货检验表观审批流、产成品入库多批次与检验门禁、
库存以金蝶真实账套为准、检验数据记录明细表、角色字段视图、自定义字段父/子目录、采购链贯通、拍照上传等) |
| 1.0.9~1.0.12 内容 | 1.0.12 手机端两道状态闸门(已保存单据锁定设备名称 / 审批通过后整单只读);1.0.11 删除行确认弹窗;
1.0.10 加标水「测试日期」日期选择器;1.0.9 加标水明细列随「测试项目」变 |
| 1.0.8 内容 | **拍照上传附件走原生相机**:实验室记录手机登记的「拍照/上传附件」点下去打开原生相机页
(复用扫码那台相机,底部「拍照」大按钮、点屏幕开关手电),拍完自动回传并上传;网页里 `<input type=file>` 也补上了 `onShowFileChooser`(可进相册/文件) |
| 1.0.7 内容 | 手机扫码新增 **实验室记录手机登记**(3 张研发记录表的手机端:逐行附件、模糊查询、明细折叠、回填电脑端面板) |

> **版本号只有一处真源(2026-11-15 修正)**:改版本只改 `build.ps1` 的 `$version` / `$versionCode`;
> `AndroidManifest.xml` 里**不写** versionCode/versionName —— aapt2 的 `version-code` / `version-name`
> 参数只在 manifest 缺这两个属性时才注入,写了就沿用文件里的值。以前两边手工同步,
> 2026-11-15 出 1.0.13 时就踩到「APK 文件名是 1.0.13、装上去 versionCode 还是 13」的假发布(已修正并复验)。

> 铁律:① `com.yinjia.mes.app` 与 `android/debug.keystore` 丢了就无法覆盖升级(只能卸载重装);
> ② 每次出包都要同时递增版本名和 versionCode。脚本会核对 `releases/*.json` 和现有文件，拒绝同名、同号或降版。
> ③ 换签名 = 必须卸载重装(证书不一致,系统直接拒绝)。

---

## 1. 它是什么

**整个前端打进 APK**(`assets/www` = `frontend/dist` 的完整镜像),WebView 从
`file:///android_asset/www/index.html` 加载,**不依赖服务器就能开界面**;
再补两件网页给不了的原生能力:

| 能力 | 为什么必须原生 |
|---|---|
| **摄像头扫码** | 安卓 WebView 把 `http://` 视为**不安全上下文**,`navigator.mediaDevices` 直接不存在(和 Chrome 同一条规则);工厂内网是 `http://IP:8090`,没证书 ⇒ 网页调不起摄像头 |
| **接口号(后端地址)可配置** | 页面是本地 assets,不知道后端在哪;由它决定"连哪台服务器 / 哪个账套",网页据此把所有 `/api` 请求指过去(`frontend/src/core/request.js`) |

**扫码只放在「生产计划 → 生产领料」页**(用户 2026-10-20 口径:只有这个页面需要扫码):
工具条上**没有**全局扫码按钮,页面里的「扫工单 / 扫物料」按需调原生相机。

> ⚠ 代价:整包模式意味着**前端改了要重新打 APK**(以前"改服务器即可"不成立了)。
> 数据面不受影响 —— 台账/库存/审批仍然全在服务器。

## 2. 界面

```
┌──────────────────────────────────────────┐
│ http://36.140.66.163:8090        [设置] │ ← 42dp 原生工具条(显示当前接口号,默认即服务器)
├──────────────────────────────────────────┤
│                                          │
│   MES 网页(打包在 APK 内,离线可开)     │
│                                          │
└──────────────────────────────────────────┘
```

- **首次启动不再弹「接口地址」对话框**(2026-11-17):没设置过就用默认值
  `http://36.140.66.163:8090`(线上服务器),直接加载内置页面进登录页;
- 登录页在壳里会显示一行**只读**的「服务器地址 http://36.140.66.163:8090(默认)」,
  要连别的服务器/测试账套点工具条「设置」覆盖(改完重新加载,`/api` 前缀随之变化);
- 扫码结果通过 JS 桥回传网页:`window.__yjScanResult(code, ok)`。

## 3. 网页 ↔ 原生 的桥(只在这一个页面用到)

原生注入的对象:

```js
window.YjNative.scan()        // 打开原生扫码页(异步,结果走 __yjScanResult)
window.YjNative.getBaseUrl()  // 当前接口号
window.YjNative.setBaseUrl(u) // 改接口号(暂未在页面上开放写)
window.YjNative.toast(msg)    // 原生 toast
window.YjNative.appVersion()  // 壳版本
```

页面侧(见 [MobilePick.vue](../frontend/src/views/mobile/MobilePick.vue) 「生产领料」):

- 只有检测到 `window.YjNative.scan` 才显示「扫码」按钮 ⇒ **网页版不受影响**;
- 「扫工单」按钮 → 结果填工单号并自动查询;「扫物料」按钮 → 结果填物料编码并自动查可用量;
- 顶部原生「扫码」不指定目标:没选工单就当工单码,已选工单就当物料码;
- 结果回调统一走 `window.__yjScanResult(code, ok)`,页面卸载时注销。

## 4. 构建 / 安装

先在 `android/build.ps1` 同时递增 `$version` 和 `$versionCode`。脚本默认重新运行前端构建，构建失败时停止。下列命令是两种独立的出包方式，按需选一条。

```powershell
# 从当前工作区构建。先确认 frontend 下没有其他任务的未提交改动
powershell -NoProfile -ExecutionPolicy Bypass -File android\build.ps1

# 使用已经核对过的独立前端目录，跳过默认 npm 构建
powershell -NoProfile -ExecutionPolicy Bypass -File android\build.ps1 -WebDist .tmp\apk-head\frontend\dist
```

- 本机需要 Node.js 22、前端依赖、JDK 25、Android SDK、`android/libs/zxing-core-3.5.3.jar` 和原签名文件 `android/debug.keystore`。SDK 的查找顺序见 [sdk.ps1](sdk.ps1)。
- 并行任务可在干净的工作树里执行 `npm run build`，再用 `-WebDist` 指向其产物。APK 直接嵌入指定目录中的文件。安装后手机显示的是包内前端。
- 出包前检查版本，签名后核对原证书、包名、版本、对齐和每一份资源。通过后输出 `dist/yinjia-mes-<版本>.apk` 及 `releases/<版本>.json`，清单随源码提交。安装包及签名附属文件只在本机保存。移至 `releases/` 的旧包仍可复验，`dist/` 留最新一版。
- 在已确认兼容的环境中，可把 APK 拷到手机安装，或运行 `powershell -NoProfile -ExecutionPolicy Bypass -File android\install.ps1` 安装 dist 里最新的包。新出包时也可按需加 `-Install`。1.0.48 已核验签名、包名、版本和嵌入资源。未在手机上安装或联调车间打印设备。成品仓位试点为 CP-02，沿用现有角色权限。
- 对历史制品执行对应版本的 `verify-apk.mjs`。归档脚本按整包 SHA-256 识别原包，使用已提交的文件清单核对内容。重建时分块、时间及签名信息可能改变，请保留原始 APK。

## 5. 关键实现点

| 点 | 说明 |
|---|---|
| 前端打包踩坑 | **`aapt2 link -A` 在 Windows 下把条目写成 `assets/www\assets\...`(反斜杠)⇒ WebView 找不到 `index.html`(白屏)。改为在脚本里自己往 zip 写 `assets/www/...`(POSIX 分隔符),实测 122 条全部正斜杠、0 条反斜杠 |
| 明文 http | `AndroidManifest` 开 `usesCleartextTraffic` + `res/xml/network_security_config.xml` 显式允许;否则 WebView 直接拒绝加载 http |
| 扫码 | `ScanActivity`:系统 Camera(API1)预览 + **ZXing core** 解码(QR/128/39/93/EAN13/EAN8/ITF/DataMatrix),不联网、不用第三方 SDK |
| 手电 | 扫码页**点屏幕**开关闪光灯(仓库光线差时用) |
| 震动 | 扫中震 60ms,给现场一个"扫到了"的反馈 |
| 返回键 | WebView 能后退就后退,退到底再退出 App |
| 权限 | 仅 INTERNET / CAMERA / VIBRATE / ACCESS_NETWORK_STATE;相机在首次扫码时动态申请 |

## 6. 验证状态(2026-10-20)

### 6.1 已完成(不需要手机就能验的,全绿)

| 项 | 结果 |
|---|---|
| 构建 | `aapt2 + javac + d8(36.1.0)+ zipalign + apksigner` 全绿,产出 **2.3 MB** APK(整站前端在内) |
| 包信息 | `package=com.yinjia.mes.app`,`minSdk=24`(Android 7.0+),`targetSdk=34`,label=`银嘉MES`,launcher=`MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(证书 `CN=Yinjia MES Debug`);`zipalign 4` 通过 |
| 权限 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE |
| 相对路径 | 内置 `index.html` 引用 `./assets/...`(vite `base: './'`),`file://` 下可解析;Web 端同一份产物实测 10/10 不回归 |
| 明文 http | APK 内 manifest 实测 `usesCleartextTraffic=0xffffffff`(true)、`networkSecurityConfig=@0x7f060000` 已挂上 |
| 前端打包 | APK 内 `assets/www/` **122 个文件**、`index.html` 在、**0 个反斜杠条目**(踩坑见 §5) |
| dex 内容 | **317 个类** = 26 个自有类(`MainActivity` / `ScanActivity` / `Bridge` / `R.*`)+ 291 个 ZXing 类,数量与预期一致 |
| JS 桥契约 | 两侧逐字对得上:原生 `addJavascriptInterface(new Bridge(), "YjNative")` + `window.__yjScanResult(...)`;网页 `window.YjNative.scan/getBaseUrl` + `window.__yjScanResult = (code, ok) => …` |
| 网页回归 | 390 宽探针 **10/10**(加了扫码按钮后网页版行为不变:检测不到桥就不显示按钮) |
| 安装脚本 | `android\install.ps1` 冒烟通过:能找到 APK、能进入「等设备」循环、无设备时给出人话提示 |

### 6.2 待办:真机验证(本机做不了)

`adb devices` 为空;SDK 里**没有 AVD、没有系统镜像、也没有 cmdline-tools**(`sdkmanager` 不可用),
所以这台机器上无法自主起模拟器安装。需要**任一条**:

| 做法 | 怎么做 |
|---|---|
| **A. 插手机(最直接)** | 手机开「USB 调试」→ 连电脑 → `powershell -ExecutionPolicy Bypass -File android\install.ps1`(会等设备连上再装) |
| **B. 让我起模拟器** | 需要先下载系统镜像(约 1.0~1.3 GB,x86_64 API 34)+ 补 cmdline-tools;模拟器**没有真实相机**,只能验「启动 / 接口号保存 / 网页加载 / 表单流程」,验不了扫码取景 |
| **C. 先不动** | 包已在 `android/dist/`,等人到位再装;代码与文档已冻结 |

真机装好后要看的三件事:① 能否登录(接口号填对);② 「扫工单」取景方向是否正常(横/倒就调 `ScanActivity` 的 `setDisplayOrientation` 与预览尺寸);③ 扫出来的码是否落进正确的输入框(工单/物料)。

## 7. 已知限制 / 下一步

1. **未在真机验证**:相机预览方向、扫码速度要以真机为准(不同机型 preview 尺寸/方向有差异);
2. 目前只支持 **http/https** 的 MES 地址;若以后上 HTTPS 域名,这里什么都不用改;
3. 没有做「离线缓存 / 断网重试」;没有做 App 内自动升级(需要的话加个版本检查接口);
4. 扫码只回传**一段文本**(码内容)。工单码内容是 `工单号`(或 `公司代码@工单号@行号`),物料码是 `存货编码|批号` —— 解析交回网页(`parseBarcode` 已实现);
5. 若以后要在网页里用摄像头(不装 App),必须先给 MES 配 **HTTPS**。
## 8. 2026-11-05:一屏多个码时可以选择

用户口径:「手机扫码遇到多码不能选择」。

- **改前**:`MultiFormatReader.decodeWithState()` 一帧只解一个码,解到谁就回传谁 ——
  一沓工单码、一箱多袋料时,想扫指定那个必须先挪开别的;
- **改后**:改用 `GenericMultipleBarcodeReader`(整图 + 四象限递归)一帧找多个:
  - 一帧只有 1 个码 ⇒ 连续命中 **2 次**才回传(≈0.3 秒,够快,也不会误扫刚入镜的邻码);
  - 一帧 **≥2 个码** ⇒ **暂停解码 + 弹选择框**,每项显示 `工单 · GD-… 行1` /
    `物料 · YJ-… 批号 20261021` 这样的摘要,点哪个回传哪个;点「继续扫」回到取景继续扫;
- 行号仍按「1000 + 行号」还原(与网页 `scanCode.js` 同口径);选择框只是"选哪一个",解析仍在网页;
- 版本:`1.0.1`(versionCode 2)。`window.YjNative.appVersion()` 改成**直接读 APK 的 versionName**
  —— 以后发布只改 `build.ps1` 里 `$version` 一处,不用再同步 Manifest / MainActivity;
- 构建验证:`aapt2 / javac / d8 / zipalign / apksigner` 全绿;dex 里可见
  `GenericMultipleBarcodeReader`、`decodeMultiple` 与「扫到 N 个码,请选择」文案;
- ⚠ 仍属**未真机验证**:多码识别的实际速度取决于机型和镜头距离(标定 1280×720 预览),
  现场若觉得慢,把 `ScanActivity.FRAME_SKIP` 调小(现在 4)。
### 8.1 第二轮(对着《成型生产任务单》一页 9 个码实测)

> 用户:「实际上是 9 个码,但扫完后就弹出来 7 个码,扫到部分码就弹窗了,而且码和信息很难对应是哪一条的」

- **弹模态框就停了取景解码** ⇒ 只收到先入镜的那几个。现在改成**常驻覆盖面板**(占下半屏,
  `activity_scan.xml` 的 `multiPanel`):解码**不停**,边扫边往列表里追加,9 个能集齐;
- 每行**两段**:第一段 `工单 · GD-… 行N`(预判类型 + 关键字段),第二段 = **原始码全文**,
  和纸上「单据编号」列一致,照着纸就能挑;
- 面板出现后**不再自动回传**(只有单个码时才连续命中 2 次自动回传);
- 「重新扫」清空重来;返回键先收面板、再退出;
- 纸面配套:同一轮把《成型生产任务单》的「单据编号」列定宽并 `nowrap`,
  不再被折成 `GD-2026-11-001 / 8`(见 `tools/archive/_print-sheet-cols-20261105/`)。
### 8.2 第三轮(2026-11-05):按纸面顺序排列 + 多选扫码

> 用户:「下边的提示框能不能实现,按照图片中的顺序来对应的。生成工单领料和退料单
> 这个界面的扫码能不能支持多选。可以多个订单生成一对一的领料单。」

- **按纸面顺序**:列表不再按"谁先解出来"排,改成按条码在画面里的位置
  (上→下、左→右)排 —— 竖屏 `setDisplayOrientation(90)` 下 buffer(x,y) 映射到
  屏幕是 `(H-1-y, x)`,故排序键 = (x 升序, y 降序)。手机对着纸上那一列码,
  列表顺序就等于纸上序号;
- **多选扫码**:新增原生方法 `YjNative.scanMulti()`,以 `multi` 模式打开扫码页 ——
  面板每行可勾选(默认全选)、有「全选 / 重扫 / 取消」,确认后一次回传
  `window.__yjScanResultMulti([...])`;
- **网页侧**(「生成工单领料/退料单」页):多一个「扫多张」按钮(仅新版 APK 显示),
  勾选的码逐个解析成「工单号 + 行号」进待生成队列(重复的跳过并报数),
  再点「批量生成」——后端 `/create/batch` 本来就是**一张工单一对领料/退料单**;
- 版本:`1.0.3`(versionCode 4)。旧 APK 里没有 `scanMulti` ⇒ 按钮不出现(不会报错)。
### 8.3 第四轮(2026-11-05):只留一个「扫码」按钮

> 用户:「只要扫码一个按钮,然后扫码界面变成勾选确认就可以了。因为生成保持批量生成」

- 「生成工单领料/退料单」页只剩一个「扫码」,内部优先 `YjNative.scanMulti()`;
  老 APK 无此方法时退回单码 `scan()`;
- 多选模式下**收到第一个码就出勾选面板**(不再等第 2 个),底部按钮 `确定(N)`;
- 版本 `1.0.4`(versionCode 5)。

### 8.4 2026-11-06:适配本机 SDK(E:\SDK)并用 1.0.6 重新出包

> 用户:「帮我使用当前本地的 Android sdk 打包」

- **为什么动脚本**:本机 SDK 在 `E:\SDK`(build-tools 34.0.0 / 35.0.0 / 35.0.1、
  platforms android-34 / 35、platform-tools;无 cmdline-tools),旧脚本两处会卡:
  ① 只认 `ANDROID_HOME` / `%LOCALAPPDATA%\Android\Sdk` ⇒ 报「找不到 Android SDK」;
  ② d8 写死按 `36.1.0 → 37.0.0 → 34.0.0` 找的旧逻辑回落到 **34.0.0 的 d8 8.2.2**,
  在 JDK 23 上直接崩:`Compilation failed with an internal error: ... String.length() ... null`。
- **改法**:① 新增 [`sdk.ps1`](sdk.ps1) 里的 `Get-AndroidSdk`,`build.ps1` / `install.ps1`
  共用,探测链补上各盘根目录;② d8 改为**按 build-tools 版本号倒序取最新**
  (本机取到 35.0.1 的 **8.6.2**;34.0.0 继续负责 aapt2 / zipalign / apksigner);
  ③ platform 优先 android-34,没有则取现有最高。
- **产物**:`dist/yinjia-mes-1.0.6.apk` **2.53 MB**,
  versionCode **7** / versionName **1.0.6**,`minSdk 24` / `targetSdk 34`,
  包名 `com.yinjia.mes.app`,label「银嘉MES」。
- **验证(不需要手机的部分全绿)**:`apksigner verify` 通过(v2+v3,`CN=Yinjia MES Debug`);
  `zipalign -c 4` 通过;dex **327 类**(36 个自有类 + 291 个 ZXing 类,含
  `GenericMultipleBarcodeReader` 与 `scanMulti`);`assets/www` **159 个文件**、0 条反斜杠条目、
  `index.html` 与 `frontend/dist` **逐字节一致**(入口 chunk `index-u8jisrf6.js`);
  manifest 的 `usesCleartextTraffic=true` 与 `networkSecurityConfig` 均在。
  前端产物沿用已入库的 `frontend/dist`(与 `backend/src/main/resources/static` 逐字节一致),
  本次未重新 `npm run build`。
- **仍未真机验证**:`adb devices` 为空。手机插上后跑
  `powershell -ExecutionPolicy Bypass -File android\install.ps1` 覆盖安装即可
  (签名仍是同一把 `debug.keystore`,可直接覆盖 1.0.x 旧包)。


### 8.5 第五轮(2026-11-09):拍照上传附件走**原生相机**

> 用户:「点击拍照上传附件,并没有调用摄像机,摄像机就同一沿用之前的就行。」

- **根因**:页面跑在 `file:///android_asset/www`,WebView 对 `<input type=file capture>`
  **不会拉起相机**(壳原先连 `onShowFileChooser` 都没实现)⇒ 点「拍照/上传附件」毫无反应。
- **做法(复用扫码那台相机)**:`ScanActivity` 加 **photo 模式**
  (`am ... --ez photo true` / 内部 Intent):同一套 `Camera.open()` 预览 + 自动对焦 + 点屏幕开关手电,
  只是不再解码;底部多一颗大号「拍照」按钮 → `takePicture` → 压到长边 ≤1280 / JPEG 80 存缓存 →
  回传路径给 `MainActivity` → 转 `data:image/jpeg;base64,…` →
  `window.__yjPhotoResult(dataUrl, fileName)` → 网页当普通 `File` 走既有 `/attachment/upload`。
- **桥**:`YjNative.takePhoto()`(新)+ `YjNative.hasCamera()`;网页侧见
  `frontend/src/business/nativeCamera.js`(壳内走原生、浏览器自动退化回 file input)。
- **顺带**:WebChromeClient 补了 `onShowFileChooser` —— 网页里的文件框在 APK 里也能开
  (进相册/文件),不再是"点了没反应"。
- **验证**(Android 14 模拟器 + 真机待现场):
  - `adb install -r` 覆盖安装成功,`dumpsys package` = `versionCode=9 / versionName=1.0.8`;
  - dex 里可见 `takePhoto` / `hasCamera` / `__yjPhotoResult` / `btn_shoot` / `yj_photo_`;
  - 临时钩子(仅验证用,已回滚)直接进拍照页:**相机预览出来了、「拍照」按钮在、点了之后回到主界面,
    `logcat` 无 FATAL / 无 `YjPhoto` 报错**,权限弹窗也按预期出现。
  - ⚠ 尚未在真机上走完"拍照 → 上传 → 回填"整链(模拟器无真实镜头)。
- 版本 `1.0.8`(versionCode 9);证据截图 `tools/archive/_lab-native-photo-20261109/`。

---

## 9. 2026-11-15:出 **1.0.13** —— 1.0.12 之后的整站前端重打

> 用户口径:「帮我看下这个安卓的更新然后帮我重新打包」。

- **改动范围**:`android/` 原生代码 **零改动**(`git diff --numstat 019a12917..HEAD -- android/` = 0 文件;
  最后一次碰 `android/` 的提交就是 1.0.12 的出包提交 `019a12917`)。变的只是**打进 APK 的前端**
  —— 1.0.12 之后 **287 个提交 / 163 个前端源文件**(生产工单整页编制+草稿箱、样品检验、出货检验表观审批流、
  产成品入库多批次、库存以金蝶为准、检验数据记录明细表、角色字段视图、自定义字段父/子目录、采购链贯通、
  手机报工超量改弹窗 等)。所以本版 = **纯前端重打**,原生行为与 1.0.12 完全一致。
- **前端产物取证**:`frontend/dist`(173 文件)与 `backend/src/main/resources/static` **逐文件 SHA-256 全等**,
  而 static 由 HEAD `61ffe85f4`「前端静态产物同步」入库、时间紧接在最后一次 `frontend/src` 改动之后
  ⇒ 确认打进去的就是当前源码的构建产物。本次**未重跑 `npm run build`**(本机沙箱内 esbuild 报 `spawn EPERM`,
  绕法见 `docs/development/开发与质量.md`;不影响出包,因为 dist 已被上面两条取证钉死在 HEAD)。
- **版本号机制修正(本轮真问题)**:`AndroidManifest.xml` 原来硬写 `android:versionCode="13"` /
  `versionName="1.0.12"`,而 `aapt2 link` 的 `version-code` / `version-name` **只在 manifest 缺该属性时才生效**
  ⇒ 第一次出包的文件名是 1.0.13、`aapt2 dump badging` 却仍是 `versionCode=13 / 1.0.12`
  (装上去是"假发布":覆盖升级看着成功、版本没变)。已把这两个属性从 manifest 删除,
  版本只由 `build.ps1` 注入;重出后实测 `versionCode=14 / versionName=1.0.13`。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=14`、`versionName=1.0.13`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` 通过 |
| 体积/指纹 | `dist/yinjia-mes-1.0.13.apk` **2.74 MB**(2,870,731 字节),SHA-256 `93E3AFFE…4D704F` |
| 前端资源 | APK 内 `assets/www/` **173 个文件**,与 `frontend/dist` **逐文件 SHA-256 全等(0 失配)**;**0 个反斜杠条目**;`index.html` 逐字节一致 |
| dex | `class_defs_size=332`;`scanMulti / takePhoto / hasCamera / __yjPhotoResult / __yjScanResultMulti`、`GenericMultipleBarcodeReader` 全在 |
| 桥契约 | 前端用到的 `YjNative.*` 全在壳内(`scan/scanMulti/takePhoto/getBaseUrl/setBaseUrl/toast/appVersion`),三个回调均在 |
| 权限/明文 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE;`usesCleartextTraffic=true` + `networkSecurityConfig` 已挂 |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证** |

- **仍未真机验证**:手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` 覆盖安装即可
  (该脚本按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.13)。
- **出包脚本两个编码铁律**(本轮踩到):`android/build.ps1` **必须是 UTF-8 带 BOM**(缺 BOM 时
  Windows PowerShell 5.1 按 ANSI 解析,脚本里的中文全变乱码,`Write-Host` 日志成"鏀惰繘"这类);
  `AndroidManifest.xml` 也保持 BOM(保持既有约定,减少无意义 diff)。
- **既有隐患(非本次引入)**:壳没实现 `setDownloadListener` ⇒ APK 内点 CSV / 报表导出(`a.download`)不落盘;
  要支持需在 `MainActivity` 接 DownloadManager(另开任务)。

---

## 10. 2026-11-17:出 **1.0.14** —— 手机端登录页的服务器配置默认 = 服务器 IP:端口

> 用户口径:「手机端的登录界面的配置默认为服务器的 ip 和端口」。

- **改动**:`MainActivity.DEFAULT_BASE` `http://192.168.1.10:8090` → `http://36.140.66.163:8090`
  (与 `frontend/src/business/appConfig.js` 的 `API_ORIGIN` 对齐);`getBase()` 空值时返回默认值 ⇒
  **首装不再强制弹「接口地址」框**,直接进登录页;登录页在壳里多一行**只读**的
  「服务器地址 http://36.140.66.163:8090(默认)」+「如需修改请点顶部『设置』」。
  顶部「设置」对话框预填默认值、文案改为"默认已连服务器 X"。前端 `en.js` 补两条词条。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=15`、`versionName=1.0.14`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` —— 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.14.apk` **2.77 MB**(2,899,955 字节),SHA-256 `592D9F93…46AAE8C` |
| 前端资源 | APK 内 `assets/www/` **179 个文件**,与 `frontend/dist` **逐文件 SHA-256 全等(0 失配 / 179)**;**0 个反斜杠条目** |
| dex | `classes.dex` 内含 `http://36.140.66.163:8090`(**已无** `192.168.1.10`);`scanMulti / takePhoto / hasCamera / getBaseUrl / setBaseUrl` 全在 |
| 界面(ego 浏览器,壳内桩) | 登录页显示「服务器地址 http://36.140.66.163:8090 默认」+ 提示行,旧黄色「首次使用…」横幅消失;英语下整行已翻译、无残留中文;网页版不渲染这一行。证据 `tools/archive/_mobile-login-default-20261117/` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证** |

- **仍未真机验证**:手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` 覆盖安装即可
  (脚本按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.19)。
- **踩坑提醒(本轮再踩一次)**:`android/build.ps1` 与 `install.ps1` **必须保持 UTF-8 带 BOM**;
  用会丢 BOM 的编辑器/工具改完后,Windows PowerShell 5.1 会把中文注释按 ANSI 解析,
  直接报 `Unexpected token ')' in expression or statement`(语法错误位置还指在无关行上,极易误判)。
  改完用 `[System.IO.File]::ReadAllBytes(path)[0..2]` 核对 `EF BB BF`。

---

## 11. 2026-11-17:整站重打 **1.0.15**(APK 内前端追到最新源码)

> 用户口径:「重新打包 apk,确保是最新的状态」—— 1.0.14 出包在后,前端又落了好几轮改动,
> 手机里装的是缺功能的旧界面(整包嵌入模式:前端改了不重打 APK 就不生效)。

- **做法**:`cd frontend && npm run build`(全新构建,`dist` 命中 **179 个文件**)→
  `powershell -ExecutionPolicy Bypass -File android\build.ps1`(脚本第 1 步把 `frontend/dist` 整份收进
  `assets/www`)。**原生壳代码一行未改**(Java/资源/Manifest 均未动),所以扫描、拍照、接口号逻辑与 1.0.14 完全一致;
  本版只换包里的网页与版本号。`versionName=1.0.15`、`versionCode=16`(上一版 15 ⇒ 可覆盖升级)。
- **本版带上的前端改动**(1.0.14 之后):采购入库单「多仓库入库」按钮与明细分配界面(列表页内联表单同样可用)、
  一行明细拆多个仓库存放、仓库改多选弹窗、批量生单/合单生单弹窗表头总全选;以及 1.0.14 那轮的手机端
  登录页默认服务器地址(`http://36.140.66.163:8090`)。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 前端构建 | `npm run build` 成功(`✓ built in 1m 10s`,`dist` 179 个文件),主 chunk `index-C3fzy9Ph.js` |
| 包信息 | `com.yinjia.mes.app`、`versionCode=16`、`versionName=1.0.15`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` = 与 1.0.14 **同一把钥匙**);`zipalign -c 4` **Verification succesful** |
| 体积/指纹 | `dist/yinjia-mes-1.0.15.apk` **2.84 MB**(2,904,051 字节),SHA-256 `DFC7F722…53445AC1` |
| 前端资源 | APK 内 `assets/www/` **179 个文件**,与 `frontend/dist` **逐文件 SHA-256 全等(0 失配 / 0 缺失)**;**0 个反斜杠条目**;包内 `index.html` 主 chunk = `index-C3fzy9Ph.js`(与 dist 一致) |
| 新功能在包内 | `PanelxList-BADM9cVa.js` / `PanelxForm-Bl-hrrv9.js` 含「多仓库入库」文案,`index-CPksl9sA.js` 含「服务器地址」⇒ 本版确实是新前端 |
| dex | `classes.dex` 494,500 字节(壳代码未改,与 1.0.14 同类) |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证** |

- **BOM 踩坑(本轮复现并修复)**:编辑 `build.ps1` 时 UTF-8 BOM 被工具抹掉,`powershell -File` 直接
  `Unexpected token ')' in expression or statement`(报在第 35 行,真因是第 34 行中文注释被按 ANSI 读)。
  已把文件写回 **UTF-8 with BOM** 并复验 `Parser::ParseFile` = **0 errors** 后才出包。
  ⇒ **以后任何工具改完 `android/*.ps1`,先查前三字节 `EF BB BF`,再出包。**

---

## 12. 2026-11-17:重打 **1.0.16**(修「混料领料单不出纸」+ 标题/二维码改动)

> 用户口径:「生成工单领料扫码的时候,只有组装领料由自动打印,混料领料没有打印出来」→ 修完再打:
> 「标题都是生产领料单,加个后面括号备注是(组装还是混料就行);混料和组装的二维码是一样的,
> 需要在二维码上多一位作为混料领料还是组装领料的标记」。

- **本版带上的前端改动**(原生壳一行未改):
  1. 开单工作台按 `单据[]` **逐张**取打印载荷(以前只打顶层那张=组装),重复扫码路径后端也逐张补载荷;
  2. 纸面标题统一「生产领料单（组装）」/「生产领料单（混料）」;
  3. 领料单二维码 `0@工单号@(1000+行号)@A|M` —— A=组装、M=混料;前 3 段不变,老的三段工单码照旧能扫
     (解析器多返回一个 `kind`,老码为空)。
- **验证**:

| 项 | 结果 |
|---|---|
| 构建 | `npm run build`(177 文件,主 chunk 见 dist)+ `aapt2/javac/d8/zip/zipalign/apksigner` 全绿 |
| 包信息 | `com.yinjia.mes.app`、`versionCode=17`、`versionName=1.0.16`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc`,与上一版同一把钥匙);`zipalign -c 4` sucessful |
| 体积/指纹 | `dist/yinjia-mes-1.0.16.apk` **2.84 MB**(2,903,891 字节),SHA-256 `85FE126C…F31296DE` |
| 前端资源 | APK 内 `assets/www/` **177 个文件**,与 `frontend/dist` **逐文件 SHA-256 全等(0 失配 / 0 缺失)**、**0 个反斜杠条目** |
| 改动确实在包内 | `assets/www/assets/scanCode-*.js` 含新解析器的 `ASSEMBLY` 字面量(领料标记解析) |
| 打印链路实测 | 同一份源码在 5173 实跑:打印任务 #9「生产领料单（组装）」`0@GD-2026-11-0007@1004@A`、#10「生产领料单（混料）」`…@M`,两条 DONE ⇒ 两张纸都出(见 `tools/archive/_print-mix-slip-20261117/`) |

- ⚠ 手机端要装**这个新包**才有上述修复(整包嵌入前端);覆盖安装即可(versionCode 17 > 16,同签名)。

---

## 13. 2026-11-17:重打 **1.0.17**(生产领料扫哪张标签就开哪张单)

> 用户报障:「生产领料扫混料和扫组装的二维码,都是跳到组装的单据界面,这个不对。」

- **根因**:领料单纸面二维码第 4 段(1.0.16 新加的领料标记 `@A`/`@M`)在「生产领料」页被丢掉了 ——
  页面只把「工单号 + 行号」发给后端 `GET /px/mobilePick/locate`,后端只能按"命中整组、默认第一张=组装"打开。
- **改动**:
  1. 后端 `locate` 增可选参数 `kind`(组装/混料 或 A/M),传了就只在那一种单里定位;
     没有该类型的单回 `hint = no-doc-kind`(前端给一句人话提示);
  2. 前端 `business/mobilePick.js` 新增 `locateQueryOf(raw)`(纯逻辑 + 单测):把码拆成 wo/line/kind;
     页面「打开单据」与相机扫码都走它,并把 `kind` 传给后端。
- **实测**(5173,`GD-2026-11-0010 #3`,组装 `LL-…0047` / 混料 `LL-…0048`):

| 扫的码 | 打开 | 结论 |
|---|---|---|
| `0@GD-2026-11-0010@1003@M` | id=857 `LL-2026-11-0048`(**混料**) | ✅ |
| `0@GD-2026-11-0010@1003@A` | id=856 `LL-2026-11-0047`(**组装**) | ✅ |
| `0@GD-2026-11-0010@1003`(老三段码) | id=856(组装) | ✅ 行为未变 |

接口侧:不带 `kind` 仍是「整组、组装在前」;`kind=A/M/组装/混料` 各自命中;认不出的值按"不过滤"处理。
前端单测 **2021 项全过**。

- **验证**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=18`、`versionName=1.0.17`、`minSdk 24`、`targetSdk 34` |
| 签名/对齐 | 同一把钥匙(`b455080b…9cbc`);`zipalign -c 4` 通过 |
| 体积/指纹 | **2.84 MB**(2,903,977 字节),SHA-256 `4CB6BDD4…2BFF29` |
| 前端资源 | APK 内 `assets/www/` **178 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(0 失配/0 缺失)、0 反斜杠 |
| 改动在包内 | `assets/www/assets/scanCode-*.js` 含领料标记解析(`ASSEMBLY` 字面量) |

---

## 14. 2026-11-18:重打 **1.0.18**(退料可扫码 + 版面统一 + 扫工单码弹窗)

> 用户口径:「生产退料也要可以扫码退料而且前端页面要和生产领料对齐……其他的扫码也要和领料对齐。」
> 「如果领料退料扫的是工单码,就要弹窗选择是混料还是组装。如果是领料单上的二维码就直接跳转。」

- **改动**(全在前端,原生壳未改):
  1. 生产退料:顶部加「扫码定位」行(扫领料单码/工单号),扫到可退单直接进退料作业;不可退给提示;
  2. 生产退料版面与生产领料同一套(48px 顶栏 + 灰底 + 查询单据卡 + 卡片列表);
  3. 新增 `PickKindDialog`:扫**工单码**(分不出类型)弹窗选组装/混料;扫**领料单纸面码**(`@A`/`@M`)直接跳;
  4. 其他领料 / 其他退料 / 扫码混料 顶栏与生产领料统一(工序报工本来就是);
  5. keep-alive 回页也回焦扫码框;新增 13 条文案英文译名。
- **验证**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=19`、`versionName=1.0.18`、`minSdk 24`、`targetSdk 34` |
| 签名/对齐 | 同一把钥匙(`b455080b…9cbc`);`zipalign -c 4` 通过 |
| 体积/指纹 | **2.84 MB**(2,912,350 字节),SHA-256 `00D41427…7FE20A8` |
| 前端资源 | APK 内 `assets/www/` **180 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(0 失配/0 缺失)、0 反斜杠 |
| 界面实测 | 领料扫工单码弹窗选混料/组装、扫 `@M` 直接开混料单;退料扫 `@A` 直接选中可退单并出现作业区(见 `tools/archive/_scan-align-20261118/`) |

---

## 15. 2026-11-18:重打 **1.0.19**(退料作业改弹窗 + 分组可收起)

> 用户口径:「不要下面这个退料作业,应该是和生产领料一样弹窗到明细再扫码退料也可以点击。还有少了个收缩和扩展」

- 生产退料:去掉列表下方的内联「退料作业」;点行/「选这张退料」⇒ **弹窗「退料 · LL-…」**,弹窗里扫码退料;
  扫错料的提示显示在**弹窗内**(以前在页面顶部被遮罩挡住);「可退单据 N ›」分组**可展开/收起**。
- **验证**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=20`、`versionName=1.0.19`、`minSdk 24`、`targetSdk 34` |
| 签名/对齐 | 同一把钥匙(`b455080b…9cbc`);`zipalign -c 4` 通过 |
| 体积/指纹 | **2.84 MB**(2,912,350 字节),SHA-256 `875B2161…364DF6AB` |
| 前端资源 | APK 内 `assets/www/` **180 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(0 失配/0 缺失)、0 反斜杠 |
| 界面实测 | 收缩 85→0 行 / 展开 0→85;弹窗打开即聚焦物料框;扫本单料显示「本次可退 7」;扫错料弹窗内红字提示 |

---

## 16. 2026-11-17:整站重打 **1.0.20**(扫码混料改成「生产领料」那套两页)

> 用户口径:「扫码混料,应该和生产领料一样也是跳转到单据的明细里面再开始扫物料码,解锁对应的物料码,
> 然后根据连接电子秤的取数,点击确认。再扫其他的物料解锁,根据电子秤再确认。全部物料确认完毕后,
> 才可以提交。设计要和生产领料一致。不要独立的去设计。」+「打包apk」。

- **做法**:`cd frontend && npm run build`(dist 命中 **184 个文件**)→
  `powershell -ExecutionPolicy Bypass -File android\build.ps1`(第 1 步把 `frontend/dist` 整份收进 `assets/www`)。
  **原生壳代码一行未改**(Java/资源/Manifest 均未动)⇒ 扫描 / 拍照 / 接口号逻辑与 1.0.19 完全一致,
  本版只换包里的网页与版本号。`versionName=1.0.20`、`versionCode=21`(上一版 20 ⇒ 可覆盖升级)。
  设计说明见 `docs/development/扫码混料-20261118.md` §七。
- **本版带上的前端改动**(1.0.19 之后):扫码混料拆成列表页(`MobileMixScan`:查询单据 + 扫工单码定位 +
  未完成/已完成两组)与明细页(`MobileMixDoc`:扫物料码解锁 → 电子秤取数 → 「确认」覆盖写入 → 全部确认才可提交并自动打印);
  另有并行会话已提交的生产退料「弹窗到明细」等改动一并进包。
- **验证**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=21`、`versionName=1.0.20`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` —— 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.20.apk` **2.79 MB**(2,920,886 字节),SHA-256 `6C86074E…2D5106` |
| 前端资源 | APK 内 `assets/www/` **184 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(**0 失配 / 0 缺失 / 0 多余**)、**0 个反斜杠条目**;入口 chunk `index-BmtHM9TK.js` 与 8090 发布的一致 |
| 本版改动在包内 | `assets/www/assets/MobileMixDoc-CNYrawkM.js` + `MobileMixScan-DWOrX0Nt.js`(两页版);单测 391/391、`npm run build` 通过 |
| 装机后行为 | 与网页版一致(同一份 dist):手机端「手机扫码 → 扫码混料」即为两页流程;接口仍需服务器 8090(已含 `/px/mix/open`、`/px/mix/task`、`/px/mix/scanMaterial`) |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**(插上后跑 `android\install.ps1` 覆盖安装即可,脚本按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.20) |
| 自证脚本 | `tools/archive/_mix-doc-20261118/verify-apk.mjs`(逐文件哈希 / 反斜杠 / 体积指纹,可复跑) |

- **踩坑(本版再踩一次,README 已记过两回)**:改 `build.ps1` 的版本号时,编辑工具把文件开头的
  **UTF-8 BOM 抹掉了** ⇒ `powershell -File` 直接报 `Unexpected token ')' in expression or statement`
  (报的位置还在第 35 行的无关代码上)。修法:`node` 读成 UTF-8 再以 `\uFEFF` 前缀写回,
  核对 `[System.IO.File]::ReadAllBytes(path)[0..2]` = `EF BB BF` 后再出包。

---

## 17. 2026-11-19:出 **1.0.24**(整站前端重打 —— 其他退料可选退到哪个仓库)

> 用户口径:「手机扫码的其他退料,改为可以选择退料的仓库。」→ 改完 →「打包 apk」。

- **做法**:前端已由 `tools/scripts/rebuild-prod.ps1` 全量重打过(dist 191 个文件,与
  `backend/src/main/resources/static` 同一份产物)→ `powershell -ExecutionPolicy Bypass -File android\build.ps1`
  (第 1 步把 `frontend/dist` 整份收进 `assets/www`)。**原生壳代码一行未改**(Java/资源/Manifest 均未动)
  ⇒ 扫描 / 拍照 / 接口号 / 多码选择逻辑与 1.0.23 完全一致,本版只换包里的网页与版本号。
  `versionName=1.0.24`、`versionCode=25`(上一版 24 ⇒ 可覆盖升级)。
- **本版带上的前端改动**:「手机扫码 · 其他退料」的「退到仓库」下拉 —— 扫到物料就出现(库存命中也照样可改),
  默认带库存行所在的仓、可改成别的仓;手选后**粘住**(一次退好几条到同一个仓是常态),提交/清空复位;
  下拉**排掉停用仓**(`bs_wh` 15 个仓里 6 个停用、结存全为 0);其他领料不给选(仓位以库存行为准)。
  改动与实测细节见 `tools/archive/_other-ret-wh-20261119/README.md`。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 构建 | `aapt2 / javac / d8 / zip / zipalign / apksigner` 全绿;`assets/www` 收进 **191 个文件 / 8231 KB** |
| 包信息 | `com.yinjia.mes.app`、`versionCode=25`、`versionName=1.0.24`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` —— 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.24.apk` **2.82 MB**(2,958,382 字节),SHA-256 `AC39AA42AD78B7BA60DC20384DE14FE86860ED75A444E35AD78AD1D3DE254193` |
| 前端资源 | APK 内 `assets/www/` **191 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(**0 失配 / 0 缺失 / 0 多余**)、**0 个反斜杠条目**;入口 chunk `index-CT4iOomQ.js` 与 dist 一致 |
| 本版改动在包内 | `verify-apk-feature.mjs` 8 条全 PASS:`MobileOtherScan-C6ILIBwJ.js` 含「退到仓库」「库存仓」「仓库档案没加载出来」「mo-wh-sel/请选择仓库」;`scanOther-B_2u_sme.js` 含「仓库编码/仓库名称」「停用」 |
| 权限/明文 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE(与上一版一致) |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**(手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1`,脚本按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.24) |
| 自证脚本 | `tools/archive/_other-ret-wh-20261119/verify-apk-feature.mjs`(功能是否真在包里) + `tools/archive/_mix-doc-20261118/verify-apk.mjs`(逐文件哈希 / 反斜杠 / 指纹),都可复跑 |

- **BOM 又踩一次(第三次)**:用编辑器改 `build.ps1` 的版本号后,文件开头 BOM 又被抹掉
  (`23 20 62` 而不是 `EF BB BF`),`Parser::ParseFile` 直接 2 个语法错误。
  已按老办法写回 UTF-8 with BOM 并复验 **0 errors** 才出包 ⇒ 改完 `android/*.ps1` **先验三字节再出包**。

---

## 18. 2026-11-18:重打 **1.0.25**(合并 origin/main 后整站前端重打)

> 用户口径:「帮我把安卓打包了」。

- **前置取证(免重建前端)**:`frontend/dist` 与仓库跟踪的 `backend/src/main/resources/static`
  **192 个文件逐文件 SHA-256 全等**,且该 static 已随 HEAD 提交 ⇒ dist 就是当前 HEAD 的构建产物,
  直接进 build.ps1 第 1 步,无需 `npm run build`(沙箱里 npm build 仍会 esbuild EPERM)。
- **出包**:`powershell -ExecutionPolicy Bypass -File android\build.ps1`;`versionName=1.0.25`、
  `versionCode=26`(1.0.24 = 25 ⇒ 覆盖升级可用)。**原生壳代码一行未改**(Java/资源/Manifest 均未动),
  dex `class_defs_size` 仍为 **332**(与 1.0.13 一致 ⇒ 扫描/拍照/接口号逻辑不变)。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 构建 | `aapt2 / javac / d8 / zip / zipalign / apksigner` 全绿;`assets/www` 收进 **192 个文件 / 8242 KB** |
| 包信息 | `com.yinjia.mes.app`、`versionCode=26`、`versionName=1.0.25`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` = 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.25.apk` **2.83 MB**(2,962,568 字节),SHA-256 `56BC5414A57ED07F14E2EA05DB8F1DFB9E6D6C361D74C53975A96D95BF9E2873` |
| 前端资源 | APK 内 `assets/www/` **192 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(**192/192,0 失配**)、**0 个反斜杠条目**、`index.html` 逐字节一致(10011 字节) |
| 原生能力 | dex 字符串池含 `scanMulti / takePhoto / hasCamera / __yjPhotoResult / __yjScanResultMulti` |
| 明文/网络 | manifest 二进制树:`usesCleartextTraffic=true` + `networkSecurityConfig=@0x7f060000` 仍在(否则 WebView 打不开 http 后端) |
| 权限 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE(与上一版一致) |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1`(按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.25) |
| 自证脚本 | `tools/archive/_apk-1025-20261118/verify-apk.mjs`(条目/哈希/反斜杠/dex/manifest,可复跑) |

- **版本号仍只写 `build.ps1`**:manifest 未加 versionCode/versionName;`aapt2 dump badging` 复核
  `versionCode='26' versionName='1.0.25'` 与脚本一致 —— 否则就是 §0 记的「假发布」。

---

## 19. 2026-11-19:重打 **1.0.26**(合并 origin/main 后整站前端重打)

> 用户口径:「帮我重新打包一下」。

- **触发原因**:1.0.25 出包之后前端又重建过一次(commit `a75d08bc1`,入口 `index-iYdM11Gt.js`,
  `dist` 由 192 → **194 个文件**),并已随 `e8100a32a` 部署到服务器 ⇒ 手机端要跟上就得重出包。
- **前置取证(免重建前端)**:`frontend/dist` 与仓库跟踪的 `backend/src/main/resources/static`
  **194 个文件逐文件 SHA-256 全等** ⇒ dist 就是当前 HEAD 的构建产物,直接进 build.ps1 第 1 步。
- **出包**:`powershell -ExecutionPolicy Bypass -File android\build.ps1`;`versionName=1.0.26`、
  `versionCode=27`(1.0.25 = 26 ⇒ 覆盖升级可用)。**原生壳代码一行未改**,dex `class_defs_size` 仍为 **332**。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 构建 | `aapt2 / javac / d8 / zip / zipalign / apksigner` 全绿;`assets/www` 收进 **194 个文件 / 8257 KB** |
| 包信息 | `com.yinjia.mes.app`、`versionCode=27`、`versionName=1.0.26`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` = 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.26.apk` **2.83 MB**(2,966,837 字节),SHA-256 `CFB4EAD73C411D40754D696EAE4806F1209A1C05AC4F2FE95ED818EB0345C58D` |
| 前端资源 | APK 内 `assets/www/` **194 个文件**,与 `frontend/dist` 逐文件 SHA-256 全等(**194/194,0 失配**)、**0 个反斜杠条目**、`index.html` 逐字节一致(10011 字节) |
| 本版改动在包内 | `verify-apk-feature.mjs` 8 条全 PASS:入口 `index-iYdM11Gt.js`;`SampleFlow-DH6er9S_.js` 含「样品进度跟踪」;`PanelxList-zgzGfnrI.js` 含「产品整体尺寸」「立项编号」 |
| 原生能力 | dex 字符串池含 `scanMulti / takePhoto / hasCamera / __yjPhotoResult / __yjScanResultMulti` |
| 明文/网络 | manifest 二进制树:`usesCleartextTraffic=true` + `networkSecurityConfig=@0x7f060000` 仍在(否则 WebView 打不开 http 后端) |
| 权限 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE(与上一版一致) |
| 真机 | 本轮 `adb devices` 仍为空 ⇒ **仍未真机验证**;手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1`(按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.26) |
| 自证脚本 | `tools/archive/_apk-1026-20261119/verify-apk-feature.mjs`(功能是否真在包里) + `tools/archive/_apk-1025-20261118/verify-apk.mjs`(条目/逐文件哈希/反斜杠/dex) |

- **版本号仍只写 `build.ps1`**:manifest 未加 versionCode/versionName;`aapt2 dump badging` 复核
  `versionCode='27' versionName='1.0.26'` 与脚本一致 —— 否则就是 §0 记的「假发布」。

---

## 20. 2026-12-02:重打 **1.0.27**(手机端只留「手机扫码」+ `/m` 图标首页)

> 用户口径:「重新打包apk」。

- **本版前端改动**(commit `1492c1b4d`):手机端(APK / 手机浏览器)导航只剩「手机扫码」、
  落地页 = `/m` 图标首页、抽屉第一屏平铺带图标;电脑端零改动。判定
  `?mobile=1|0` > `localStorage.mes_mobile_mode` > 原生壳 > 手机 UA(不含 iPad)。
  界面取证见 `tools/archive/_mobile-scan-home-20261202/`。
- **为什么用 `-WebDist` 而不是直接打 `frontend/dist`**:出包当时工作区有**别的任务没提交的前端改动**
  (`core/views/MergePickDocsDialog.vue`、`SelectVoucherDialog.vue` 等),而 `frontend/dist` 是构建产物
  —— 谁最后 build 一次就是谁的。这版按「只含已提交状态」出:临时工作树指向 `HEAD`,
  在那里 `npm run build`,再 `build.ps1 -WebDist .tmp/apk-head/frontend/dist`。
- **出包**:`powershell -ExecutionPolicy Bypass -File android\build.ps1 -WebDist .tmp\apk-head\frontend\dist`;
  `versionName=1.0.27`、`versionCode=28`(1.0.26 = 27 ⇒ 覆盖升级可用)。**原生壳代码一行未改**,
  dex `class_defs_size` 仍为 **332**。

| 项 | 结果 |
|---|---|
| 构建 | `aapt2 / javac / d8 / zip / zipalign / apksigner` 全绿;`assets/www` 收进 **209 个文件 / 9302 KB** |
| 包信息 | `com.yinjia.mes.app`、`versionCode=28`、`versionName=1.0.27`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` = 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.27.apk` **3.20 MB**(3,353,205 字节),SHA-256 `617C3D939A6AB379260AC8508211050E7EB888EB24BE81D89CE4D6A437E00693` |
| 前端资源 | APK 内 `assets/www/` **209 个文件**,与**干净 HEAD 构建**的 dist 逐文件 SHA-256 全等(**209/209,0 失配**)、**0 个反斜杠条目**、`index.html` 逐字节一致(9850 字节) |
| 本版改动在包内 | `verify-apk-feature.mjs` 11 条全 PASS:入口 `index-BTi5kABF.js`;`MobileHome-D-0jBRyl.js` 在包内且含「选一个面板开始扫码作业」;入口 chunk 含 `mes_mobile_mode` / `mobileScan` / 生产扫码登记 / 实验室记录手机登记 |
| 原生能力 | dex 字符串池含 `scanMulti / takePhoto / hasCamera / __yjPhotoResult / __yjScanResultMulti` |
| 明文/网络 | manifest 二进制树:`usesCleartextTraffic=true` + `networkSecurityConfig=@0x7f060000` 仍在(否则 WebView 打不开 http 后端) |
| 权限 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE(与上一版一致) |
| 真机 | 本轮 `adb devices` 为空 ⇒ **仍未真机验证**;手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1`(按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.27) |
| 自证脚本 | `tools/archive/_apk-1027-20261202/verify-apk-feature.mjs`(功能是否真在包里) + `tools/archive/_apk-1025-20261118/verify-apk.mjs <apk> <dist>`(条目/逐文件哈希/反斜杠/dex) |

- **版本号仍只写 `build.ps1`**:manifest 未加 versionCode/versionName;`aapt2 dump badging` 复核
  `versionCode='28' versionName='1.0.27'` 与脚本一致 —— 否则就是 §0 记的「假发布」。
- **踩坑(第四次)**:用编辑工具改 `build.ps1` 的版本号时,文件开头的 UTF-8 BOM 又被抹掉,
  `powershell -File` 当场报 `Unexpected token ')'`(第 44 行,中文注释按 GBK 读乱后括号错位)。
  修法:`[System.IO.File]::WriteAllText($p, $txt, [System.Text.UTF8Encoding]::new($true))` 补回 BOM,
  改完先跑一次脚本自证能解析。

---

## 21. 2026-12-02:重打 **1.0.28**(手机扫码:生单先选类型 + 物料码批号/数量信息条 + 数量口径)

> 用户口径:「打包安装包」。

- **本版前端改动**(已在 HEAD,两批):
  ① 生成工单领料/退料单**扫工单码先选**「组装领料 / 混料领料」,只建选中的那一种;
  ② 物料码里的**批号/数量**显示出来并**连带出仓库**(纯展示),扫到的那批这次不领 ⇒ **标黄**;
  ③ 生产领料数量默认=**需求数量**、其他领料/生产退料/其他退料默认 **0**,都不再带强制小数。
  说明见 `docs/development/扫码领料-生单类型选择与数量口径-20261202.md`、
  `docs/development/手机扫码-物料码批号数量显示与标黄-20261202.md`。
- **出包方式**:工作区当时有**别的任务未提交的前端改动**(`DocSelectRail.vue`、`QcFlowMonitor.vue`),
  所以按「干净 HEAD」出:临时工作树指向 `HEAD=91e0050ef` → 在那里 `npm run build`
  → `android\build.ps1 -WebDist .tmp\apk-head\frontend\dist`。
- **版本**:`versionName=1.0.28`、`versionCode=29`(1.0.27 = 28 ⇒ 覆盖升级可用)。
  **原生壳代码一行未改**,dex `class_defs_size` 仍为 **332**。

| 项 | 结果 |
|---|---|
| 构建 | `aapt2 / javac / d8 / zip / zipalign / apksigner` 全绿;`assets/www` 收进 **211 个文件 / 9321 KB** |
| 包信息 | `com.yinjia.mes.app`、`versionCode=29`、`versionName=1.0.28`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` = 与上一版**同一把钥匙** ⇒ 可覆盖升级);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.28.apk` **3.21 MB**(3,361,574 字节),SHA-256 `2223932C96D3F502248F8EC18789E34787C7C86092A7A063C387370D98D0B8EC` |
| 前端资源 | APK 内 `assets/www/` **211 个文件**,与**干净 HEAD 构建**的 dist 逐文件 SHA-256 全等(**211/211,0 失配**)、**0 个反斜杠条目**、`index.html` 逐字节一致(9850 字节) |
| 本版改动在包内 | `verify-apk-feature.mjs` **20 条全 PASS**:入口 `index-Birg7mFp.js`;`ScanCodeInfo-BDhu6VxX.js` 含「二维码里的批次号与数量只作参考」「该批可用」「码里这一批在库存里没有找到」;`MobilePickCreate-UOJ_klZb.js` 含「生成哪种领料单」「组装领料」「混料领料」且带 `kind`;三个明细页含 `is-skip` 标黄类与「这次不领」 |
| 原生能力 | dex 字符串池含 `scanMulti / takePhoto / hasCamera / __yjPhotoResult / __yjScanResultMulti`;dex 494500 字节 |
| 明文/网络 | manifest 二进制树:`usesCleartextTraffic=true` + `networkSecurityConfig=@0x7f060000` 仍在(否则 WebView 打不开 http 后端) |
| 权限 | INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE(与上一版一致) |
| 真机 | 本轮 `adb devices` 仍为空 ⇒ **未真机验证**;手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1`(按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.28) |
| 自证脚本 | `tools/archive/_apk-1028-20261202/verify-apk-feature.mjs`(功能是否真在包里) + `tools/archive/_apk-1025-20261118/verify-apk.mjs <apk> <dist>`(条目/逐文件哈希/反斜杠/dex) |

- **版本号仍只写 `build.ps1`**:manifest 未加 versionCode/versionName;`aapt2 dump badging` 复核
  `versionCode='29' versionName='1.0.28'` 与脚本一致 —— 否则就是 §0 记的「假发布」。
- **`android/dist/` 只留最新一版**(沿用 2026-12-02 用户口径「清理安装包,只留最新的」):
  本轮出包后已删掉 `yinjia-mes-1.0.27.apk` 与其 `.idsig`;要旧版按提交 + `-WebDist` 重建(见 §4)。

---

## 22. 2026-12-08:重新出 **1.0.37**（⚠ 已被 §23 的 1.0.38 取代：同一批改动 + 三段各自一张卡）(自制料拍照两面改称流程卡/配料表 + 列表只显示已保存 + 三段可收缩),`dist/` 只留这一版

> 用户口径:「打包最新安装包,并且只保留最新的」。

- **本版前端改动**(`928f30e46`,原生壳**一行未改** —— Java/资源/Manifest 全未动,扫描/拍照/接口号逻辑与 1.0.36 完全一致):
  1. 自制料制程拍照:两面称呼 **正面/反面 → 流程卡/配料表**。**只改显示** ——
     `business/selfmadePhoto.js#FACES` 的 `label/short` 改了,`field` 仍是 `正面照片`/`反面照片`,
     附件锚点、后端 `FACE_FRONT/FACE_BACK`、`rd_selfmade_detail` 两列全部原样(改一个字就是存量照片全部失联);
  2. 列表**只显示已保存的单据**(用户口径「现在显示的垃圾单据太多了」):点过保存 / 明细至少一行填了子批次号 /
     已拍过照片 —— 三条任一保留;拍了一半的活草稿不会被藏掉;
  3. 列表分三段且**每段可收缩**:没录子批次 / 待拍照(带「已完成 a/b 件」)/
     **已拍照完成(完成行数 = 行数)单独一段、排最下方、默认收起**。
  改动细节与界面取证见 `tools/archive/_selfmade-photo-saved-list-20261208/README.md`。
- **出包方式(为什么直接用 `frontend/dist`)**:本仓库常有多会话并行,`frontend/dist` 是构建产物,
  直接打会把**别人没提交的前端**烘进工人手机。出包前逐项取证过:
  1. `frontend/dist`(228 个文件)与 `backend/src/main/resources/static` **逐文件 SHA-256 全等**(0 失配);
  2. 该 static 由 HEAD 入库(最后一次 `frontend/src` 提交 `e7c37c0e3` 与最后一次 static 同步**同一个提交**);
  3. 工作区当时只有**别的会话**正在改的 `MergePickDocsDialog.vue` 一个未提交文件(且它**不在**该 dist 里 ——
     dist 的入口 chunk 是 `index-ahmkfpBj.js`);
  4. dist 里的 `MobileSelfmadePhoto-o8-WcX0q.js` 含「已拍照完成」等本轮文案 ⇒ 就是本轮源码的构建产物。
  ⇒ 本次**未重跑 `npm run build`**,打的就是 HEAD 那份产物。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `package=com.yinjia.mes.app`、`versionCode=38`、`versionName=1.0.37`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名/对齐 | `apksigner` 证书 `CN=Yinjia MES Debug`,SHA-256 `b455080b69046052887e6c5d5afe8dd2472b2d5f873f91479d75cd5d97159cbc`(**与上一版同一把钥匙** ⇒ 可覆盖升级;versionCode 38 > 37);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.37.apk` **3,440,970 字节(3.28 MB)**,SHA-256 `131381F3A93B35E60AF6485867B04B2979B2B8BB08A2B9F86A8CDADB75D83547` |
| 前端资源 | APK 内 `assets/www/` **228 个文件 = dist 228 个,逐文件 SHA-256 全等(0 失配 / 0 缺失 / 0 多余)**、**0 个反斜杠条目**;入口 `index-ahmkfpBj.js` |
| 与服务器同一构建 | 8090 重打包后 `GET /index.html` 与 APK 内 `index.html` **入口 chunk 同为 `index-ahmkfpBj.js`**(重打包前本地 jar 还停在 `index-DWqdtEqe.js`,顺手一并修正) |
| 本版改动在包内 | `assets/www/assets/MobileSelfmadePhoto-o8-WcX0q.js` 含「流程卡」「配料表」「已拍照完成」「只显示电脑端已保存的单据」「照片数量完整」「一件拍两面:先拍流程卡」六条全中 |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;手机插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1`(按 `LastWriteTime` 取 `dist\` 下最新 APK,即 1.0.37) |
| 自证脚本 | `tools/archive/_apk-1037-20261208/verify-apk.mjs`(自己解 zip 中央目录:逐文件哈希 / 缺失 / 多余 / 反斜杠 / 入口 chunk / 六条文案),跑出 `RESULT: PASS` |

- **`android/dist/` 只留最新一版**(用户口径「只保留最新的」):本轮删掉
  `1.0.28 ~ 1.0.36` 共 **9 个 APK + 9 个 .idsig**(约 29 MB),现在 `dist/` 只剩
  `yinjia-mes-1.0.37.apk` 与 `yinjia-mes-1.0.37.apk.idsig`。
  `android/build/` 下 `base.apk` / `aligned.apk` / `res.zip` 这三个**未签名中间产物**也一并清了(下次出包会重建)。
  要旧版做回滚:按提交 + `-WebDist` 重建(见 §4 开头那段)。
- **踩坑(本轮没有,但有两条必须记住)**:
  ① `android/build.ps1` 与 `install.ps1` **必须保持 UTF-8 带 BOM** —— 本轮改用
  `[System.Text.UTF8Encoding]::new($true)` 回写并复验 `EF BB BF` 后才出包;
  ② `dist/` 与 `build/` **不在 git 里**(`.gitignore`),所以"只留最新一版"是**本地目录**的口径,
  提交里不会带 APK —— 要归档只能自己拷。
---

## 23. 2026-12-08:重出 **1.0.38** —— 自制料拍照「每个展开应该是自己对应的,而不是合在一个大块里面」

> 用户口径:看到 1.0.37 的列表后指出 —— 三段的标题虽然都能点,但**三段的单据卡片还挤在同一张卡里**,
> 收起一段时别段的卡片仍留在那个大块中,看不出"这一段到底收了哪几张"。
> 要求:**每段是自己的一张卡**,展开/收起只影响它自己。

- **改法**(纯前端,`MobileSelfmadePhoto.vue`,原生壳一行未改):
  - 原来 = 【一张卡:段标题 ×3 打头 + 全部单据卡平铺】;改后 = **【卡 ×3,每张 = 自己的段标题条 + 自己那几张单】**;
  - 模板从"先渲染三个标题、再渲染打平的 rows"改成 `v-for="sec in visibleSections"` 外层一张 `section`,
    内层 `v-for="d in listRows.slice(sec.from, sec.to)"` —— **每张卡只切自己那段**(段边界仍由
    `business/selfmadePhoto.js#groupDocs` 打平算出,纯逻辑没变);
  - 段标题条做成卡片自带的一条标题带(负 margin 铺满内边距、上圆角);**收起时整张卡塌成一条圆角小卡**,
    高度实测 58px,别段一张单据都不受影响;
  - 「已拍照完成」那张卡绿边 + 绿色标题带,与「待拍照」一眼分开;
  - 「没录子批次」仍是有内容才出现(异常态,一条都没有就不占屏)。
- **单测**:新增「每段切出来的就是自己那几张单(收起只影响自己)」——把 `rows.slice(from,to)` 的口径钉死:
  三段合起来 = 全部单(不重不漏);收起任一段只让它自己切出空数组,别段原样。`selfmadePhoto.test.js` **12/12 通过**。
- **界面实测**(ego 浏览器):
  - 5173(源码):`sectionCards=2`、每张卡 `hasOwnHeader=true`、各自 `docs` 正确;收起待拍照后
    该卡 `boxH=58`、已完成卡不变;再展开已完成,`_PROBE_20261208_DONE` 出现在**它自己那张卡里**;
  - **8090(打包版,430×900 手机宽度,关缓存)**:两张卡 `boxTop` 分别 350 / 673,收起待拍照后两张都是 58px
    高的标题条 —— 证明确实是两张独立的卡(`ego/round-04-8090-mobile*.png`)。
- **本版同时带上云端那批前端**(合单送货单 / 采购订单打印额度,`178c2e4b5` 之前),
  入口 chunk 由 `index-ahmkfpBj.js` 变为 `index-DaubEpME.js`。
- **验证**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=39`、`versionName=1.0.38`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `CN=Yinjia MES Debug`,`b455080b…9cbc`(同一把钥匙 ⇒ 1.0.37 可直接覆盖);`zipalign -c 4` exit 0 |
| 体积/指纹 | **3,445,066 字节(3.29 MB)**,SHA-256 `FB7AC13B2FC9D448F4796CF0D2829E69D9C5228EA7CC33D328780A40C701F80D` |
| 前端资源 | APK 内 `assets/www` **228 = dist 228,逐文件 SHA-256 全等**(0 失配/0 缺失/0 多余)、0 反斜杠 |
| 改动在包内 | `MobileSelfmadePhoto-Bvc8o8F4.js` 含 `sm-card-group`(每段一张卡的标记)+ 流程卡/配料表/已拍照完成等六条文案 |
| 与服务器同一构建 | 8090 换来包后 `GET /index.html` = `index-DaubEpME.js`,与 APK 内一致 |
| 真机 | `adb devices` 为空 ⇒ 仍未真机验证;插上后跑 `android\install.ps1` |
| 自证脚本 | `tools/archive/_apk-1037-20261208/verify-apk.mjs`(已指向 1.0.38)⇒ `RESULT: PASS` |

- **`android/dist/` 只留最新**:删掉 `yinjia-mes-1.0.37.apk` 与 `.idsig`,现在只有 1.0.38 一对;
  `android/build/` 的 `base.apk` / `aligned.apk` / `res.zip` 中间产物也再次清掉。
- **并发提醒(本轮真踩到)**:打包时另一个会话正在改 `MergePickDocsDialog.vue` 并**先一步同步了 static**
  (`index-C5V8xVMF.js`,不含本轮改动)。出包前比对了 chunk:他们的那份**包含**我 12-08 上午的改动、
  但**不含**这轮的每段一张卡 ⇒ 于是用当前工作区(含他们已提交的提交 + 我这两处未提交源码)重新
  `npm run build` 再覆盖同步,打出来的包两边的改动都在;并从 8090 的 `index.html` 复核到新入口生效。
---

## 24. 2026-12-09:出 **1.0.41** —— 分出 1.0.40 之后的前端(扫码混料分锅+配料批次号 / 工序参与排产 / 报工自审直审)

> 用户口径:「给我打包一下安卓新版本」。

- **做法**:`android/build.ps1`(原生壳 Java/资源/Manifest **一行未改**)→ 把 `frontend/dist` 整份收进 `assets/www`
  → `aapt2 / javac / d8 / zip / zipalign / apksigner`。`versionName=1.0.41`、`versionCode=42`(上一版 41 ⇒ 可覆盖升级)。
- **本版带上的前端改动**(`a1c9deccc`(1.0.40 出包)→ HEAD `78efec34a`):
  1. **扫码混料 · 分锅混料 + 配料批次号**(头号改动):手机端混料单上填「最大混料重量」并落库
     (`plang.混料最大重量`,关后台不丢)→ 按剩余量自动算**本批应投**(剩余应投 × 本锅重量 ÷ 剩余合计,折 kg 加总);
     一批 = 一张混料单 = 一条混料记录 = 一件半成品;按钮「提交本锅」,提交后停在页内给结果卡(去称重 / 继续下一锅);
     电脑端混料记录与纸面显示**配料批次号 + 第 N 锅**;
  2. 工序「参与排产」标识(投料不排产,只报工/选初始排产线)+ 工序「默认车间」下拉改真实车间并接入排产判据;
  3. 手机工序报工:有「本人自审」的账号**提交即直审**;
  4. 产成品入库不再覆盖手填仓库、自动草稿不预填仓库;
  5. 产品文件列表点状态改 `?docNo=` 深链(跨页签不再停在上一张单);
  6. 混料物料清单加「超额数量%」(默认 3)、单支含量按理论最高灌料重量×比例。
- ⚠ **依赖服务器新版 jar**:分锅混料要 `2947c7239` 那版(`/px/mix/weight`、按锅计划与提交),服务器当前跑的是
  `c079911d2` ⇒ **要一并部署 jar**,否则手机上分锅那张卡点下去会报错;其余前端项老 jar 可用。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=42`、`versionName=1.0.41`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` = 与 1.0.40 **同一把钥匙**);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.41.apk` **3.34 MB**(3,502,410 字节),SHA-256 `2E0D6DEDDE81B0893F555835C6F55F405D2DBC1E5C25597CD2C47DD6647D362D` |
| 前端资源 | APK 内 `assets/www` **228 个文件**,与仓库 `backend/src/main/resources/static`(HEAD 产物)**逐文件 SHA-256 全等(0 失配 / 0 缺失 / 0 多余)**、**0 反斜杠条目**;入口 `assets/index-e2nVGSf9.js` |
| dex | 494,612 字节;`scanMulti / takePhoto / hasCamera / __yjScanResultMulti / GenericMultipleBarcodeReader / http://36.140.66.163:8090` 全在(壳未改) |
| 改动在包内 | `MobileMixDoc` 含「最大混料重量 / 本批应投 / 提交本锅 / 继续下一锅」;`MixRecordList` 含「配料批次号」;`PanelxList` 含 `?docNo=` +「本人自审」;`ScheduleBoard` 含「参与排产」 |
| 自证脚本 | `node tools/archive/_apk-1041-20261209/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **并发踩坑(本轮)**:包打完(11:29:03)后,另一个会话的构建把 `frontend/dist/assets` 删掉一半(228 → 150、入口 chunk 缺失),
  已用 `robocopy backend\src\main\resources\static → frontend\dist /MIR` 复原;本包已先按「APK 内 228 个文件 = static 228」逐字节钉死,
  不受影响。⇒ **下次出包前仍要先比对 `dist` 与 `static` 是否一致**,别把别人半截的 dist 烘进包。
- **`android/dist/` 只留最新**:删掉 1.0.0 / 1.0.6 / 1.0.13 / 1.0.25 / 1.0.26 五个旧包(10 个文件),现在只有 1.0.41 一对;
  `android/build/` 中间产物也清掉。
---

## 25. 2026-12-09:重出 **1.0.42**(1.0.41 之后的前端 —— 补工单 / 混料批次号复用+最大重量页面缓存 / 自制料数量与二维码)

> 用户口径:「重新打包修改后的内容」—— 把 1.0.41 出包(11:29)之后提交的 8 个提交重新打进包。

- **做法**:`frontend/dist` 整份收进 `assets/www` → `aapt2 / javac / d8 / zip / zipalign / apksigner`;
  **原生壳一行未改**。`versionName=1.0.42`、`versionCode=43`(上一版 42 ⇒ 可覆盖升级)。
- **本版带上的前端改动**(`78e48c78e` → HEAD `31db0069e`):
  1. **生产工单「补工单」**:欠产按缺口(需求数量 − 已审核入库数量)另建独立工单(新 GD 号 +「是否补工单 /
     补工单来源工单号 / 来源行 id」),原单数量与销售订单占用都不动;原单结案判据改「入库 + 补产计划量 ≥ 排产」
     (接口/服务/触发器三处同源),删补工单时原单结案退回;列表两列 + 权限词 `replenish`;
  2. **扫码混料**:配料批次号改按**物料批次组合复用**(同批次沿用同一个号、只加「第 N 锅」);
     **「最大混料重量」改成只在页面内缓存(不写库)**—— 撤销 1.0.41 的 `plang.混料最大重量` 与 `/px/mix/weight`,
     输入防抖只重拉一次明细;转速 / 物料水分提交后沿用;
  3. **自制料**:子批次新增「数量」列,二维码改 `材料名#主批次#总数量`(录入 / 查询 / 导出 / 打印同格式)。
- ⚠ **依赖服务器新版 jar + 3 条迁移**:补工单(`plang` 三列 + 结案触发器 + `replenish` 授权)、
  自制料数量列与 `yj_field`、混料新接口口径(`maxWeight` 查询参数)。服务器当前 `c079911d2`(台账 #123)
  ⇒ **要连同 jar 与迁移一起部署**;只装 APK 不换 jar,补工单按钮 / 本批应投 / 自制料数量都不会出来。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=43`、`versionName=1.0.42`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,`b455080b…9cbc` = 与 1.0.41 **同一把钥匙**);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.42.apk` **3.34 MB**(3,502,497 字节),SHA-256 `B41D7208F552F453B2F4634B420AB97F636AB20933DF9973220FCF389E36EF0E` |
| 前端资源 | APK 内 `assets/www` **229 个文件**,与 `frontend/dist`(= 仓库 `static`,229 文件 / 0 失配)**逐文件 SHA-256 全等**、0 反斜杠;入口 `assets/index-DmfyvQgb.js` |
| dex | 494,612 字节;`scanMulti / takePhoto / hasCamera / http://36.140.66.163:8090` 全在(壳未改) |
| 改动在包内 | `MobileMixDoc` 含「最大混料重量 / 本批应投 / 上次配料批次号」;`WorkOrderList` 含「补工单 / 补产 / replenish」;`selfmadeQty` 含 `#`;`SelfmadeQuery` 含「总数量」 |
| 自证脚本 | `node tools/archive/_apk-1042-20261209/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **`android/dist/` 只留最新**:删掉 1.0.41 一对,现在只有 1.0.42;`android/build/` 中间产物也清掉。
---

## 26. 2026-12-09:重出 **1.0.43**(对齐 origin/main:批次号日期-序号 / 跳检审核 / 历史送货单打印 / 打印纸型可调 / 混料拆锅)

> 用户口径:「打包一下新的安装包」—— 把 1.0.42 之后对齐 origin/main 的整批改动(47 个提交 / 17 个动前端)打进包。

- **做法**:`frontend/dist` 整份收进 `assets/www` → `aapt2 / javac / d8 / zip / zipalign / apksigner`;
  **原生壳一行未改**。`versionName=1.0.43`、`versionCode=44`(上一版 43 ⇒ 可覆盖升级)。
- **本版带上的前端改动**(`06d37deff` → HEAD `d8f2c7c9d`):
  1. **批次号改「日期-序号」**(`yyyyMMdd-NN`):按**不同物料编码**取号(不同物料可以是同一个号)、打印与生单
     共用一个号池;号落明细行、单头只在整单只有一个物料时带;下游逐行继承;作废回收只数存活行;
  2. **来料检验单「跳检审核」**:不填合格数量直接审核、整单全数进采购入库(生产加急);明细加
     「不合格率 / 是否全部入库」并随链带入采购入库行;
  3. **历史送货单打印**重做:选单 → 弹窗填「每箱数量 / 批次号」→ 打印,下方打印记录可**补打**;
     合单的一批单一起打;**双击行**进入打材料码(去掉了采购订单跳转链接);
  4. **打印纸型可调**(自动 / 纵向 / 横向 / 联单)+ 全版式打印基线(`@page` 钉纸型、线宽 / 字号 / 纯黑);
     打印订单无金额弹窗补备注列;
  5. **混料**:同一物料一锅只能一个批次(不同批次拆锅编号)、分锅提示与后端拦截对齐;
     配料批次号只在同一天内复用(跨天取新号、流水超 99 加位);
  6. en 词条并集补 51 条;合并 origin/main 22 / 39 个远端提交。
- ⚠ **依赖服务器更新 jar + 迁移**:部署台账最新 #130 换 jar 到 `e13a9b24b`(入口 `index-Bi3tz_3t.js`)、
  #131 只补了 `yj_batch_no_seq` 号池迁移未换 jar;本包前端已到 HEAD `d8f2c7c9d` ⇒
  送货单「弹窗填每箱数量 / 打印记录 / 双击行」、打印纸型、跳检审核、混料拆锅都需要**更新的 jar 与迁移**,
  只装 APK 不换 jar 会缺接口。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=44`、`versionName=1.0.43`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(`CN=Yinjia MES Debug`,`b455080b…9cbc` = 与 1.0.42 **同一把钥匙**);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.43.apk` **3.36 MB**(3,519,262 字节),SHA-256 `9285BE09197BC9EBBAD98784109CDF5729A335F634D50F18053B44ED79294F77` |
| 前端资源 | APK 内 `assets/www` **233 个文件** = `frontend/dist`(= 仓库 static,233 文件 / 0 失配),**逐文件 SHA-256 全等**、0 反斜杠;入口 `assets/index-B6ha8UpL.js` |
| dex | 494,612 字节;`scanMulti / takePhoto / hasCamera / http://36.140.66.163:8090` 全在(壳未改) |
| 改动在包内 | `SupplierDeliveryNotePrint` 含「每箱数量 / 打印记录 / 补打」;`PanelxList` 含「纸型 / 联单 / 跳检审核」;`MobileMixDoc` 含「本锅 / 最大混料重量」 |
| 自证脚本 | `node tools/archive/_apk-1043-20261209/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **`android/dist/` 只留最新**:删掉 1.0.42 一对,现在只有 1.0.43;`android/build/` 中间产物也清掉。

---

## 27. 2026-12-11:出 **1.0.44**(对齐服务器 bc0cbb742:扫码领料用料表/分批生单/混料多轮 / 送货单联单窄纸 / 水分改称重 / 标识卡版式 / 使用记录汇总表)

> 用户口径:「打包一个新的手机版给我」—— 把 1.0.43 之后的整批前端改动打进包。

- **做法**:`frontend/dist` 整份收进 `assets/www` → `aapt2 / javac / d8 / zip / zipalign / apksigner`;
  **原生壳一行未改**。`versionName=1.0.44`、`versionCode=45`(上一版 44 ⇒ 可覆盖升级)。
  `frontend/dist` 与仓库 `backend/src/main/resources/static` **逐文件 SHA-256 全等**(`1f7481326`),
  即本包前端 = HEAD `bc0cbb742` 的构建产物。
- **本版带上的前端改动**(`8456b0f89` → HEAD `bc0cbb742`,23 个提交):
  1. **扫码领料「用料表」可编辑 + 分批生单**(`4f2452eff`):用料表行内可改、按批「提交本批」/「结单」,
     一工单多轮领料;混料多轮领料同口径;
  2. **送货单打印**(`b56bb2676` / `9e1b510e5`):窄纸(≤700px)右边不再整块裁掉;新增 241×140 联单版式;
     联单行表按内容列宽;
  3. **扫码混料物料水分**(`323fe2070`):从「提交本锅」挪到**半成品称重提交**,且必填(空 / >30 点不亮「称重提交」),
     单据上已有值则沿用(兼容 1.0.42 老 App);「已投 / 剩余应投」按前面各锅实投计算(`3790adf40`);
  4. **合单生单加「选择送货单」**(`e7d45fc42`):按送货单带入批次号 / 本次送货 / 赠品数量;
     送货单(无金额)去交期列(`01ae2177a`);打材料码弹窗批次号 / 生产日期改整单统一填(`78cb50599`);
  5. **生单页「领料单」打印默认不勾选 + 文案**(`37c481ee6`,打的是整张领料单,不是工单二维码);
  6. **标识卡版式**:商品标识卡改竖排、二维码内缩 6→12mm、内容整体下移 27mm
     (`8b073c852` / `d92c10689` / `32d03569b`);新增**自制料标识卡**(75×100,`ac8b907b8`);
  7. **菜单**:「试验记录汇总表」改名「使用记录汇总表」(`a59f0b5d1`)、新增分组(`6c21fe4bb`)、
     新增「设备使用汇总表」独立页(导出 + 权限,`0653ef70e`);
  8. **产品信息表**:基本信息区双列版式、产品名称输入并带入规格书(`97d8a4899` / `a0263ebef`);
     标准库维护改完只刷配置、不再重载列表冲掉填写(`1dbf805f3`);
  9. **其它**:待检验目录「挂靠单据已作废」给原因并可关掉死行(`935d58653`);规格书标准库勾选落点修复
     (`c157f92fb`)、修订记录只读补到 18 行(`5f93b279e`);合并 origin/main(合单生单选送货单 + 送货单去交期)
     `47076e5b8`。
- **依赖已就绪**:部署台账 #145 已把服务器换到 `bc0cbb742`(built 2026-12-11 14:48:18)+ 两账套跑
  `migrate-pick-batch-rounds-20261211.sql` ⇒ 本包调用的接口/列全在,**只装 APK 即可**,不需要再换 jar / 跑迁移。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=45`、`versionName=1.0.44`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,`b455080b…9cbc` = 与 1.0.43 **同一把钥匙**);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.44.apk` **3,507,165 字节**(3.35 MB),SHA-256 `B5DB2FF2131A388CFF580049AB0344D40DA20D0589AF4FE369BD18BE7F974A7E` |
| 前端资源 | APK 内 `assets/www` **235 个文件** = `frontend/dist`(235 文件 / 0 失配 / 0 缺失 / 0 多余)、逐文件 SHA-256 全等、0 反斜杠;入口 `assets/index-DOOBthah.js` |
| dex | 494,612 字节、`class_defs_size=332`(与 1.0.43 一致 ⇒ 原生壳未改);`scanMulti / takePhoto / hasCamera / __yjScanResultMulti / http://36.140.66.163:8090` 全在 |
| 改动在包内 | `MobilePickDoc` 含「提交本批 / 结单」;`PanelxList` 含「联单 / 选择送货单」;`MobileSemiPrintDoc` 含「物料水分」;`index` 含「使用记录汇总表 / 设备使用汇总表 / 241×140」;`selfmadeLabelPrint` 含「自制料标识卡」 |
| 自证脚本 | `node tools/archive/_apk-1044-20261211/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **`android/dist/` 只留最新**:删掉 1.0.43 一对,现在只有 1.0.44;`android/build/` 中间产物也清掉。

---

## 28. 2026-12-11 第二次出包:**1.0.45**(修手机端「生产领料」混料卡片白屏 —— fmtQty 未导入)

> 用户口径:「顺便帮我打包」—— 把 15:09 的 `847928707` 补进安装包(上一版 1.0.44 是 14:51 用 14:23 的
> `frontend/dist` 打的,不含这条修复)。

- **做法**:`frontend/dist` 整份收进 `assets/www` → `aapt2 / javac / d8 / zip / zipalign / apksigner`;
  **原生壳一行未改**。`versionName=1.0.45`、`versionCode=46`(上一版 44/45 ⇒ 可覆盖升级)。
  本包前端对应 2026-12-11 的提交 `847928707`,入口 `assets/index-Bi6hUtdc.js`。
- **本版相对 1.0.44 的业务修复**(`847928707`):手机端「生产领料」列表 `MobilePickList.vue` 的 `progText()`
  调 `fmtQty()` 却没 import ⇒ 渲染到**混料卡片**就 `ReferenceError: fmtQty is not defined`、Vue 中断整片白
  (组装卡片走提前 return,初看不触发)。修法 = 补 `import { fmtQty, locateQueryOf }` + 新增护栏
  `business/mobileViewImports.test.js`(手机扫码 5 页静态扫描:模板/脚本里调用的纯函数必须有 import 或本地定义;
  另锁一条「混料进度必须 import fmtQty」)。
- **实证差异**:1.0.44 包里 `MobilePickList-BJQqUOsz.js` 有 **2 处裸 `fmtQty(` 调用**;
  本包 `MobilePickList-Bdy2_ZpA.js` 为 **0 处**(见 `verify-apk.mjs` 的 `bareFmtQtyCalls` 断言)。
- **网页端已修复**。部署台账 #146 记录了 2026-12-11 的 `847928707` 部署，生产领料混料卡片已在网页端验收。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=46`、`versionName=1.0.45`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,`b455080b…9cbc` = 与 1.0.44 同一把钥匙);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.45.apk` **3,507,165 字节**,SHA-256 `7700493C603A90AF24AFBF914934B0B241FD304C92D03FF7EDA01DAC3F21976F` |
| 前端资源 | APK 内 `assets/www` **235 个文件** = `frontend/dist`(0 失配 / 0 缺失 / 0 多余)、逐文件 SHA-256 全等、0 反斜杠;入口 `assets/index-Bi6hUtdc.js` |
| 修复在包内 | `MobilePickList-Bdy2_ZpA.js`:裸 `fmtQty(` = **0 处**(1.0.44 是 2 处),「已领」进度文案仍在 |
| 旧功能仍在包内 | `MobilePickDoc`「提交本批/结单」、`PanelxList`「联单/选择送货单」、`MobileSemiPrintDoc`「物料水分」、`index`「使用记录汇总表/设备使用汇总表/241×140」、`selfmadeLabelPrint`「自制料标识卡」 |
| dex | 494,612 字节、`class_defs_size=332`(与 1.0.44 一致 ⇒ 原生壳未改);`scanMulti / takePhoto / hasCamera / http://36.140.66.163:8090` 全在 |
| 自证脚本 | `node tools/archive/_apk-1045-20261211/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **`android/dist/` 只留最新**:删掉 1.0.44 一对,现在只有 1.0.45;`android/build/` 中间产物也清掉。

---

## 29. 2026-12-14 · 1.0.46（versionCode 47）

从本地提交 `1a96dbb98` 的前端源码重新构建。包括领料申请和发料分岗、工单物料表、分锅称量、灌料框标、75 × 100 mm 标签、成品装箱打码和补打。原生 Activity 与 Manifest 未改。

| 检查项 | 实测结果 |
|---|---|
| 安装包 | `android/dist/yinjia-mes-1.0.46.apk`，3,536,559 字节 |
| SHA-256 | `4877CBE4B8FA840CD9E1A80C6758D54E8163EAC7209773EC7D4E5B9A12159220` |
| 签名和版本 | `com.yinjia.mes.app`，1.0.46 / 47，minSdk 24，targetSdk 34。v2、v3 和 4 字节对齐通过，证书与 1.0.45 一致 |
| 前端 | 入口 `assets/index-CeVRxELk.js`，[243 份资源](releases/1.0.46.json) 与本次构建逐个一致 |
| 复验命令 | `node tools/archive/_apk-1046-20261214/verify-apk.mjs` |
| 历史制品 | 1.0.45 的 APK 和 .idsig 已留存于本机 `android/releases/`。1.0.44 缺原包，只复核了历史静态资源 |
| 现场状态 | 未安装到真机，未分发。远端台账 #149 的 jar、#150 的数据库状态与现场吻合，仍缺本版所需接口和 5 条迁移 |

详见 [现场检查与复验方法](../tools/archive/_apk-1046-20261214/README.md)。本次没有合并远端独立开发的 25 个提交，没有部署、运行迁移或更改服务器配置。
