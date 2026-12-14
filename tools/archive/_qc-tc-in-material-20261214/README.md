# 来料不合格品处理单物料编码验证

2026-12-14 在本机两个账套分别执行 `DbSync.java run migrate-qc-tc-in-material-20261214.sql`，再各执行一次验证幂等。before.sql 和 after.sql 为只读核对。正式库 13 张未取消单据中 2 张有可确认的来源编码，测试库 17 张中 4 张可确认。两库与非空报告编码不一致的单据均为 0。未按品名或备注猜测其余单据的编码。

## 验证生单

用 JDK 25 在打包目录解出依赖，运行下列无数据库测试。它使用示例编码 YJ-SX-035，调用实际的生单逻辑，在保存前检查产品名称、规格、编码和来源记录号。

```powershell
Set-Location backend/target
jar xf yinjia-mes-backend-0.1.0.jar BOOT-INF/lib
java -cp "classes;BOOT-INF/lib/*" ../../tools/archive/_qc-tc-in-material-20261214/CheckMaterial.java
```

## 界面

使用本机 5173 和已登录的测试账套。仓库根目录下先建好 `_scratch/ego-tci-20261214` 供截图写入，再用 ego-browser nodejs 依次导入各轮脚本。第 2 轮 zh.png 记录窄屏调整前的情况，第 3 轮 narrow.png 为收起左栏的草稿。第 5、6 轮验证英、日译名，第 7 轮恢复中文并展开左栏，见 compact.png。第 11 轮 readonly.png 为已审核单，另在页面临时填充长规格检查换行，未保存单据。

## 回归

前端 69 项相关测试、前端构建、后端离线打包、模拟生单通过。本机 8090 既有服务的 176 个面板配置和列表查询均成功，面板清单取自本次 JDBC 导出。条件查询 7/8，旧用例 MANU_ORDER 面板不存在。全局架构检查报 23 处既有跨层引用。DbNormAudit 正式库失败项 02、09、12，测试库失败项 01、02、03、09、12，涉及其他表的命名和注明、既有缺译词条、未登记脚本。两库字段漂移、面板对象和重复字段检查通过。
