# 采购订单打印分单后可送上限

仅使用内存样例，不需要登录或连接业务库。DEMO-A 的原始数量为 1,000 件，两张有效标签分别为 650 件和 300 件。未打印行的数量为 50 件。比例为 20% 时可送 250 件，调至 50% 后可送 550 件，两张标签各自的上限保持不变。

## 浏览器复核

在本机启动 5173 的 Vite 后，用 ego-browser 依次执行本目录的 `round-09.mjs` 至 `round-12.mjs`。脚本拦截业务 API，在独立页面加载两个实际组件，并注入内存数据。截图保存到脚本所在目录。

- 09 加载虚构采购订单及两张标签。
- 10 在分批送料中输入 551 件，失焦后取控件值 550，见 [分批截图](batch.png)。检查中、英、日提示，切换到合单。
- 11 将合单的本次比例从 20% 调为 50%，核对各行上限和模拟提交参数，见 [合单截图](merge.png)。实际业务 API 请求数为 0。
- 12 关闭本次验证页。

## 后端复核

使用 JDK 25 离线执行 [PrintedDeliveryAllowanceTest.java](../../verify/PrintedDeliveryAllowanceTest.java)。以下 PowerShell 命令从仓库根目录运行，假设 Maven 已打包，且已将本次 jar 的 `BOOT-INF/lib` 解到临时目录。

```powershell
java -cp "backend/target/classes;临时目录/BOOT-INF/lib/*" tools/verify/PrintedDeliveryAllowanceTest.java
```

测试直接调用分批预览、逐单和合单校验。提交用例故意让第二行超过标签上限，确认首行放行或拒绝的位置，全程不保存单据。
