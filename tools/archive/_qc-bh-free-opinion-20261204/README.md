# 不合格品处理单(制程/成品)「四．处理意见」加自由意见格 —— 取证(2026-12-04)

## 用户口径

截图红框指「四．不合格品处理意见」的补充说明那一格:

> 「这里是需要能增加一个可任意填写的意见的项。」

确认后的口径(问过一次):**再加一格独立的「其他意见」** —— 与四个勾选项无关,任何时候都能填,
审批后/打印都要印出来。原有那格「补充说明(处理意见说明)」保持原义(跟着勾选项走的补充)。

## 落地

| 层 | 文件 |
|---|---|
| 库 | `tools/migrate-qc-bh-free-opinion-20261204.sql`(qc_bhc / qc_bhc_cp 各补 `其他意见` nvarchar(1000) + yj_field + 译名 + 中文注明 + 自检),已进 `tools/db-migrations.txt` |
| 纸面配置 | `frontend/src/core/views/docSheetConfigs.js` QC_BHC 四．处理意见节 `freeNote / freeNoteLabel / freeNoteMax / freeNoteRows`(QC_BHCP 展开继承) |
| 渲染 | `frontend/src/core/views/DocSheet.vue` `.q-free-note`(编辑态「其他意见：」+ 文本域,只读态标题 + AnnotatedText) |
| 多语言 | `frontend/src/i18n/locales/en.js`、`zh-TW.js`;`yj_translation`(field, en/zh-TW) |
| 钉子 | `frontend/src/core/views/qcBhFreeOpinion20261204.test.js` |

## 实测(ego-browser,5173 源码版,登录工厂 YJ_TEST = 测试库)

| 轮次 | 截图 | 结论 |
|---|---|---|
| 05 | `round-05-typed.png` | 编辑态出现「其他意见：」+ 文本域(rows=2、maxlength=1000),顺序 = 勾选行 → 补充说明 → 其他意见 → 品质部落款 |
| 06/09 | `round-09-saved.png` | 点右侧「保存」后值仍在(`.q-free-note textarea` 的 value) |
| — | 查库 | `HSDZ_MES_TEST.dbo.qc_bhc` 的 `BHC-2026-09-0001.[其他意见]` = 输入的那段文字(验证后已清回 NULL) |
| 14 | `round-14-readonly-reload.png` | 已审核单(`BHC-2026-11-0001`,临时灌值验证后清回 NULL)只读态印「其他意见：<文字>」,无输入框 |
| 15/16 | `round-16-print-media.png` | `Emulation.setEmulatedMedia media=print`:216 字长文本 `field-sizing: content` 生效(height 48 → 167,`scrollHeight` 无溢出),纸面按内容撑高、完整打印 |

注:轮 11 曾误判"只读态不显示" —— 实为 SPA 未重载、列表行数据是**加字段之前**取的缓存;
`page.reload()` 后即正常(与 `tools/archive/_qc-paper-audit-20261204/` 那类"改完先刷新"同因)。

## 复跑

```powershell
$j = "C:\Users\vigna\.jdks\ms-25.0.4\bin\java.exe"   # JDK 25
Start-Process "npm" -ArgumentList "run","dev" -WorkingDirectory "D:\workspace\yinjia\frontend"
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_qc-bh-free-opinion-20261204/round-05.mjs')"
```

脚本里的截图输出目录是 `C:/Users/vigna/ego/qc-bh-note-20261204/`,复跑前先建目录。
