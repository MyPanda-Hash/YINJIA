# 产品规格书整体尺寸验证

自动建草稿与封面手动引用优先取产品信息表的整体外径、整体内径、整体长度，保留原始公差和单位。只拼有值的项，三格全空时兼容旧版「产品整体尺寸」。来源为空时跳过该格，保留已录内容。

## 回归测试

前端在 `frontend` 下运行 `node --test src/core/views/specCarryMap.test.js src/core/views/specDraftOnDispatch.test.js src/core/views/prodPickCarry.test.js`。

后端用 JDK 25 将打包的 Spring Boot jar 解开，在仓库根目录执行以下命令，`$boot` 指向解包后的 BOOT-INF 目录。

```powershell
java -cp "$boot/classes;$boot/lib/*" tools/archive/_spec-overall-20261216/SpecSizeCheck.java
```

前后端均覆盖截图中的 A-55-02、部分尺寸为空、旧版整串、仅有炭棒尺寸。A-55-02 样例预期为「产品整体尺寸：外径 48.1±0.7 / 内径 21.3±0.5 / 长度 217±0.5」。

## 浏览器实测

本地测试账套 YJ_TEST 的 T258（PI-2026-11-0150）整体外径 23，炭棒外径 66。手动引用后读取封面唯一「整体规格参数」行的 textarea.value，结果为「产品整体尺寸：外径 23 / 内径 2 / 长度 52」，见 [截图](T258.png)。未保存或分发单据。

复跑时使用已登录测试库的 ego 浏览器，打开空白规格书，确保 T258 仍可引用。按 01、06、07、08 顺序执行本目录留存的操作脚本。每轮分别运行 `ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_spec-overall-20261216/round-01.mjs')"` 并替换轮次号。
