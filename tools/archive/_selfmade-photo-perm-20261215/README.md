# 手机扫码「自制料制程拍照」独立权限 — 生产界面取证(2026-12-15)

## 报障

用户原话:「服务器上组织权限的手机扫码的面版和我们的功能对不上,没有自制料程拍照这一个」。

## 根因

「自制料制程拍照」原来复用电脑端 `RD_SELFMADE`(研发管理组)权限授权,权限矩阵「手机扫码」组没有这一行。

## 改法与发布

- 代码新增页面级虚拟面板码 `MOBILE_SELFMADE_PHOTO`(名「自制料制程拍照」,组「手机扫码」,动作 `view`/`query`),见 `backend/.../PagePanelRegistry.java`。
- 手机菜单/路由挂新码;取数接口与自制料附件查看认「新码 ∪ 原 `RD_SELFMADE`」(向下兼容)。数据与照片归属不变。
- 迁移 `tools/migrate-mobile-selfmade-photo-perm-20261217.sql`:给有 `RD_SELFMADE` 查看权的角色补授 `view,query` + en 译名;两账套已执行并补登 `yj_schema_log`(各 21 行,`yj_schema_log` 979→980)。
- 已部署 `main=a2b645b57a`(jar `CB749DC8…`,chunk `assets/index-B5JgC-Ce.js`,built `2026-12-15 16:07:20`),部署台账见 `deploy/部署台账.md` #157。

## 生产界面取证(ego,正式库 YJ)

执行 `round-05.mjs`(可复跑):
1. 登录正式库 `YINJIA-MES`(工厂 `YJ`),进入 `#/sys/org`;
2. 选角色「普通用户」;
3. 只展开「手机扫码」组。

实测结果(2026-12-15 16:1x,生产服务器):

- 「手机扫码」组共 **12 个面板**(原 11 + 自制料制程拍照);
- 表头:可见 / 查询 / 提交请领 / 打印工单二维码 / 扫码核销 / 提交本轮发料 / 扫码保存 / 称重 / 提交 / 撤销作业 / 报工 / 配置打印机;
- 目标行 **自制料制程拍照**:`可见=true`、`查询=true`,其余动作列为空(未配);
- 同一角色原 `RD_SELFMADE` 可见权保留(迁移按原查看权补授)。

截图:`round-05.png`。API 复核:角色 2(user)矩阵 `手机扫码` 组含
`{"panelCode":"MOBILE_SELFMADE_PHOTO","panelName":"自制料制程拍照","module":"手机扫码","actions":[["view","可见"],["query","查询"]]}`,
授权行 `view,query`;两库 `yj_role_panel` 各 21 行。
