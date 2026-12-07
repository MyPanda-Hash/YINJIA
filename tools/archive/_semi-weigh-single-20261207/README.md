# 取证:半成品称重 = 一件成品、只认电子秤、点一下就提交(2026-12-07)

用户口径(原话):

> 「混料完成后,需要重新过秤的,不能手动填数。不是重新加一件,而是得到混料后的成品,
>  称重提交就可以了。直接确认就提交了。只有一件就是混料bom表头的成品」

口径与改动说明见 `docs/development/半成品称重-单件成品-20261207.md`。

## 目录

| 文件 | 作用 |
|---|---|
| `_probe-weigh-guard.mjs` | 接口探针:打**本地 8091**(从 `target/classes` 起的临时实例,跑改过的代码),账套 YJ_TEST;验证 ① 重量 0 拒绝 ② 第一次称重 200/序号1 ③ 第二次称重 400(单件闸门) ④ 重新过秤后件数回 0 |
| `ego/round-01.mjs` / `r01-weigh-page.png` | 5173 源码版:未称重状态(「成品称重 0/1」+「称重提交」disabled + 零个输入框) |
| `ego/round-02.mjs` / `r02-weighed.png` | 5173 源码版:已称重状态(「本单成品 1」+ 补打 + 重新过秤,称重按钮消失) |

> ⚠ 两张截图按 **2026-10-15 口径「截图不入库」** 只留在本机
> (`C:/Users/Lenovo/ego/semi-weigh-single-20261207/`),**不在 git 里**;要复现照下面的命令重跑即可。

## 怎么复跑

```powershell
# ① 接口探针(需先起一个 8091 实例)
cd D:\YINJIA-main\backend
$env:JAVA_HOME='C:\Users\Lenovo\.jdks\temurin-25.0.4.1'
$env:YINJIA_M2_REPO='D:\YINJIA-main\.m2-repo'
& 'D:\YINJIA-main\tools\apache-maven-3.9.9\bin\mvn.cmd' -s 'D:\YINJIA-main\tools\settings.xml' `
  -DskipTests spring-boot:run "-Dspring-boot.run.arguments=--server.port=8091"
# 另开一个窗口:
node tools/archive/_semi-weigh-single-20261207/_probe-weigh-guard.mjs

# ② 界面(5173 在跑 + 测试库有已保存混料单)
ego-browser nodejs -e "await import('file:///<本目录>/ego/round-01.mjs')"
```

`round-02.mjs` 需要先在**测试库**临时插一行件(见 `docs/development/半成品称重-单件成品-20261207.md` §四.1),
截图后立即删除。

## 本轮实测结果

```
[登录] 200 工厂=YJ_TEST
[初始] PL2611170001 件数=0 产品=A-45-01
[①] 重量 0:      status=400 message=重量要大于 0:请确认电子秤有稳定读数(本页不接受手工填写重量)
[②] 第一次称重 107.2: status=200 行id=8 序号=1 重量=107.2 码=A-45-01|20261207|107.2
[③] 第二次称重(应被拒): status=400
     message=这一单只有一件成品(混料物料清单表头的成品),已经称过了:要重新过秤请先点「重新过秤」撤回那一件
[③后] 件数=1(必须 = 1)
[④] 重新过秤(撤回那一件): status=200 删除行数=1
[收尾] 件数=0(必须 = 0)
```

界面两轮:

- 未称重:`.sd` 里 `input` 数量 = **0**、`.el-input-number` 数量 = **0**;`称重提交` 按钮 `disabled`;
  黄字提示「电子秤没有稳定读数:请确认秤已接通;本页不接受手工填写重量。」
- 已称重:`.sd-submit` **不存在**;成品行 = `成品 已打印 ×1 C-89-04|20261118|158.35 158.35 支 补打 重新过秤`。

## 清理

- 临时件 `wo_semi_print.id=7` 截图后 `DELETE`,事后 `SELECT COUNT(*) FROM dbo.wo_semi_print` = **0**;
- 8091 临时实例用完即停(端口已确认关闭);
- 两账套均无新增业务数据。
