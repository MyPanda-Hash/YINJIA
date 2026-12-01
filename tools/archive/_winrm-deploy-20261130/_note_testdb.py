import sys
sys.stdout.reconfigure(encoding="utf-8")
p = r"D:\YINJIA-main\deploy\部署台账.md"
t = open(p, encoding="utf-8").read()
marker = "## 部署 #78"
i = t.find(marker)
assert i > 0, "找不到 #78 小节"
note = """
### 附:服务器测试库同步(2026-11-30 14:52,用户在 #78 之后追加要求)

要求:「服务器上的测试库也要和正式库同步更新,数据也同步,方便我测试使用」。

做法:把 `tools/scripts/make-test-db.ps1` 上传到服务器 `C:\\yj-deploy\\make-test-db.ps1`,
**在服务器本机**用 Windows 集成认证执行(备份 HSDZ_MES → FILELISTONLY 取逻辑名 → MOVE + REPLACE
还原成 HSDZ_MES_TEST → 授权 `yinjia` db_owner)。脚本本体与仓库里那份完全一致(逐字节校验 3702 B)。
执行器:`tools/archive/_winrm-deploy-20261130/_sync_test_db.py`(可重跑,幂等)。

核对(两库逐一对比,**完全一致**):

| 项 | HSDZ_MES | HSDZ_MES_TEST |
|---|---|---|
| 表数量 | 287 | **287** |
| `yj_schema_log` | 910 | **910** |
| `sl_recv`(送料暂收) | 507 | **507** |
| `qc_insp`(来料检验) | 41 | **41** |
| `bd_sale_out`(销售出库) | 5670 | **5670** |
| `yj_field`(字段元数据) | 5614 | **5614** |

界面验收(ego,`http://36.140.66.163:8090`,登录工厂 = **YINJIA-MES·测试库**):
顶栏显示「YINJIA-MES·测试库」;送料暂收单 **191 条**(与正式库一致),首行 `SL-2026-11-0193 /
杭州澳科过滤技术有限公司 / YJ-20261120-04`,明细表单号单行完整(本轮 #78 的反省略也生效)。
截图:`tools/archive/_rail-expand-po-20261202/round-35-testdb-recv.png`。

注意:
- 测试库是**快照**(正式库的某一时刻)。之后正式库的新数据不会自动流过去,要再同步就重跑上面那支脚本。
- 还原时对 HSDZ_MES_TEST 做了 `SINGLE_USER WITH ROLLBACK IMMEDIATE`,8090 里连测试库的连接被踢掉;
  正式库连接不受影响,Hikari 已自愈(登录测试库工厂实测正常)。
- 正式库未做任何写操作(只被 BACKUP 了一次,备份文件 `C:\\yinjia\\backup\\HSDZ_MES-for-test.bak`)。
"""
t = t[:i] + note.lstrip("\n") + "\n" + t[i:]
open(p, "w", encoding="utf-8", newline="\n").write(t)
print("[ok] 已把「测试库同步」附注插到 #78 小节之前")
