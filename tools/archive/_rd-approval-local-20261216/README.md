# 本机立项申请保存回归 · 2026-12-16

## 实测结果

本机测试账套 `YJ_TEST`，SQL Server 2019 兼容级别 100。系统单号是 `LXA-2026-12-0001`，立项编号是 `KH000192026121601`。纸面上显示后者。

| 步骤 | 本轮证据 |
| --- | --- |
| 新增 | 5173 上先筛出已有编号的单据，避开会自动复用的旧空草稿，再点新增。仅多 1 条主表、1 条状态。 |
| 未选客户点保存 | 8090 打开同一单，提示「请先选择有客户编码的客户」。编号为空，saved=N、pending=N，无提交留痕。 |
| 选择客户 | [草稿](ego/draft.png) 从参照选择 KH00019，填入项目名称、背景、机型、规格、目标、输出、周期及其它要求。逐项读取 input 或 textarea 的 value。 |
| 点击保存 | [保存结果](ego/saved.png) 单据变为审批中。独立连接查到唯一编号，saved=Y、pending=Y，只有一条 SUBMIT/PENDING。未批准该测试单。 |
| 重新打开 | [重查结果](ego/reopened.png) 切回桌面并整页重载，确认原表单已卸载。进入立项申请，按立项编号查询命中 1 张，返回原系统单号。核对客户、编号、8 个字段和状态全部通过。 |
| 清理 | 确认无附件、标注、修改记录、消息、实施计划及上下游关联。只清理本张单的业务行。保留系统号池及操作审计。 |

| 测试库 RD_APPROVAL | 新增前 | 保存后 | 本次删除 | 新连接复查 |
| --- | ---: | ---: | ---: | ---: |
| rd_approval | 62 | 63 | 1 | 62 |
| rd_approval_detail | 0 | 0 | 0 | 0 |
| yj_doc_status | 62 | 63 | 1 | 62 |
| yj_form_approval | 0 | 1 | 1 | 0 |

四表所有原始行的 SHA256 摘要与新增前相同。基线文件只保存在本机临时目录。正式账套没有建单。

## 回归检查

- `ApprovalActionCheck.java` 直接运行包内 `callButton`，用内存面板定义和拦截的 save 检查提交标志，无数据库连接。旧包在第一项把「提交」加空对象误判成正式保存。新包 9/9 通过，包括有单号、有项目名、有客户、其它按钮和其它面板。
- `_isolate.py` 调用仓库已有的两份 SQL 回归，每次创建独立容器并在退出时删除。首次 SQL 取锁、阻塞后回滚释放、已有事务无嵌套、无事务拒绝、客户 KH00019 的 10 和 11、KH00020 的 01 跨连接读回均通过。并发请求 01 至 12、四张已有草稿并发首次保存、按客户与日期隔离、99 上限和历史编号保留均通过。
- JDK 25 离线 Maven package、前端独立目录构建通过。立项、自动草稿、复制单据和预览共 88 项 Node 测试全部通过。四单及架构审计的历史差异见部署台账。

在仓库根目录运行。使用 JDK 25，Docker 需有本机 SQL Server 2019 镜像。下面的测试不连接业务账套。

```powershell
$a = (Resolve-Path 'tools/archive/_rd-approval-local-20261216').Path
$jar = (Resolve-Path 'backend/target/yinjia-mes-backend-0.1.0.jar').Path
$tmp = New-Item -ItemType Directory -Path "_scratch/rd-action-$([guid]::NewGuid())"
Push-Location $tmp
try {
    & "$env:JAVA_HOME/bin/jar" xf $jar BOOT-INF/classes/com BOOT-INF/lib
    & "$env:JAVA_HOME/bin/java" -cp "BOOT-INF/classes;BOOT-INF/lib/*" "$a/ApprovalActionCheck.java"
} finally { Pop-Location }
python "$a/_isolate.py" allocation
python "$a/_isolate.py" jdbc --jar $jar
$tests = (Get-ChildItem frontend/src/core/views -Filter 'approval*.test.js').FullName
node --test $tests frontend/src/core/views/autoDraftOnEnter.test.js frontend/src/core/views/copyDocToDraft.test.js frontend/src/core/panel/docPreview.test.js
```

## 重跑本机界面验证

`ego/` 保留现场各轮，含只读探查和被保护条件中止的轮次。实际路径为 01–04 进入、05–08 查询、11 新增、14–16 在打包版定位并尝试无客户保存、17–18 和 21 选客户、24–27 填写、保存和重新打开、28 关闭任务空间。不要批量执行这些现场脚本。重跑时复制到新的临时目录，用本轮实际新单号、客户、唯一标记、立项编号和当前页面快照更新断言。先确认测试工厂、基线及唯一的新单号，再填单。出现旧草稿时不得直接填写。

`ApprovalBaseline.java` 和 `ApprovalCheck.java` 复用 FourDocAudit 的本机连接。后者的写入模式限 HSDZ_MES_TEST 并校验本轮标记、账号、审批状态和四表差异。新一轮必须同步更新标记。使用独立新目录保存基线，在每个对应步骤单独调用。

```powershell
& "$env:JAVA_HOME/bin/javac" -encoding UTF-8 -d $tmp tools/verify/FourDocAudit.java "$a/ApprovalBaseline.java" "$a/ApprovalCheck.java"
$cp = "$tmp;tools/lib/mssql-jdbc.jar"
$base = "$tmp/before.tsv"
# 进入立项申请前
& "$env:JAVA_HOME/bin/java" -cp $cp ApprovalBaseline before $base
# 新增后先核对新增单号 $no，未选客户点保存后核对草稿
& "$env:JAVA_HOME/bin/java" -cp $cp ApprovalBaseline during $base
& "$env:JAVA_HOME/bin/java" -cp $cp ApprovalCheck draft $no $base
# 选择客户并保存，记录纸面立项编号 $number
& "$env:JAVA_HOME/bin/java" -cp $cp ApprovalCheck verify $no $base $number
# 重新打开、确认数据、退出页面后，只清理本张测试单
& "$env:JAVA_HOME/bin/java" -cp $cp ApprovalCheck clean $no $base $number
& "$env:JAVA_HOME/bin/java" -cp $cp ApprovalBaseline after $base
```
