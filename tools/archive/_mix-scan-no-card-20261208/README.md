# 取证:删掉「扫码混料」页顶部的「半成品称重 · 打标」独立入口卡(2026-12-08)

用户口径:「这个要包在整个流程里,不要再出现了」(截图红框 = 那张卡片)。

## 跑法(ego-browser,测试库,390×844 手机竖屏)

```bash
cd C:\Users\Lenovo\ego\mix-scan-card-removal-20261208   # 或把本目录的 round-0N.mjs 拷回去
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-04.mjs')"
```

- `round-01/02`:桌面宽度下确认卡片消失、已完成行内两颗按钮(round-02.png)。
- `round-03`:切手机竖屏(截图) —— 注意本轮的 DOM 点击没生效,以 round-04 为准。
- `round-04`:手机竖屏 + 展开已完成后截图(`round-04-mobile-done.png`)。
- `round-05`:尝试点「去称重」失败(展开时机问题),保留作踩坑记录。
- `round-06`:点「去称重 / 打半成品标」→ 进这一单称重页(`round-06-weigh-page.png`),再点返回 → 回扫码混料列表。

## 结论(实测)

- 列表页卡片只剩「查询单据」;
- 「已完成」每张单:`去称重 / 打半成品标` + `补打标识卡`;
- `PL2611180001` 点「去称重」→ `#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=PL2611180001&from=mix`,标题「半成品称重 · 打标」;
- 返回 → `#/panelx/list/MOBILE_MIX_SCAN?mobile=1`。
