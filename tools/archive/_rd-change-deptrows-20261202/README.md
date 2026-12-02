# _rd-change-deptrows-20261202 —— task-4 取证(直接调真实 ButtonService 代码)

验证「按会签人铺部门评审行」(`ButtonService.ensureChangeDeptRows`,2026-12-02)的**判定逻辑 + 落库效果**。
**不启服务、不动 8090、只打测试账套(HSDZ_MES_TEST)**;假造的单据跑完立即删除(probe 自己打清理结果)。

## 跑法(在 `backend/` 目录)

```powershell
# 1) 刷新 classpath 清单(改过依赖时才需要)
mvn -o -q dependency:build-classpath "-Dmdep.outputFile=../tools/archive/_rd-change-deptrows-20261202/cp.txt"

# 2) 跑探针(-cp 用 `;` 分隔,target/classes 是刚编译的代码)
$cp = "target/classes;" + (Get-Content ..\tools\archive\_rd-change-deptrows-20261202\cp.txt -Raw).Trim()
& 'C:\Users\vigna\.jdks\ms-25.0.4\bin\java.exe' -Dstdout.encoding=UTF-8 -cp $cp `
  ..\tools\archive\_rd-change-deptrows-20261202\ProbeChangeDeptRows.java `
  "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia <pass>
```

## 结果(2026-12-02 实测)

```
A. 判定逻辑
1) 纸面部门全量(按 yj_change_dept.sort) = [开发部, 成型工艺科, 组装车间, 销售部, 品质部, 计划组, 仓管部]
   「cmj、fengmin」→ [开发部, 品质部]      ← 任务书用例:车美晶=品质部、冯敏(fengmin)=开发部
   「fengmin，cmj」→ [开发部, 品质部]      ← 全角逗号 + 顺序颠倒,仍按纸面顺序
   「cmj」        → [品质部]
   「admin」      → []                     ← 无 dept_id:回退"不动行集" + log 留痕
   「(空)」        → 回退全部 7 个部门
B. 落库效果(真实调用 ensureChangeDeptRows,一张 7 行老草稿)
   改前   存活 7 行
   ① 会签人=cmj、fengmin  存活=[开发部(id=8), 品质部(id=12)]  软删 5 个**空行**(id 保住)
   ② 会签人=fengmin       存活=[开发部]                        品质部空行软删
   ③ 品质部已有内容+只留 fengmin  存活=[开发部, 品质部]          → 有内容的行**不删**(log: 有内容未删部门=品质部)
   ④ 回到 cmj、fengmin    存活=[开发部, 品质部],重复部门行=0
C. 清理  删除 detail=7 head=1;残留 detail=0 head=0
```

## 文件
| 文件 | 用途 |
|---|---|
| `ProbeChangeDeptRows.java` | 探针本体(反射调 4 个私有方法:`changeDeptRows` / `changeSignersFor` / `changeDeptRowsOfSigners` / `ensureChangeDeptRows`) |
| `probe-schema.sql` | 事先确认 rd_change_head / rd_change_detail 没有"NOT NULL 且无默认"的列(造单数据才写得进去) |
| `cp.txt` | 后端依赖 classpath 清单(`mvn dependency:build-classpath` 产物,按需重生成) |

## 口径备忘
- 会签人为空 ⇒ 回退**全部部门**(老单/没选人时纸面不能空一片,这是这张单的主要填写区)。
- 只软删**空行**;已填内容的行一律保留(删行不得抹掉别人写的评审意见),日志留痕见 `[变更单] 按会签人收窄部门评审行`。
- 前端(RecordSheetPanels + changeDeptRows.js)在选人变化时重建同一份行集,服务端是保存侧真源。
