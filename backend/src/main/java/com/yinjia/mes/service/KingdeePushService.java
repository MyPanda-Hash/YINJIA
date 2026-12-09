package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * 金蝶云·星辰推送服务(转ERP按钮)——纯 Java 实现,无 Node 子进程,部署包自包含。
 *
 * 认证(与 deploy/kingdee-client.mjs 同算法,SigTest 已验证逐字节一致):
 *   app_signature = Base64( hex( HMAC-SHA256(key=appSecret, msg=appKey) ) )
 *   X-Api-Signature = Base64( hex( HMAC-SHA256(key=clientSecret, 签名原文) ) )
 *   签名原文 = METHOD\n enc(path)\n 排序参数(值双重URL编码)\n x-api-nonce:N\n x-api-timestamp:T\n
 *
 * 传输用 HttpURLConnection(按原始字符串发送 URL,不重编码——Java HttpClient 的
 * URI 规范化会被金蝶网关拒签,实测 HttpURLConnection 通过)。
 *
 * 凭证来源(优先级): ① Spring 配置 kingdee.push.*(服务器: jar旁 config/application-*.properties
 * 或环境变量) → ② 兜底 deploy/push/config.json(本地联调,gitignored;从工作目录逐级向上找,
 * start-project.bat 与 start-prod.ps1 两种工作目录都能命中)。
 *
 * 授权模式:配置了 outerInstanceId 时走动态授权(真实账套,appSecret 24h 官方轮换,
 * 每次取新 token 前自动刷新 appKey/appSecret/domain,与 deploy/kingdee-client.mjs 同算法);
 * 未配置时用静态 appKey/appSecret(仅沙箱等特殊联调场景)。
 */
@Service
public class KingdeePushService {
    private static final Logger log = LoggerFactory.getLogger(KingdeePushService.class);
    private static final String API_BASE = "https://api.kingdee.com";
    private static final String TOKEN_PATH = "/jdyconnector/app_management/kingdee_auth_token";
    private static final String AUTH_PATH = "/jdyconnector/app_management/push_app_authorize";
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final ObjectMapper json = new ObjectMapper();
    private final JdbcTemplate jdbc;

    @Value("${kingdee.push.clientId:}")
    private String clientId;
    @Value("${kingdee.push.clientSecret:}")
    private String clientSecret;
    @Value("${kingdee.push.outerInstanceId:}")
    private String outerInstanceId;
    /**
     * **沙箱(测试账套)** 的第三方实例id。金蝶的 appKey/appSecret **含沙箱在内都按 24h 轮换**,
     * 写死静态密钥必然隔天失效 —— 2026-09-24 写死的沙箱密钥到 2026-10-04 实测已失效
     * (errcode 1030002006「授权密钥校验失败」),转ERP 直接卡在取 token。
     * 故沙箱同样走动态授权:本项非空 ⇒ 用 它与 clientId/clientSecret 取最新 appKey/appSecret;
     * ⚠ 它**不代表真实账套**,不触发 allowProd 守卫(判定见 assertPushTargetAllowed)。
     */
    @Value("${kingdee.push.sandboxInstanceId:}")
    private String sandboxInstanceId;
    @Value("${kingdee.push.appKey:}")
    private String appKey;
    @Value("${kingdee.push.appSecret:}")
    private String appSecret;
    @Value("${kingdee.push.domain:https://tf.jdy.com}")
    private String domain;
    /**
     * 是否允许把单据推进**真实账套**。默认 false = 只允许推测试沙箱。
     * 判定依据沿用本项目凭证约定(见类注释):outerInstanceId 非空 ⇒ 动态授权 ⇒ **真实账套**;
     * 留空 ⇒ 静态 appKey/appSecret ⇒ 测试沙箱。真实账套需显式开启本开关才放行,
     * 防"配置误指向正式账套 + 随手点转ERP"把测试/演示单据写进正式账(2026-09-20 用户口径)。
     */
    @Value("${kingdee.push.allowProd:false}")
    private boolean allowProd;

    private String cachedToken;
    private long tokenExpiresAt;

    public KingdeePushService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 凭证兜底:Spring 未配置时读 deploy/push/config.json(本地联调用;服务器用外部配置不经过这里)。
     * 工作目录不固定:start-project.bat 从仓库根启动,start-prod.ps1 以 backend/ 为工作目录 ——
     * 故从 user.dir 逐级向上找(最多 5 级),两种启动方式都能命中仓库根的 deploy/push/config.json。
     */
    private synchronized void ensureCreds() {
        if (clientId != null && !clientId.isBlank()) return;
        try {
            File f = locatePushConfig();
            if (f == null) throw new IllegalStateException(
                    "金蝶凭证未配置:请设置 kingdee.push.*(Spring配置/环境变量)或提供 deploy/push/config.json");
            JsonNode k = json.readTree(Files.readString(f.toPath(), StandardCharsets.UTF_8)).path("kingdee");
            clientId = k.path("clientId").asText("");
            clientSecret = k.path("clientSecret").asText("");
            outerInstanceId = k.path("outerInstanceId").asText("");
            if (k.hasNonNull("sandboxInstanceId")) sandboxInstanceId = k.path("sandboxInstanceId").asText("");
            appKey = k.path("appKey").asText("");
            appSecret = k.path("appSecret").asText("");
            if (k.hasNonNull("domain") && !k.path("domain").asText("").isBlank()) domain = k.path("domain").asText();
        } catch (Exception e) {
            throw new IllegalStateException("读取金蝶凭证失败: " + e.getMessage(), e);
        }
    }

    /** 从工作目录逐级向上(最多 5 级)找 deploy/push/config.json,找不到返回 null */
    private static File locatePushConfig() {
        File dir = new File(System.getProperty("user.dir")).getAbsoluteFile();
        for (int i = 0; i < 5 && dir != null; i++) {
            File f = new File(dir, "deploy" + File.separator + "push" + File.separator + "config.json");
            if (f.isFile()) return f;
            dir = dir.getParentFile();
        }
        return null;
    }

    /**
     * 推送前**账套守卫**(在发任何 HTTP 之前执行,失败即拒,不会写任何单据):
     * 本项目凭证约定 outerInstanceId 非空 = 真实账套;默认只允许测试沙箱(静态 appKey/appSecret)。
     * 命中真实账套且未显式开启 {@code kingdee.push.allowProd=true} → 直接拒绝并给出可操作提示。
     */
    private void assertPushTargetAllowed() {
        ensureCreds(); // 只读本地配置,不联网
        boolean realAccount = outerInstanceId != null && !outerInstanceId.isBlank();
        // 每次转ERP 都留一条目标账套日志(可审计:哪次推送打到了哪个账套)
        log.info("转ERP 目标账套 = {}(clientId={}, domain={}, 实例id={})",
                realAccount ? "真实账套" : "测试沙箱", maskId(clientId), domain,
                realAccount ? maskId(outerInstanceId) : (dynamicInstanceId().isEmpty() ? "静态密钥" : maskId(dynamicInstanceId())));
        if (realAccount && !allowProd) {
            throw new IllegalStateException("已拒绝转ERP:当前金蝶凭证指向**真实账套**(outerInstanceId="
                    + maskId(outerInstanceId) + "),本功能默认只允许推测试沙箱,以免测试单据写进正式账。"
                    + "确认要推真实账套时,请显式配置 kingdee.push.allowProd=true 后重试");
        }
    }

    /** 只留前缀的脱敏(用于日志/报错文案,避免把账套标识打全) */
    private static String maskId(String s) {
        if (s == null || s.isBlank()) return "(空)";
        String t = s.trim();
        return t.length() <= 6 ? t.charAt(0) + "***" : t.substring(0, 6) + "…";
    }

    /**
     * 动态授权用的第三方实例id:真实账套优先(outerInstanceId),否则沙箱实例(sandboxInstanceId);
     * 两者都空 ⇒ 静态 appKey/appSecret 模式(会随 24h 轮换失效,仅特殊联调)。
     */
    private String dynamicInstanceId() {
        if (outerInstanceId != null && !outerInstanceId.isBlank()) return outerInstanceId.trim();
        return sandboxInstanceId == null ? "" : sandboxInstanceId.trim();
    }

    // ══════════ 业务入口 ══════════

    /**
     * 正在推送中的单据(键 = `面板|单号`,值 = 开始时刻毫秒)。
     *
     * <p><b>为什么必须有这道互斥(2026-11-12 客户报障)</b>:「转ERP 反应好慢,有时点了两下就生成两个入库单,
     * 有重复入库的风险」。根因是**唯一的防重守卫是事后判据** —— 原来只在方法开头读 `是否已转ERP`,
     * 而回写 `是` 发生在金蝶落单**之后**(慢的时候十几秒)。于是双击产生的两个请求**都**读到"未转",
     * 各自向金蝶 POST 一次 ⇒ 金蝶两张入库单(重复入库),MES 只记住后一张的 ERP单号。
     * 前端限流兜不住:两个标签页、两台电脑、或"第一次超时后再点一次"都绕过前端。
     *
     * <p>语义:**同一张单推送中再来一次 = 立即拒绝**(不发第二次 POST、不排队),并说清"正在推送中,
     * 完成后刷新即可看到 ERP单号"。不同单据之间互不影响(并行转两张不同单仍然可以)。
     */
    private final ErpPushGuard pushGuard = new ErpPushGuard();

    /**
     * 转ERP 入口(带**单号级互斥**)。真正的实现在 {@link #doPushDocument}。
     * @throws IllegalStateException 该单正在推送中(重复点击);或该单已转过(见 {@link #doPushDocument} ①)
     */
    public Map<String, Object> pushDocument(String panelCode, String docNo, String operator) throws Exception {
        String key = panelCode + "|" + docNo;
        Long runningMs = pushGuard.acquire(key);
        if (runningMs != null) {
            long sec = Math.max(1, runningMs / 1000);
            log.warn("转ERP[{}] 重复点击被拒:上一次推送仍在进行中(已 {}s),不会再发第二次请求", docNo, sec);
            throw new IllegalStateException("该单据正在转ERP推送中(已 " + sec + " 秒),请勿重复点击;"
                    + "推送完成后列表会自动显示 ERP单号,若无结果请刷新列表确认「是否已转ERP」后再操作");
        }
        try {
            return doPushDocument(panelCode, docNo, operator);
        } finally {
            // 无论成功/失败/超时都要放开 —— 否则一次异常会让这张单永久转不了
            pushGuard.release(key);
        }
    }

    /** 转ERP 支持的面板(与 ButtonService.ERP_HEAD_TABLE 同一套;下面用 isXxx 布尔推导表名/接口路径) */
    private static final Set<String> ERP_PANELS = Set.of("PURCHASE_IN", "SALE_OUT", "PU_ORDER", "MATERIAL_OUT",
            "FINISH_IN", "OTHER_IN", "OTHER_OUT", "QC_RETURN", "SALE_IN", "MATERIAL_RET");

    /** 转ERP 实现(只由 {@link #pushDocument} 调用,以保证单号级互斥) */
    private Map<String, Object> doPushDocument(String panelCode, String docNo, String operator) throws Exception {
        long tBegin = System.currentTimeMillis();
        // 面板白名单先行(2026-11-12):下面那串 isPur/isOrder/... 的**兜底分支是销售出库**
        // (`: "bd_sale_out"` / `: "/jdy/v2/scm/sal_out_bound"`)—— 将来若有调用方传来未知面板,
        // 它会被当成销售出库单推出去(最坏:单据类型推错、账对不上)。这里先拦住。
        if (!ERP_PANELS.contains(panelCode)) {
            throw new IllegalStateException("不支持的转ERP 面板:" + panelCode);
        }
        assertPushTargetAllowed(); // 守卫先行:真实账套未开启 allowProd 时,连 token 都不取
        boolean isPur = "PURCHASE_IN".equals(panelCode);
        // 采购订单直推(2026-09-23):作为**金蝶采购订单**落到目标账套(用户口径:测试沙箱的采购订单里);
        // 与入库单推送互不影响 —— 订单推 pur_order,入库单推 pur_inbound(后者带 src 挂回订单)。
        boolean isOrder = "PU_ORDER".equals(panelCode);
        // 生产领料单直推(2026-09-28):作为**金蝶生产领料单**(inv_pick)落到目标账套。
        // 为什么是它:真实账套只读实测(deploy/_probe-matout.mjs)inv_pick 有 4801 张,是料件出库的对口单据;
        // 同族对照 pur_inbound 3266 / sal_out_bound 5084 / inv_other_out 1130,其余候选路径一律 519 无此接口。
        boolean isMatOut = "MATERIAL_OUT".equals(panelCode);
        // 产品入库单直推(2026-10-14 用户口径「先把产品入库的转erp补齐」):作为**金蝶产品入库单**
        // (inv_product)落到目标账套。字段完全对照金蝶接口(沙箱实测,证据见
        // tools/archive/_dump-out/kingdee-save-inv-product-1014.md):
        //   · 保存接口是 protobuf 校验,**数值/布尔一律要传字符串**(否则 proto: invalid value for string type);
        //   · 落库字段(22):bill_date / dept_number / dept_id / emp_number / emp_id / remark /
        //     seq / material_id / material_number / material_name / qty / base_qty / inv_qty /
        //     unit_id / unit_number / base_unit_id / base_unit_number / stock_id / stock_number /
        //     coefficient / comment;
        //   · **静默忽略**:trans_type、material_model;条件性:batch_no(仅批次管理商品)、aux_*(仅多单位商品);
        //   · 检验类键(check_type / inspect_way / qc_type)**静默忽略且不报错** ⇒ 明细行的
        //     「检验方式」(全检/抽检,用户指定放明细行)只存 MES 本地,本方法**不推送**。
        boolean isFinIn = "FINISH_IN".equals(panelCode);
        // 其他入库单 / 其他出库单 直推(2026-10-14):作为金蝶「其他入库单/其他出库单」
        // (inv_other_in / inv_other_out)落到目标账套。沙箱实测(证据
        // tools/archive/_dump-out/kingdee-save-inv-other-1014.md · kingdee-transtype-1014.md):
        //   · ⚠ 这两个单据**必须传 trans_type_id**(业务类型):只发 trans_type/number/name 都会报
        //     「请填写"业务类型"」;而金蝶**没有业务类型档案接口**(9 条候选路径全 519)
        //     ⇒ 只能按账套配置 id(真实账套实测:其他入库=12 / 其他出库=13),MES 侧落在「业务类型id」字段上。
        //   · 其余字段落库口径与产品入库单同族(数值/布尔一律传字符串)。
        boolean isOtherIn = "OTHER_IN".equals(panelCode);
        boolean isOtherOut = "OTHER_OUT".equals(panelCode);
        // 暂收退料单直推(2026-10-19 用户口径《10.19 问题》第 8 条「暂收退料单需要转 ERP」):
        // 作为**金蝶「采购退货单」**(`POST /jdy/v2/scm/pur_ret`)落到目标账套。
        // 为什么是它(而不是 inv_other_out):退料是"来料不合格退回供应商",金蝶侧唯一能挂供应商、
        // 参与应付/往来结算的单据就是采购退货单;其他出库单**连 supplier 字段都没有**,会让"退给谁"
        // 在 ERP 里凭空消失,而且它还必须传 trans_type_id(金蝶无业务类型档案接口,只能写死账套常量)。
        // pur_ret 的头/行键名与 pur_inbound 同族 ⇒ materialMap()/storeIds/unitMap() 三套档案解析可原样复用。
        boolean isQcReturn = "QC_RETURN".equals(panelCode);
        // 销售退货单 / 生产退料单(2026-11-13 新增,用户口径「销售退货 sal_in_bound 和 生产退料 inv_pick_ret …
        // 补齐这两个单,并且测试转erp」):
        //   · 销售退货 → 金蝶「销售退货单」POST /jdy/v2/scm/sal_in_bound
        //     保存必填 bill_date / customer_id(可用 customer_number) + 分录 material_id·price·qty·stock_id·unit_id
        //     —— 与销售出库同族,只是**多一个 price 必填**(销售出库的 price 是选填)。
        //   · 生产退料 → 金蝶「生产退料单」POST /jdy/v2/scm/inv_pick_ret
        //     该单据是生产领料单(inv_pick)的**严格子集**(头少 pick_type/pick_use_*,行键完全一致)
        //     ⇒ 载荷构造直接复用生产领料单那段,只换接口路径与表名。
        boolean isSaleRet = "SALE_IN".equals(panelCode);
        boolean isPickRet = "MATERIAL_RET".equals(panelCode);
        String headTable = isOrder ? "bd_pu_order" : isPur ? "bd_purchase_in" : isMatOut ? "bd_material_out"
                : isFinIn ? "bd_finish_in" : isOtherIn ? "bd_other_in" : isOtherOut ? "bd_other_out"
                : isQcReturn ? "qc_return" : isSaleRet ? "bd_sale_in" : isPickRet ? "bd_material_ret" : "bd_sale_out";
        String lineTable = isOrder ? "bl_pu_order" : isPur ? "bl_purchase_in" : isMatOut ? "bl_material_out"
                : isFinIn ? "bl_finish_in" : isOtherIn ? "bl_other_in" : isOtherOut ? "bl_other_out"
                : isQcReturn ? "qc_return_detail" : isSaleRet ? "bl_sale_in" : isPickRet ? "bl_material_ret" : "bl_sale_out";
        // 日志文案用的单据名(此前硬编码"采购入库单",生产领料单接进来后会把日志写错单)
        String docLabel = isOrder ? "采购订单" : isPur ? "采购入库单" : isMatOut ? "生产领料单"
                : isFinIn ? "产品入库单" : isOtherIn ? "其他入库单" : isOtherOut ? "其他出库单"
                : isQcReturn ? "暂收退料单" : isSaleRet ? "销售退货单" : isPickRet ? "生产退料单" : "销售出库单";

        Map<String, Object> head = jdbc.queryForMap(
                "SELECT * FROM " + headTable + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);

        // ① 是否已转ERP = 是 → 直接提示(防多次点击)
        //    2026-11-09 用户报障「已转的不用弃审也能再点转ERP,而且一直显示执行成功」:
        //    这里**确实没有重复推送**(金蝶侧不会多一张),但返回体里只有一句中文 message,
        //    前端把它当普通成功弹「执行成功」⇒ 用户以为又转成功了、也看不出"要先弃审再审核"。
        //    现补机器可读的 `already=true`(前端 core/views/erpOutcome.js 依此弹 warning),
        //    并把 ERP单号/操作人/时间与完整提示一并带回,不再有歧义。
        //    ⚠ 前端**不能**用 是否已转ERP='是' 判断"已转":推送成功时同样回写'是'(见 ⑥)。
        String pushed = str(head.get("是否已转ERP"));
        if ("是".equals(pushed)) {
            String erpNo = str(head.get("ERP单号"));
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("是否已转ERP", "是");
            out.put("already", true);
            out.put("ERP单号", erpNo);
            out.put("转ERP操作人", str(head.get("转ERP操作人")));
            out.put("转ERP时间", str(head.get("转ERP时间")));
            out.put("message", "该单据已转入ERP" + (erpNo.isEmpty() ? "" : "（ERP单号 " + erpNo + "）")
                    + "，不可重复转入；如需重新转ERP，请先「弃审」→「审核」，并在金蝶删除原单据，否则金蝶侧会有两张");
            return out;
        }

        // ② 状态校验(从 yj_doc_status 状态机取,与 UI 显示一致)
        String auditUser = null;
        try {
            auditUser = jdbc.queryForObject(
                    "SELECT shr FROM yj_doc_status WHERE panel_code = ? AND doc_no = ? AND shr IS NOT NULL",
                    String.class, panelCode, docNo);
        } catch (Exception ignored) {}
        if (auditUser == null) throw new RuntimeException("仅已审核(审批通过)单据可转ERP");

        // ②b 采购订单直推的查重:目标账套已存在**同号**采购订单则拒绝 —— 订单是下游单据的源头,
        //     重复落一张会造成两边各一张、源单关联错乱(同步进来的订单本身就带金蝶号,天然会命中此守卫)
        if (isOrder && resolvePoRefs(docNo) != null) {
            throw new RuntimeException("目标账套已存在同号采购订单[" + docNo + "],不重复推送"
                    + "(如确需重推:先在金蝶删除该订单并弃审本单清标记后再转)");
        }

        // 🔴 取数口径(2026-11-13 用户红线,别改成"按面板可见字段取"):
        //    「传数据时,不显示的字段也要做到能传 ERP,不能因为隐藏字段就将之前转 ERP 的数据给删减」
        //    ⇒ 这里**必须** `SELECT *`(物理列),键是列名而不是面板标签;推哪些列由下面逐键硬编码决定。
        //    一旦改成走 `def.fieldsAt(...)` 并过滤 hidden/visible,前端/角色视图一藏字段,ERP 载荷就少一块,
        //    而且首转之后的历史单会呈现"数据被删减"。字段显隐只属于**界面**层,与推送无关。
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT * FROM " + lineTable + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
        if (lines.isEmpty()) throw new RuntimeException("单据无明细行，不可转ERP");

        // ②c 来源订单在金蝶侧已失效(2026-11-16 在册核对标记 'D'/'Z')⇒ 直接拒绝,
        //    别等金蝶回一句"单据X的源单''已被删除"让现场猜;守卫自身异常不阻断转ERP
        assertSourceAlive(panelCode, docNo, head, lines);

        // ③ 行仓库编码:空的从 bs_wh 解析(2026-09-23:采购入库/销售出库的明细仓库由「参照选仓库」
        //    录入,值可能只落在 仓库名称 或 仓库 上;两者都按「名称或编码」匹配 bs_wh)
        //    采购订单不推仓库(订单无入库语义,仓档不全的账套反而拒单),跳过
        if (!isOrder) for (Map<String, Object> line : lines) {
            Object stockCode = line.get("仓库编码");
            if (stockCode != null && !String.valueOf(stockCode).isBlank()) continue;
            String raw = str(line.get("仓库名称"));
            if (raw.isEmpty()) raw = str(line.get("仓库"));
            // 2026-12-08:产成品入库的自动草稿不再预填仓库(用户口径「可以不要默认仓」)⇒ 现场可能只填了
            //   **表头**仓库。记账本来就是「行仓库 > 头仓库」(StockLedgerService),这里与它同口径,
            //   否则行上没填、头上有仓时会被静默推成默认正品仓 CK00001,账面仓库就错了。
            if (raw.isEmpty()) raw = str(head.get("仓库名称"));
            if (raw.isEmpty()) raw = str(head.get("仓库"));
            if (raw.isEmpty()) continue;
            try {
                List<String> hit = jdbc.queryForList(
                        "SELECT 仓库编码 FROM bs_wh WHERE 仓库名称 = ? OR 仓库编码 = ?", String.class, raw, raw);
                if (!hit.isEmpty()) line.put("仓库编码", hit.get(0));
            } catch (Exception ignored) {}
        }

        // ④ 构建金蝶 body(平铺;不传 bill_no → 金蝶自动生成编号,MES 编号放备注追溯)
        ObjectNode body = json.createObjectNode();
        body.put("bill_date", str(head.get("单据日期")));
        if (!isOrder && !isMatOut && !isFinIn && !isQcReturn && !isSaleRet && !isPickRet) body.put("trans_type", "2"); // 入库/出库单的业务类型;采购订单/生产领料单/生产退料单/产品入库单/采购退货单/销售退货单无此项(产品入库单实测 trans_type 被静默忽略;pur_ret 字段表里也没有它)
        // 采购订单直推带 bill_no(2026-09-23):沿用公司 YJ- 编号(MES 同号)——真实账套的订单本来就是
        // YJ- 号(实测 YJ-20260924-01 等),入库单按号挂源单;不带 bill_no 金蝶自动编号(CGDD-…),
        // 入库单的 src_bill_no 按 MES 号就查不到源单(沙箱踩坑:CGDD-20260909-00001 无法被 YJ 号挂联)
        if (isOrder) body.put("bill_no", docNo);
        String remark = str(head.get("备注"));
        body.put("remark", (remark.isEmpty() ? "" : remark) + " [MES:" + docNo + "]");
        if (isPur || isOrder) body.put("supplier_number", str(head.get("供应商编码")));
        // 暂收退料单(采购退货单):**头供应商是金蝶必填**,而 qc_return 只存供应商**名称**(无编码列)。
        // 名称 → 编码按供应商档案 dm_gf(mc→dm)反查;测试账套那一列里存的其实是编码,故先按编码直判一次。
        // 反查不到就**拒绝**并说清原因 —— 静默推空只会换来金蝶一句"参数supplier_number不能为空"。
        else if (isQcReturn) {
            String supRaw = str(head.get("供应商"));
            String supNo = supplierNumberOfQcReturn(supRaw);
            if (supNo.isEmpty()) {
                throw new RuntimeException("供应商[" + (supRaw.isEmpty() ? "(空)" : supRaw)
                        + "]在供应商档案中找不到编码,无法转ERP(采购退货单的供应商是必填项):"
                        + "请先在本单选好供应商,或确认该供应商已建档并同步到金蝶");
            }
            body.put("supplier_number", supNo);
            // 退货原因:头「退货原因」历史列实测全空 ⇒ 退到行上「不良原因」去重拼接,都没有就不传。
            String reason = str(head.get("退货原因"));
            if (reason.isEmpty()) reason = badReasonOf(lines);
            if (!reason.isEmpty()) body.put("return_reason", reason);
            // 幂等/查重抓手:金蝶 pur_ret 列表支持按 outside_pk_id 过滤,把 MES 单号带过去便于两侧对账
            body.put("outside_pk_id", docNo);
        }
        else if (!isMatOut && !isFinIn && !isOtherOut && !isPickRet) body.put("customer_number", str(head.get("客户编码")));

        // 其他入库单 / 其他出库单 头(2026-10-14):**业务类型(trans_type_id)是必填** ——
        // 沙箱实测:只发 trans_type / trans_type_number / trans_type_name 都会报「请填写"业务类型"」,
        // 只有 trans_type_id 是保存接口认的键;而金蝶没有业务类型档案接口(9 条候选路径全 519),
        // 故只能按账套配置:MES 字段「业务类型id」优先,空则回落本账套常见默认(其他入库 12 / 其他出库 13,
        // 真实账套实测值)。对方单位:其他入库=供应商(实测 100% 有值),其他出库=部门+经手人(实测 97%)。
        if (isOtherIn || isOtherOut) {
            String transTypeId = str(head.get("业务类型id"));
            if (transTypeId.isEmpty()) transTypeId = isOtherIn ? "12" : "13";
            body.put("trans_type_id", transTypeId);
            log.info("{}[{}]推送业务类型 trans_type_id={}(来自{}字段)", docLabel, docNo, transTypeId,
                    str(head.get("业务类型id")).isEmpty() ? "账套默认" : "单据");
            if (isOtherIn) {
                String supNo = str(head.get("供应商编码"));
                if (supNo.isEmpty()) supNo = archiveCode("bs_supplier", "供应商名称", "供应商编码", str(head.get("供应商")));
                if (!supNo.isEmpty()) body.put("supplier_number", supNo);
            } else {
                String deptNo = str(head.get("部门编码"));
                if (deptNo.isEmpty()) deptNo = archiveCode("bs_dept", "部门名称", "部门编码", str(head.get("部门")));
                if (!deptNo.isEmpty()) {
                    body.put("dept_number", deptNo);
                    String deptId = str(safeIdMap(DEPT_LIST_PATH, "部门").get(deptNo));
                    if (!deptId.isEmpty()) body.put("dept_id", deptId);
                }
                String empNo = str(head.get("经手人编码"));
                if (empNo.isEmpty()) empNo = archiveCode("bs_emp", "员工名称", "员工编码", str(head.get("经手人")));
                if (!empNo.isEmpty()) {
                    body.put("emp_number", empNo);
                    String empId = str(safeIdMap(EMP_LIST_PATH, "职员").get(empNo));
                    if (!empId.isEmpty()) body.put("emp_id", empId);
                }
            }
        }

        // 产品入库单(inv_product)头:部门 + 经手人(2026-10-14 沙箱实测:dept_number/dept_id/
        // emp_number/emp_id 四键均**确实落库**)。MES 侧存的是名称(生产车间/经手人),按档案解析成编码;
        // 解析不到就不带该字段(不阻断,金蝶按自己的默认值处理)。
        if (isFinIn) {
            String deptNo = str(head.get("部门编码"));
            if (deptNo.isEmpty()) deptNo = archiveCode("bs_dept", "部门名称", "部门编码", str(head.get("部门")));
            if (deptNo.isEmpty()) deptNo = archiveCode("bs_dept", "部门名称", "部门编码", str(head.get("生产车间")));
            if (!deptNo.isEmpty()) {
                body.put("dept_number", deptNo);
                String deptId = str(safeIdMap(DEPT_LIST_PATH, "部门").get(deptNo));
                if (!deptId.isEmpty()) body.put("dept_id", deptId);
            } else {
                log.warn("产品入库单[{}]无部门/生产车间,本次不带 dept_number(金蝶按默认部门处理)", docNo);
            }
            String empNo = str(head.get("经手人编码"));
            if (empNo.isEmpty()) empNo = archiveCode("bs_emp", "员工名称", "员工编码", str(head.get("经手人")));
            if (!empNo.isEmpty()) {
                body.put("emp_number", empNo);
                String empId = str(safeIdMap(EMP_LIST_PATH, "职员").get(empNo));
                if (!empId.isEmpty()) body.put("emp_id", empId);
                else log.warn("产品入库单[{}]经手人编码[{}]在金蝶职员档案中无对应id:本次只带 emp_number", docNo, empNo);
            }
        }

        // 生产领料单(生产领料单)头:部门 + 经手人 + 领料类型。
        // 金蝶 inv_pick 头**没有** 供应商/客户/仓库/业务类型(与采购入库/销售出库不同),
        // 但领料要落「部门(dept_number)」与「经手人(emp_number)」——MES 侧存的是名称(生产车间/领用人),
        // 这里按档案解析成编码;解析不到就不带该字段(不阻断,金蝶按自己的默认值处理)。
        if (isMatOut || isPickRet) {
            String deptNo = str(head.get("部门编码"));
            if (deptNo.isEmpty()) deptNo = archiveCode("bs_dept", "部门名称", "部门编码", str(head.get("生产车间")));
            if (!deptNo.isEmpty()) body.put("dept_number", deptNo);
            String empNo = str(head.get("经手人编码"));
            if (empNo.isEmpty()) empNo = archiveCode("bs_emp", "员工名称", "员工编码", str(head.get("领用人")));
            if (!empNo.isEmpty()) {
                body.put("emp_number", empNo);
                // 金蝶 inv_pick / inv_pick_ret 保存收的是 emp_id(职员内部id),emp_number 不在接口字段表里(静默忽略)
                String empId = str(safeIdMap(EMP_LIST_PATH, "职员").get(empNo));
                if (!empId.isEmpty()) body.put("emp_id", empId);
                else log.warn("{}[{}]经手人编码[{}]在金蝶职员档案中无对应id:本次只带 emp_number", docLabel, docNo, empNo);
            }
            // 生产退料单没有 pick_type / pick_use_*(金蝶该接口的键集里没有这两个)
            if (isMatOut) {
                String pickType = str(head.get("领料类型")); // 金蝶 inv_pick.pick_type(真实账套恒 "1")
                if (!pickType.isEmpty()) body.put("pick_type", pickType);
            }
        }

        // 销售退货单(sal_in_bound)头:客户(customer_number,金蝶按编码解析)+ 部门/经手人(选填)。
        // 金蝶头键还有 return_reason_name(退货原因):MES 侧头/行都有「退货原因」列,头优先、行兜底。
        if (isSaleRet) {
            String custNo = str(head.get("客户编码"));
            if (custNo.isEmpty()) custNo = archiveCode("dm_kh", "客户名称", "客户编码", str(head.get("客户")));
            if (custNo.isEmpty()) {
                throw new RuntimeException("客户[" + str(head.get("客户")) + "]没有客户编码,无法转ERP"
                        + "(金蝶销售退货单的客户是必填项):请先在本单选好客户或补齐客户档案");
            }
            body.put("customer_number", custNo);
            String reason = str(head.get("退货原因"));
            if (reason.isEmpty()) { for (Map<String, Object> ln : lines) { String r = str(ln.get("退货原因")); if (!r.isEmpty()) { reason = r; break; } } }
            if (!reason.isEmpty()) body.put("return_reason", reason);
            String deptNo = str(head.get("部门编码"));
            if (deptNo.isEmpty()) deptNo = archiveCode("bs_dept", "部门名称", "部门编码", str(head.get("部门")));
            if (!deptNo.isEmpty()) body.put("dept_number", deptNo);
            String empNo = str(head.get("经手人编码"));
            if (!empNo.isEmpty()) body.put("emp_number", empNo);
        }

        ArrayNode entities = body.putArray("material_entity");
        // 来源单引用(金蝶行级 src_* 族):采购入库单带 采购订单号 → 金蝶按来源订单挂联
        // 2026-09-20 补全为金蝶自身的完整关联写法(真实账套实测:带源单的行 6 个键齐全):
        //   src_bill_no(订单号)+ src_bill_type_id/number(常量 pur_bill_order)+ src_bill_type_name(采购订单)
        //   + src_seq(采购订单行号=订单分录序号)+ src_inter_id/src_entry_id(订单单据id/分录id,按单号向金蝶解析)。
        // 沙箱实测(359220)补充的关键事实:**带上 src_bill_type_id 后金蝶会真的校验来源单** ——
        //   订单号在目标账套不存在时整单被拒("单据X的源单''已被删除"),而旧代码只发 src_bill_no+type_name
        //   时金蝶静默忽略该引用(落库后 src_bill_no 为空)。
        // 因此口径:**解析到订单才推源单组**;解析不到(订单不在该账套/号写错/账套配错)则整组不推、
        //   按无来源单的普通入库单推送,并在返回消息里明确提示,避免"账套里没有该订单 → 转ERP 直接失败"。
        String poNo = str(head.get("采购订单号"));
        String linkWarning = "";
        // ★ 合单生单(2026-11-13):表头「采购订单号」这时可能是"订单1、订单2"的人读串 ——
        //   它不是任何一张真实订单号,拿去做等值解析必然失败。这类单**逐行**用行级「源单编号」解析
        //   (见下面 entities 循环),这里跳过表头预解析,也不给"未找到订单"的误导提示。
        boolean multiOrderHead = poNo.contains("、") || poNo.contains(",");
        PoRefs poRefs = null;
        if (isPur && poNo.isEmpty()) {
            log.warn("采购入库单[{}]头上无采购订单号:本次转ERP 不带金蝶源单关联(src_bill_no/src_seq),"
                    + "金蝶侧显示为无来源单的普通入库单", docNo);
        } else if (isPur && !multiOrderHead) {
            poRefs = resolvePoRefs(poNo);
            if (poRefs == null) {
                // 兜底(2026-09-23):订单直推过金蝶的话,MES 已把金蝶侧真实号回写在 bd_pu_order.ERP单号
                // (直推不传 bill_no 时金蝶自动编号,如沙箱 CGDD-…;按 MES 号查不到源单就按 ERP单号 再查一次)
                String erpNo = mesOrderErpNo(poNo);
                if (!erpNo.isEmpty()) {
                    poRefs = resolvePoRefs(erpNo);
                    if (poRefs != null) poNo = erpNo; // src_bill_no 必须写金蝶侧真实号才能挂上
                }
            }
            if (poRefs == null) {
                linkWarning = "；注意:金蝶账套内未找到采购订单[" + poNo + "],本次未挂来源单(请核对账套/订单号,"
                        + "或先在金蝶补建该订单后重审再转)";
                log.warn("采购入库单[{}] 未挂来源单:金蝶账套内无采购订单[{}]", docNo, poNo);
            }
        } else if (isPur) {
            log.info("采购入库单[{}] 表头采购订单号为多单串[{}]:按**行级源单编号**逐行挂金蝶源单", docNo, poNo);
        }

        // ── 销售出库单挂来源销售订单(2026-10-15 用户口径:
        //   「转erp时要把这个销售订单号与销售订单行号转成源订单号和源订单行号(在金蝶上)」)──
        // 与采购侧同构,只是把 采购订单 → 销售订单:
        //   头:bd_sale_out.销售订单号  → 金蝶 sal_out_bound 行级 src_bill_no
        //   行:bl_sale_out.源单行号(面板标签「销售订单行号」) → src_seq
        // 口径完全沿用采购链(那边的血泪教训同样适用,不可简化):
        //   · 必须齐发 src_bill_type_id/number/name —— 只发 src_bill_no 时**金蝶静默忽略引用**
        //     (落库后 src_bill_no 为空),带上 type_id 后金蝶才真的校验来源单;
        //   · 因此**解析到订单才推整组**;解析不到就不推,按无来源单的普通出库单推送 + 返回消息提示,
        //     避免"账套里没有该订单 → 转ERP 直接失败";
        //   · src_seq 必须在订单确有该分录时才推,否则金蝶按"源单分录不存在"整单被拒(用分录映射当白名单)。
        String soNo = str(head.get("销售订单号"));
        // 多订单合并口径(2026-11-30):同步/回填时表头只留「首个订单…」,那是**展示值**、不是可解析的
        // 金蝶订单号(见 deploy/sync-core.mjs 的 saleOutOrderNo 与 tools/migrate-saleout-order-no-*.sql)。
        // 拿它去 resolveSoRefs 必然解析不到,会打出「金蝶账套内未找到销售订单[A…]」这种现场无法处理的误导话;
        // 故按"多单/无单"处理:不挂来源单、提示按行级 源单编号 逐行挂(行级仍是完整单号)。
        boolean soMultiOrder = soNo.endsWith("…") || soNo.endsWith("...");
        if (soMultiOrder) soNo = "";
        String soLinkWarning = "";
        SoRefs soRefs = null;
        if (!isPur && !isOrder && !isMatOut && !isFinIn && !isOtherIn && !isOtherOut && !isQcReturn
                && !isSaleRet && !isPickRet) {   // 仅销售出库单走此支
            if (soNo.isEmpty()) {
                log.warn("销售出库单[{}]头上无销售订单号:本次转ERP 不带金蝶源单关联(src_bill_no/src_seq),"
                        + "金蝶侧显示为无来源单的普通销售出库单", docNo);
                if (soMultiOrder) {
                    soLinkWarning = "；注意:本单表头销售订单号是多单合并口径(只显示首个订单),本次未挂来源单;"
                            + "要挂来源单请按行级「源单编号/销售订单行号」逐行核对后再转";
                }
            } else {
                soRefs = resolveSoRefs(soNo);
                if (soRefs == null) {
                    soLinkWarning = "；注意:金蝶账套内未找到销售订单[" + soNo + "],本次未挂来源单(请核对账套/订单号,"
                            + "或先在金蝶补建该订单后重审再转)";
                    log.warn("销售出库单[{}] 未挂来源单:金蝶账套内无销售订单[{}]", docNo, soNo);
                }
            }
        }
        boolean linkSaleSrc = soRefs != null;
        // 采购订单直推的字段口径:订单行叫 物料编码/数量/单价/单位;入库行叫 存货编码/实收数量/单价/计量单位;
        // 材料出库行叫 材料编码/数量/单价/计量单位(料件口径,与采购入库的"存货"族不同名)
        String matKey = isOrder ? "物料编码" : isMatOut || isPickRet ? "材料编码" : isFinIn ? "产品编码"
                : isQcReturn ? "物料编码" : "存货编码";
        String qtyKey = isPur || isFinIn ? "实收数量" : isQcReturn ? "退货数量" : "数量";
        String priceKey = isPur || isOrder || isMatOut || isQcReturn || isPickRet ? "单价" : "售价";
        String unitKey = isOrder ? "单位" : "计量单位";
        /** 销售出库单 = 上面所有族都不是时的兜底支(挂销售订单也走这支) */
        boolean isSaleOut = !isOrder && !isPur && !isMatOut && !isFinIn && !isOtherIn && !isOtherOut
                && !isQcReturn && !isSaleRet && !isPickRet;
        // 支持金蝶 is_free(赠品标记)的单据族:采购入库 + 销售出库/销售退货(2026-12-04 用户口径
        //   「销售出库也要」)。生产领料/退料、产品入库、其他出入库、暂收退料(采购退货单)都不带 ——
        //   那些接口的行字段表里没有 is_free,带了只会多一个未知键。
        boolean giftCapable = isPur || isSaleRet || isSaleOut;
        // 支持金蝶 ignore_warn(忽略"单价为 0"的操作确认)的单据族 = 采购入库 / 暂收退料(采购退货单) /
        //   销售退货 / 销售出库(官方字段表里带 ignore_warn 的就这四族,2026-12-09 实测)。
        boolean ignoreWarnCapable = isPur || isQcReturn || isSaleRet || isSaleOut;
        // 行仓库编号 → 金蝶仓库id(采购订单不推仓库,不必拉)
        Map<String, String> storeIds = isOrder ? Map.of() : safeIdMap(STORE_LIST_PATH, "仓库");
        // 暂收退料单的行上**没有**仓库列,仓库只在单头且存的是**名称** ⇒ 这里先按 bs_wh 把名称换成编码,
        // 换不到就留空(下面会按"无仓库"处理:回落默认正品仓 + 返回消息提示)。
        String qcReturnWhCode = isQcReturn ? warehouseCodeByName(str(head.get("仓库"))) : "";
        /** 暂收退料单仓库回落默认仓时的提示(拼进返回 message,见 ⑥ 之后) */
        String qcReturnWhWarn = "";
        /** 2026-11-28 转ERP 预检留痕:①按物料推导出行号的行(提示"已自动定位到订单分录"),②超收预警 */
        List<String> poDerivedNotes = new ArrayList<>();
        List<String> poQuotaNotes = new ArrayList<>();
        /** 本次各行挂的采购订单分录在金蝶的完成度(**金蝶报错时**拼进人话,别让现场猜哪一行) */
        List<String> poQuotaSummary = new ArrayList<>();
        /**
         * 本单是否含 **0 价行**(赠品)。2026-12-09 实锤:金蝶对 price=0 的分录会先起"操作确认提示",
         * 保存接口不带 {@code ignore_warn=true} 时**不报错、照给单号,但那一条分录直接不落库**
         * (实例 PI-2026-12-0134:本单 2 行 550+赠品 3,金蝶 CGRK-20261209-04019 只剩 1 行 550)。
         * 见 {@link #ENTRY_LOST_NOTE} 与推送后核对 {@link #verifyPushedEntries}。
         */
        boolean hasZeroPriceLine = false;
        int rowNo = 0;
        for (Map<String, Object> line : lines) {
            rowNo++;
            ObjectNode e = entities.addObject();
            String materialNo = str(line.get(matKey));
            e.put("material_number", materialNo);
            // 商品ID:挂来源单时必须与源单分录一致(金蝶按 material_id 比对),故按存货编码解析后一并传;
            // 解析不到不阻断(无来源单的普通入库单靠 material_number 即可),仅在挂联场景下报错提示
            String materialId = materialNo.isEmpty() ? "" : str(materialMap().get(materialNo));
            if (materialId.isEmpty()) {
                log.warn("{}[{}]第{}行存货编码[{}]在当前账套金蝶商品档案中无对应ID:不传 material_id",
                        docLabel, docNo, rowNo, materialNo);
            } else {
                e.put("material_id", materialId);
            }
            // 采购订单接口(pur_order)的 proto 校验比入库单严:qty/price/cess 按**字符串**收
            // (实测:数字型 price 报 "proto: invalid value for string type: 0.39");
            // 入库/出库接口照旧收数字,两类单据分开发。
            if (isOrder) {
                e.put("qty", plainDecimal(num(line, qtyKey)));
                e.put("price", plainDecimal(num(line, priceKey)));
                double cessO = num(line, "税率%"); if (cessO != 0) e.put("cess", plainDecimal(cessO));
            } else if (isFinIn) {
                // 产品入库单(inv_product)实测口径:数量族**必须传字符串**(沙箱实测 proto 校验:
                //   数字型 qty 报「invalid value for string type: 123.0」,见
                //   tools/archive/_dump-out/kingdee-save-inv-product-1014.md)⇒ 用 plainDecimal 转字符串;
                // 金蝶按系数自算数量族,故只传 qty;该单据**无税金族**,价格族在真实账套恒空(30 张样本 0%)。
                e.put("qty", plainDecimal(num(line, qtyKey)));
                e.put("seq", String.valueOf(rowNo));
                String comment = str(line.get("备注")); if (!comment.isEmpty()) e.put("comment", comment);
            } else if (isOtherIn || isOtherOut) {
                // 其他入库/出库:与产品入库单同口径 —— 数量族传**字符串**;
                // 其他入库行另有 成本/单位成本 两键(真实账套实测 19% 行有值),按「有值才推」。
                e.put("qty", plainDecimal(num(line, qtyKey)));
                e.put("seq", String.valueOf(rowNo));
                if (isOtherIn) {
                    String cost = str(line.get("成本")); if (!cost.isEmpty()) e.put("cost", cost);
                    String unitCost = str(line.get("单位成本")); if (!unitCost.isEmpty()) e.put("unit_cost", unitCost);
                }
            } else {
                double linePrice = num(line, priceKey);
                e.put("qty", num(line, qtyKey));
                e.put("price", linePrice);
                // 0 价行标记 —— 金蝶对 price=0 的分录会起「操作确认」,必须配 ignore_warn(见 ⑤ 之前)
                if (Math.abs(linePrice) < 1e-9) hasZeroPriceLine = true;
                // 生产领料单(生产领料单)无税金族:金蝶 inv_pick 头/行**没有** cess/tax_price/tax_amount/
                // amount/all_amount 键(真实账套实测),MES 行表也没有 税率% 列 —— 不推税金(2026-09-28 用户口径)。
                if (!isMatOut) { double cess = num(line, "税率%"); if (cess != 0) e.put("cess", cess); }
                // ★ 赠品行必须显式带 is_free(2026-12-04 用户口径「测试沙箱来测试」,已实推取证):
                //   金蝶对**0 价行**一律告警「第N行商品[xx]单价为0」并整单拒绝,不管它是不是赠品 ——
                //   只有带上 is_free 才认。沙箱三次实推(tools/archive/_gift-price-erp-20261204/
                //   sandbox-probe.mjs):
                //     V1 正常行 + 0 价行(不带 is_free) → 被拒「第2行商品[006项目/功能炭棒滤芯]单价为0」
                //        (与正式账套 PI-2026-12-0048 的报错原文一模一样)
                //     V2 同上但 is_free=1            → 通过 CGRK-20261204-00052
                //     V3 整单只有赠品行(is_free=1)   → 通过 CGRK-20261204-00053(整单 0 金额无额外限制)
                //   ⚠ 金蝶要 **int32**(1/0):传 true/false 直接报
                //     「proto: invalid value for int32 type: true」(同一次实测踩到,别再改回布尔)。
                //   正式账套既有 7 行 0 价采购入库行也全是 is_free=true 且不挂源单,形态与本路径一致。
                //   ★ 判据按用户口径(2026-12-04):「通过判断采购订单行号为 0、单价也为 0,填入这个字段」——
                //     见 isGiftPurchaseLine;来料检验把赠品与订单品合并成一行,到采购入库才拆开,
                //     所以**只在转ERP 这一刻**判,不依赖检验阶段有没有「是否赠品」值。
                if (giftCapable && isGiftPurchaseLine(line)) e.put("is_free", 1);
            }
            // 价格族:生产领料单只有 price/cost/unit_cost 三键(无金额/含税价),成本两键有值才推
            if (isMatOut || isPickRet) {
                double cost = num(line, "成本"); if (cost != 0) e.put("cost", cost);
                double unitCost = num(line, "单位成本"); if (unitCost != 0) e.put("unit_cost", unitCost);
                String comment = str(line.get("明细备注")); if (!comment.isEmpty()) e.put("comment", comment);
            }
            // 规格型号:金蝶 inv_product 的 material_model 实测**静默忽略**(商品自带规格),产品入库单不推
            if (!isFinIn) { String model = str(line.get("规格型号")); if (!model.isEmpty()) e.put("material_model", model); }
            // 计量单位(保存接口要 unit_id=金蝶单位ID,报错文案里的"unit"即此):行上"单位id"列
            // → 当前账套单位主数据(measure_unit)按名称换ID。单位ID按账套各不同(bs_uom 存的是
            // 读入账套的ID,跨账套复用会静默错单位),按当前凭证实时拉取 → 测试/真实套切换零改动
            String unit = str(line.get(unitKey));
            String unitId = str(line.get("单位id"));
            // 采购订单直推:行上"单位id"是**当初同步来源账套**的ID,跨账套会静默错单位 ——
            // 先按名称在当前凭证账套解析(unitMap),解析不到再退行上ID(与入库单的顺序相反,原因同上注释)
            if (isOrder && !unit.isEmpty()) {
                String resolved = str(unitMap().get(unit));
                if (!resolved.isEmpty()) unitId = resolved;
            }
            if (unitId.isEmpty() && !unit.isEmpty()) unitId = str(unitMap().get(unit));
            if (unitId.isEmpty() && !unit.isEmpty()) {
                // 单位缓存 22h:目标账套刚补建了单位(如沙箱补「张」)而缓存还是旧的 → 强制失效重拉一次,
                // 免去"补了单位还要重启后端"(2026-09-23 沙箱实测踩坑:补建后重试仍报无对应ID)
                invalidateIdMap("unit");
                unitId = str(unitMap().get(unit));
            }
            if (unitId.isEmpty()) throw new RuntimeException(
                    "第" + rowNo + "行计量单位[" + unit + "]在当前账套金蝶单位档案中无对应ID,无法转ERP"
                            + (unit.isEmpty() ? "(行上未填计量单位)" : ""));
            e.put("unit_id", unitId);
            // 基本单位族(2026-11-13 沙箱实测):产品入库 inv_product / 生产领料 inv_pick **还要** base_unit_* ——
            // 只发 unit_id 时金蝶直接拒单「第1行分录:基本单位为空,请重新录入商品 / 单位为空,请重新选择单位」。
            // 行上有「基本单位id/编码」(金蝶拉取的历史单都有,见出入库单据字段文档 §2)就用它,没有沿用 unit_id。
            if (isFinIn || isMatOut || isPickRet) {
                String baseId = str(line.get("基本单位id"));
                String baseNo = str(line.get("基本单位编码"));
                e.put("base_unit_id", baseId.isEmpty() ? unitId : baseId);
                if (!baseNo.isEmpty()) e.put("base_unit_number", baseNo);
                if (!unit.isEmpty()) e.put("unit_number", unit);
                // 基本数量(2026-12-03 修):原写法「按本行数量同值推」只在"单位 = 基本单位"时成立;
                // 多单位商品(如 HP-08:单位 kg、基本单位 g、换算系数 1000)金蝶实际 base_qty = 175000,
                // 同值推只发 175 ⇒ 金蝶若不按系数自算,按基本单位统计的库存/报表会差 1000 倍。
                // 口径:单位 = 基本单位 ⇒ base_qty = 数量;两者不同 ⇒ base_qty = 数量 × 换算系数;
                // 多单位但换算系数为空/非法 ⇒ **不推** base_qty(保存最小集不含它,沙箱实测可保存成功),
                // 交金蝶按商品档案自算 —— 宁可不推,也不推错。
                String baseQty = null;
                String baseName = str(line.get("基本单位名称"));
                if (!baseName.isEmpty() && !unit.isEmpty() && !baseName.equals(unit)) {
                    double coef = num(line, "换算系数");
                    if (coef > 0) {
                        baseQty = java.math.BigDecimal.valueOf(num(line, qtyKey))
                                .multiply(java.math.BigDecimal.valueOf(coef))
                                .stripTrailingZeros().toPlainString();
                    } else {
                        log.warn("{}[{}]第{}行[{}]单位[{}]与基本单位[{}]不同但换算系数为空/非法[{}]:"
                                        + "不推 base_qty,交金蝶按商品档案自算",
                                docLabel, docNo, rowNo, materialNo, unit, baseName, str(line.get("换算系数")));
                    }
                } else {
                    baseQty = plainDecimal(num(line, qtyKey));
                }
                if (baseQty != null) e.put("base_qty", baseQty);
            }
            // 仓库:行级 > 头级 > 默认正品仓(金蝶要求非服务商品必须录入仓库);
            // 落到默认仓时打日志 —— 否则"单据没录仓库"会被静默推成 CK00001,账面上看不出来。
            // 采购订单不推仓库(订单无入库语义)
            // 2026-10-04 沙箱实测:金蝶保存接口**只认 stock_id**(stock_number 不在 inv_pick 行字段表里,
            // 传了被静默忽略 → 整单被拒「请填写"材料分录"第1行:"仓库"」),故按编号再解析一次 id 带上。
            if (!isOrder) {
                String stock = str(line.get("仓库编码")); if (stock.isEmpty()) stock = str(head.get("仓库编码"));
                // 暂收退料单:行/头都没有「仓库编码」列(只有头「仓库」名称),上面已按档案换成编码。
                // 换不到时**与其余 7 张单同口径**回落到默认正品仓 CK00001 —— 实测两个账套 38 张退料单的
                // 「仓库」列**全空**,若在此硬拦,"转ERP"对这批单等于不可用(用户 2026-10-19 要的是"能转");
                // 但这属于账实风险点,故:①warn 日志 ②返回消息里显式告知,别让人以为仓是对的。
                if (isQcReturn) {
                    stock = qcReturnWhCode;
                    if (stock.isEmpty()) {
                        stock = "CK00001";
                        qcReturnWhWarn = "；注意:本单仓库为空或档案里找不到,已按默认正品仓 CK00001 推送,请核对";
                        log.warn("暂收退料单[{}]单头仓库[{}]无对应编码,已按默认正品仓 CK00001 推送,请核对",
                                docNo, str(head.get("仓库")));
                    }
                }
                if (stock.isEmpty()) {
                    stock = "CK00001";
                    log.warn("单据[{}]第{}行无行级/头级仓库编码,已按默认正品仓 CK00001 推送,请核对单据仓库", docNo, rowNo);
                }
                e.put("stock_number", stock);
                String stockId = str(storeIds.get(stock));
                if (!stockId.isEmpty()) {
                    e.put("stock_id", stockId);
                } else {
                    log.warn("单据[{}]第{}行仓库编码[{}]在当前账套金蝶仓库档案中无对应id:本次不带 stock_id"
                            + "(金蝶 inv_pick 收 stock_id,缺了会报「请填写仓库」)", docNo, rowNo, stock);
                }
            }
            // 仓位(2026-12-01 用户口径「仓位的单据数据是用我们 MES 上传的」):行上有仓位编码就带上去。
            //   · 键名与金蝶行一致:sp_id / sp_number / sp_name(采购订单、采购入库、生产领料等分录实测都有这三个键);
            //   · 金蝶保存接口只认 *_id(同仓库/单位/商品,见 basedataIdMap 那段实测),而**仓位档案没有开放接口**
            //     (2026-12-01 实测 /bd/store_space · /bd/space · /bd/stock_place · /bd/storeplace 全 HTTP 519)
            //     ⇒ sp_id 只能两路取:①本行 仓位id 列(金蝶同步进来的历史单反写)②{@link #spIdOf} 从已同步单据反查;
            //   · 取不到 id 时**仍带 sp_number**(未知键被静默忽略,不报错)并 warn 一次 —— 宁可留痕,不要静默丢。
            //   · 采购订单不推(订单无出入库语义,与仓库同口径,见上一个 if)。
            if (!isOrder) {
                String binNo = str(line.get("仓位编码"));
                if (binNo.isEmpty()) binNo = str(line.get("仓位"));   // 个别面板 label 叫「仓位」(STOCKTAKE 族)
                if (!binNo.isEmpty()) {
                    e.put("sp_number", binNo);
                    String spId = str(line.get("仓位id"));
                    if (spId.isEmpty()) spId = spIdOf(binNo);
                    if (!spId.isEmpty()) {
                        e.put("sp_id", spId);
                    } else {
                        log.warn("单据[{}]第{}行仓位编码[{}]在 MES 反查不到金蝶 sp_id:本次只带 sp_number"
                                + "(金蝶若不认 sp_number,该行仓位会落空,请先确认金蝶是否已启用仓位管理并建了该仓位)",
                                docNo, rowNo, binNo);
                    }
                }
            }
            String batch = str(line.get("批号"));
            // 采购入库单的批次号(2026-11-28 用户口径「采购入库单不能把我们的批次号推送上去吗」):
            //   入库行上有**两个**批号列 —— 「批号」(金蝶同步来的值,非批次商品恒 `PC0000` 占位)与
            //   「批次号」(MES 生单即定号的业务批次,与库存台账 kucun.批号 同源,如 20260922)。
            //   此前只推「批号」⇒ 金蝶单据行 batch_no 恒空/PC0000,MES 的批次一个都没落到金蝶(实测
            //   PI-2026-09-0128 → 金蝶 CGRK-20260922-00038 两个行 batch_no 均为空)。
            //   现在**批次号优先、批号兜底**:金蝶只对「启用批号管理」的商品吃 batch_no
            //   (真实账套 2463/3991 = 61.7%;YJ-AJ-017 PP棉 是,YJ-KG-JC-B02 / Y-S-T 不是),
            //   非批次商品金蝶照旧回落 PC0000/空,不影响推送。
            if (isPur) {
                String mesBatch = str(line.get("批次号"));
                if (!mesBatch.isEmpty() && !mesBatch.equals(batch)) {
                    log.info("采购入库单[{}]第{}行推金蝶批号改用 MES 批次号[{}](行「批号」列是[{}])",
                            docNo, rowNo, mesBatch, batch);
                    batch = mesBatch;
                }
            }
            // 产品入库单:行上批号为空时退回**表头批次号**(生产链按「工单号+工单行号」收敛时,
            // 批次号写在表头;金蝶 inv_product 的 batch_no 是行级键,实测仅批次管理商品才落库)
            if (isFinIn && batch.isEmpty()) batch = str(head.get("批次号"));
            if (!batch.isEmpty() && !isOrder) e.put("batch_no", batch);
            // 来源单:行级 src_bill_no=**本行**的采购订单号(2026-11-13 合单生单起,行级优先),
            // 行上没有才退回表头;src_seq=该行对应的采购订单行号(订单→暂收→检验→入库 逐站带下来)
            // 仅当订单在金蝶解析到(linkSrc)才推整组;src_seq 必须在订单确有该分录时才推,
            // 否则金蝶会因"源单分录不存在"整单被拒(用分录映射当白名单)。
            if (isPur && isGiftPurchaseLine(line)) {
                // 【2026-12-04 赠品】有采购订单号 + 但采购订单行号 0 + 单价 0 = 赠品(用户口径)。
                //   赠品行**一个源单字段都不带**:金蝶用"订单第 0 行"表达"这行不挂分录",而
                //   MES 侧照旧走 resolveSrcSeq 时,分录映射里查不到第 0 行 ⇒ 会退回**按物料唯一匹配**
                //   ⇒ 0 价赠品量被挂到同物料那条**付款行**的 src_seq 上,金蝶把赠品算进付款行的已入库,
                //   付款行提前收满,后续真单被"已经构建了关联关系"整单拒(2026-11-28 同一类坑)。
                //   故这里提前短路:不推 src_bill_no / src_seq(整行不关联订单,金蝶按"无源单"记账)。
                log.info("采购入库单[{}]第{}行是赠品(采购订单行号 0 / 单价 0):本次转ERP 不带 src_bill_no/src_seq",
                        docNo, rowNo);
            } else if (isPur) {
                // ★ 合单生单:一张采购入库单可能跨多张采购订单(行级「源单编号」各带各的),
                //   表头「采购订单号」这时是"订单1、订单2"这种人读串 —— 不能拿它当 src_bill_no。
                String linePo = str(line.get("源单编号"));
                if (linePo.isEmpty()) linePo = str(line.get("采购单号"));   // 兼容口径
                // 表头是多单串(合单)时,行上没有源单编号 ⇒ 该行不挂源单(不能拿串去当单号)
                // 计数口径:同一张订单的行 → 全部挂该订单;行上没有号时才用表头(且表头不是多单串)
                String srcPo = !linePo.isEmpty() ? linePo : (multiOrderHead ? "" : poNo);
                PoLineRef hit = srcPo.isEmpty() ? null : poLineRefCache.computeIfAbsent(srcPo, this::resolveLinePoRef);
                if (hit == null && !srcPo.isEmpty()) {
                    log.warn("采购入库单[{}]第{}行 采购订单[{}]在金蝶账套内未找到:该行不带 src_bill_no/src_seq",
                            docNo, rowNo, srcPo);
                }
                if (hit != null) {
                    PoRefs refs = hit.refs();
                    if (materialId.isEmpty()) {
                        throw new RuntimeException("第" + rowNo + "行存货编码[" + materialNo + "]在当前账套金蝶商品档案中无对应ID,"
                                + "无法挂来源单(采购订单[" + srcPo + "]):请核对商品档案或账套后重试");
                    }
                    e.put("src_bill_no", hit.billNo());
                    e.put("src_bill_type_id", "pur_bill_order");
                    e.put("src_bill_type_number", "pur_bill_order");
                    e.put("src_bill_type_name", "采购订单");
                    e.put("src_inter_id", refs.billId());
                    // ★ 2026-11-28 选定投哪一行(顺序 = 明确行号 → 按物料唯一匹配),详见 resolveSrcSeq
                    Integer srcSeq = resolveSrcSeq(refs, line, materialNo, docNo, rowNo, srcPo, poDerivedNotes);
                    if (srcSeq == null) {
                        // resolveSrcSeq 内部已按情形打好 warn,这里只留一句汇总
                        log.warn("采购入库单[{}]第{}行未能定位采购订单[{}]的具体分录:该行不带 src_seq(金蝶按订单号挂单,行由金蝶按物料匹配)",
                                docNo, rowNo, srcPo);
                    } else {
                        // ★ 2026-11-28 预检:target 分录在金蝶还有没有可关联量 —— 结论拼进提示,
                        //   失败时由 erpHumanHint 把金蝶原文翻译成人话(附本次各行完成度)。
                        //   只预警不拦:超送到底吃不吃由金蝶判定,见 warnPoLineQuota 注释。
                        warnPoLineQuota(docNo, rowNo, materialNo, num(line, qtyKey), srcPo, srcSeq, refs, poQuotaNotes);
                        e.put("src_seq", srcSeq);
                        String entryId = refs.entryIdBySeq().get(srcSeq);
                        if (entryId != null) e.put("src_entry_id", entryId);
                        PoLineInfo info = refs.infoBySeq().get(srcSeq);
                        if (info != null) poQuotaSummary.add(quotaText(docNo, rowNo, materialNo, srcPo, srcSeq, info));
                    }
                }
            }

            // 销售出库单挂来源**销售订单**(2026-10-15 用户口径):与上面采购支同构。
            // 行级 src_bill_no 写销售订单号(同单全部行带同一订单号)、src_seq 写该行对应的销售订单行号
            // (bl_sale_out.源单行号,面板标签「销售订单行号」,自销售订单生单/选单时带入)。
            if (linkSaleSrc) {
                e.put("src_bill_no", soNo);
                e.put("src_bill_type_id", SO_BILL_TYPE);
                e.put("src_bill_type_number", SO_BILL_TYPE);
                e.put("src_bill_type_name", SO_BILL_TYPE_NAME);
                e.put("src_inter_id", soRefs.billId());
                Integer srcSeq = intOf(lineColumn(line, "源单行号", "销售订单行号"));
                if (srcSeq == null) {
                    log.warn("销售出库单[{}]第{}行无销售订单行号:该行不带 src_seq(金蝶侧按订单号挂单,不定位到具体行)", docNo, rowNo);
                } else if (srcSeq == 0) {
                    // 【2026-12-04 赠品】行号 0 = 金蝶赠品行(正式库 bl_sale_out 实测 32 行,与 shipNote.isGiftLine 同源)
                    //   —— 赠品不挂订单分录,这里显式不带 src_seq;旧写法会走下面"分录里不存在"的 warn,
                    //   日志看着像数据有问题,其实是对的。
                    log.info("销售出库单[{}]第{}行是赠品(销售订单行号 0):该行不带 src_seq/src_entry_id", docNo, rowNo);
                } else {
                    String entryId = soRefs.entryIdBySeq().get(srcSeq);
                    if (entryId == null) {
                        log.warn("销售出库单[{}]第{}行 销售订单行号[{}] 在销售订单[{}]分录中不存在:该行不带 src_seq/src_entry_id",
                                docNo, rowNo, srcSeq, soNo);
                    } else {
                        e.put("src_seq", srcSeq);
                        e.put("src_entry_id", entryId);
                    }
                }
            }
        }

        // ★ 0 价行(赠品)必须显式 ignore_warn=true(2026-12-09 实锤根因):
        //   金蝶官方字段说明(采购入库单保存 /v2/scm/pur_inbound,同族 pur_ret / sal_out_bound / sal_in_bound):
        //     ignore_warn  boolean  "忽略操作确认提示,当price不传或等于0时ignorewarn需要为true"
        //     (销售出库那份写得更白:「是否忽略告警信息(如:单价为0)保存,true:忽略,默认false」)
        //   ⇒ 只发 is_free=1 是不够的:接口照样回 errcode=0、单号照给,**但 0 价那条分录不落库**。
        //   现场实例 PI-2026-12-0134:MES 2 行(550 有价 + 赠品 3 零价),金蝶 CGRK-20261209-04019 只有
        //   1 行 550、总金额 1265,赠品凭空消失,MES 却显示已转ERP;同族旧单(金蝶界面里手工确认过提示的)
        //   CGRK-20260912-03190 里 0 价 is_free=true 行是在的 ⇒ 说明 金蝶 存得下,只是 API 这条要 ignore_warn。
        //   取证:tools/archive/_pi-gift-erp-20261209/。
        if (hasZeroPriceLine && ignoreWarnCapable) {
            body.put("ignore_warn", true);
            log.info("{}[{}]含 0 价行(赠品):本次推送带 ignore_warn=true,否则金蝶会静默吞掉该分录", docLabel, docNo);
        }

        // ★★ 2026-12-09 真凶(第二轮实推定案):**一张单里同时有「挂完整源单的行」和「不挂源单的行」时,
        //   金蝶会按源单下推重建分录 ⇒ 不挂源单那条(赠品)直接被丢掉**,接口照样 errcode=0、单号照给。
        //   ignore_warn 只管"0 价操作确认",管不了这件事(实测:A 不挂源单→2 行都在;B 首行挂源单→只剩 1 行;
        //   把两者顺序对调也一样丢)。现场 PI-2026-12-0134 的赠品行就是这么没的。
        //   解法(已实推验证):**分两段推** —— 先建草稿(只带挂源单的行),再用 `id` update 把不挂源单的行补进去;
        //   update 不走下推校验,补进来的赠品行落在 src_seq=0(既不占订单已入库、也不会被丢)。
        //   取证:tools/archive/_pi-gift-erp-20261209/README.md(U1/U2 段)。
        boolean anySrcRow = false, anyFreeRow = false;
        for (JsonNode en : entities) {
            if (en.hasNonNull("src_bill_type_id")) anySrcRow = true;
            else anyFreeRow = true;
        }
        boolean needAppendPass = anySrcRow && anyFreeRow;
        List<ObjectNode> appendRows = new ArrayList<>();
        if (needAppendPass) {
            ArrayNode keep = json.createArrayNode();
            for (JsonNode en : entities) {
                if (en.hasNonNull("src_bill_type_id")) keep.add(en);
                else appendRows.add((ObjectNode) en);
            }
            body.set("material_entity", keep);
            log.info("{}[{}]本单既有挂源单的行、也有不挂源单的行:先只推挂源单的 {} 行,"
                            + "建好单再用 update 补进 {} 行(金蝶下推会丢弃不挂源单的行)",
                    docLabel, docNo, keep.size(), appendRows.size());
        }

        // ⑤ 推送(纯 Java HTTP)
        long tPrepared = System.currentTimeMillis();
        String apiPath = isOrder ? "/jdy/v2/scm/pur_order"
                : isPur ? "/jdy/v2/scm/pur_inbound"
                : isMatOut ? "/jdy/v2/scm/inv_pick"   // 生产领料单 → 金蝶「生产领料单」
                : isFinIn ? "/jdy/v2/scm/inv_product" // 产品入库单 → 金蝶「产品入库单」
                : isOtherIn ? "/jdy/v2/scm/inv_other_in"   // 其他入库单 → 金蝶「其他入库单」
                : isOtherOut ? "/jdy/v2/scm/inv_other_out" // 其他出库单 → 金蝶「其他出库单」
                : isQcReturn ? "/jdy/v2/scm/pur_ret"       // 暂收退料单 → 金蝶「采购退货单」(单据类型 pur_bill_outbound)
                : isSaleRet ? "/jdy/v2/scm/sal_in_bound"   // 销售退货单 → 金蝶「销售退货单」
                : isPickRet ? "/jdy/v2/scm/inv_pick_ret"   // 生产退料单 → 金蝶「生产退料单」
                : "/jdy/v2/scm/sal_out_bound";
        JsonNode res = postJson(apiPath, body);
        long tPushed = System.currentTimeMillis();
        if (res.path("errcode").asInt(-1) != 0) {
            String err = res.path("description_cn").asText(res.path("description").asText(res.toString()));
            // 2026-11-28:金蝶这句原文(「部分数据已经构建了关联关系」「不允许超量入库」「商品分录已关闭」)
            // 现场读不懂、也不知道卡哪一行 —— 统一翻译成"哪一行 / 金蝶那边多少 / 该怎么办"。
            throw new RuntimeException(erpHumanHint(err, poQuotaSummary, poQuotaNotes));
        }
        String erpBillNo = "";
        String erpBillId = "";
        JsonNode map = res.path("data").path("id_number_map");
        if (map.isObject()) {
            // id_number_map = {金蝶单据id: 金蝶单号} —— 键是 id,推送后核对分录要用它
            Iterator<Map.Entry<String, JsonNode>> it = map.fields();
            if (it.hasNext()) {
                Map.Entry<String, JsonNode> first = it.next();
                erpBillId = first.getKey();
                erpBillNo = first.getValue().asText("");
            }
        }
        if (erpBillNo.isBlank()) throw new RuntimeException("金蝶未返回单号");

        // ⑤a 第二段:把不挂源单的行(赠品)用 update 补进刚建好的草稿(见上方 needAppendPass 那段说明)
        String appendWarn = "";
        if (needAppendPass && !appendRows.isEmpty()) {
            appendWarn = appendRowsViaUpdate(apiPath, body, erpBillId, erpBillNo, appendRows, docLabel, docNo);
        }

        // ⑤b 推送后核对分录数(2026-12-09):只对本单**含 0 价行**的情况查一次详情,平时零开销。
        //     金蝶的"操作确认"吞行是**静默的**(errcode=0、单号照给),不核对就永远发现不了。
        String entryLostWarn = "";
        if (hasZeroPriceLine && ignoreWarnCapable) {
            entryLostWarn = verifyPushedEntries(panelCode, docNo, erpBillId, erpBillNo, rowNo);
        }

        // ⑥ 回写 MES(是否已转ERP=是 + 金蝶生成的ERP单号 + 操作人 + 时间)
        String now = LocalDateTime.now().format(FMT);
        jdbc.update("UPDATE " + headTable + " SET 是否已转ERP = N'是', ERP单号 = ?, 转ERP操作人 = ?, 转ERP时间 = ? WHERE 单据编号 = ?",
                erpBillNo, operator, now, docNo);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("是否已转ERP", "是");
        out.put("ERP单号", erpBillNo);
        out.put("转ERP操作人", operator);
        out.put("转ERP时间", now);
        String extraWarn = "";
        if (!poDerivedNotes.isEmpty()) {
            extraWarn += "；提示:" + String.join("；", poDerivedNotes);
        }
        if (!poQuotaNotes.isEmpty()) {
            extraWarn += "；注意(超收风险):" + String.join("；", poQuotaNotes);
        }
        out.put("message", "已成功转入金蝶ERP，ERP单号: " + erpBillNo + "（请在金蝶界面审核）"
                + linkWarning + soLinkWarning + qcReturnWhWarn + extraWarn + appendWarn + entryLostWarn);
        if (!entryLostWarn.isEmpty()) out.put("分录缺失", entryLostWarn);
        if (!appendWarn.isEmpty()) out.put("补行失败", appendWarn);
        // 耗时留痕(2026-11-12「转ERP 反应好慢」):拆成"准备(档案/源单解析)"与"金蝶保存"两段,
        // 下次再报慢,直接看日志就知道是本地缓存冷启动还是金蝶侧慢,不用再猜。
        log.info("转ERP[{}] 完成:总 {}ms(准备 {}ms,金蝶保存 {}ms)", docNo,
                System.currentTimeMillis() - tBegin, tPrepared - tBegin, tPushed - tPrepared);
        return out;
    }

    // ══════════ 第二段推送:给已建好的金蝶单补「不挂源单的行」══════════

    /** 补行失败时拼进返回 message 的现场提示(占位:金蝶单号 / 失败原因) */
    private static final String APPEND_FAIL_NOTE =
            "；⚠ 金蝶单 %s 已建好,但「不挂源单的行」(赠品)补进去失败:%s —— 请到金蝶核对该单是否缺行";

    /**
     * 把**不挂源单的行**(赠品行)补进刚建好的金蝶单。
     *
     * <p>为什么不能一次推完(2026-12-09 实推定案,见 {@code tools/archive/_pi-gift-erp-20261209/README.md}):
     * 金蝶保存接口只要看到某行带完整 src 组(单据类型 + src_inter_id + src_entry_id),就会**按源单下推重建
     * 分录**,把没挂源单的行整条丢掉 —— 无论它排在第几行、是不是 is_free。而带 `id` 的 update 走的是普通
     * 更新路径,**不触发下推重建**,补进去的赠品行落在 {@code src_seq=0}(不占订单已入库,正是要的效果)。
     *
     * <p>做法:先按 seq 取回报文里已建分录的 entry id,把原分录(带 id、字段原样)整份回传,
     * 后面追加不挂源单的行。任何一步失败都**不抛异常**(金蝶那张单已经建了,抛出去会让现场以为没转成、
     * 再点一次就变成两张),只 warn + 返回提示拼进 message。
     *
     * @return 失败提示(成功返回空串)
     */
    private String appendRowsViaUpdate(String apiPath, ObjectNode body, String billId, String billNo,
                                       List<ObjectNode> appendRows, String docLabel, String docNo) {
        try {
            Map<String, String> dp = new TreeMap<>();
            dp.put("id", billId);
            JsonNode entries = kingdeeGet(apiPath + "_detail", dp).path("material_entity");
            Map<Integer, String> idBySeq = new HashMap<>();
            int maxSeq = 0;
            if (entries.isArray()) {
                for (JsonNode e : entries) {
                    int seq = e.path("seq").asInt(-1);
                    String eid = e.path("id").asText("");
                    if (seq > 0 && !eid.isEmpty()) {
                        idBySeq.put(seq, eid);
                        maxSeq = Math.max(maxSeq, seq);
                    }
                }
            }
            if (idBySeq.isEmpty()) {
                log.warn("{}[{}] 补赠品行:回读金蝶单 {} 没有返回分录 id,本次未补(请到金蝶手工加赠品行)",
                        docLabel, docNo, billNo);
                return String.format(APPEND_FAIL_NOTE, billNo, "金蝶详情接口没有返回分录 id");
            }
            ObjectNode upd = body.deepCopy();
            upd.put("id", billId);
            ArrayNode arr = json.createArrayNode();
            int seq = 0;
            for (JsonNode en : upd.withArray("material_entity")) {
                seq++;
                ObjectNode copy = ((ObjectNode) en).deepCopy();
                String eid = idBySeq.get(seq);
                if (eid != null) copy.put("id", eid);   // 原分录必须带 id,否则会被当成"新增"
                arr.add(copy);
            }
            for (ObjectNode extra : appendRows) {
                extra.put("seq", ++seq);                 // 行号接在后面(金蝶 update 允许新增行)
                arr.add(extra.deepCopy());
            }
            upd.set("material_entity", arr);
            JsonNode res2 = postJson(apiPath, upd);
            if (res2.path("errcode").asInt(-1) != 0) {
                String err = res2.path("description_cn").asText(res2.path("description").asText(res2.toString()));
                log.warn("{}[{}] 补赠品行失败:{} (金蝶单 {})", docLabel, docNo, err, billNo);
                return String.format(APPEND_FAIL_NOTE, billNo, err);
            }
            log.info("{}[{}] 已用 update 把 {} 行不挂源单的行(赠品)补进金蝶单 {}",
                    docLabel, docNo, appendRows.size(), billNo);
            return "";
        } catch (Exception e) {
            log.warn("{}[{}] 补赠品行异常({}) :金蝶单 {} 已建好但可能缺行,请到金蝶核对",
                    docLabel, docNo, e.getMessage(), billNo);
            return String.format(APPEND_FAIL_NOTE, billNo, e.getMessage());
        }
    }

    // ══════════ 推送后核对(2026-12-09:0 价赠品行被金蝶静默吞行)══════════

    /** 金蝶实际分录少于本单时的现场提示(占位:实际行数 / 本单行数 / 金蝶单号) */
    private static final String ENTRY_LOST_NOTE =
            "；⚠ 金蝶该单实际分录 %d 行 < 本单 %d 行:少的那行没有存进金蝶(最常见原因 = 单价为 0 的行需要"
                    + "「忽略操作确认」,接口照样回成功),请打开金蝶 %s 核对并手工补行后再审核";

    /**
     * 推送后核对:金蝶那张单**实际落了几条分录**,与本单推送行数是否一致。
     *
     * <p>为什么必须有(2026-12-09 现场事故 PI-2026-12-0134):金蝶对 {@code price=0} 的分录会先起
     * 「操作确认提示」;保存接口不带 {@code ignore_warn=true} 时它**不报错、单号照给、那一条分录却不落库**
     * ⇒ MES 显示"已转ERP",金蝶只有付款行(550),赠品 3 支凭空消失,对账时才发现。
     * 上面已按官方字段说明补了 {@code ignore_warn};这里再做一次**结果核对**,把"吞行"从静默变成明示。
     *
     * <p>只对 4 个带 {@code is_free} 的单据族(采购入库/暂收退料/销售退货/销售出库)且本单含 0 价行时调用,
     * 平时不增加任何请求;核对失败(网络/接口变更)**绝不影响**转ERP 结论,只留 warn。
     *
     * @param expected 本单推送的分录行数(= 明细行数)
     * @return 分录少了时的现场提示(直接拼进返回 message);核对通过返回空串
     */
    private String verifyPushedEntries(String panelCode, String docNo, String billId, String billNo, int expected) {
        if (billId == null || billId.isBlank() || expected <= 0) return "";
        String detailPath = "PURCHASE_IN".equals(panelCode) ? "/jdy/v2/scm/pur_inbound_detail"
                : "QC_RETURN".equals(panelCode) ? "/jdy/v2/scm/pur_ret_detail"
                : "SALE_IN".equals(panelCode) ? "/jdy/v2/scm/sal_in_bound_detail"
                : "SALE_OUT".equals(panelCode) ? "/jdy/v2/scm/sal_out_bound_detail"
                : "";
        if (detailPath.isEmpty()) return "";
        try {
            Map<String, String> dp = new TreeMap<>();
            dp.put("id", billId);
            JsonNode entries = kingdeeGet(detailPath, dp).path("material_entity");
            if (!entries.isArray()) {
                log.warn("单据[{}] 推送后核对:金蝶详情接口未返回 material_entity,跳过核对(ERP {})", docNo, billNo);
                return "";
            }
            int actual = entries.size();
            if (actual < expected) {
                log.warn("单据[{}] 推送后核对:金蝶实际分录 {} 行 < 本单 {} 行 —— 少的分录没进金蝶"
                        + "(0 价行需 ignore_warn),ERP单号 {}", docNo, actual, expected, billNo);
                return String.format(ENTRY_LOST_NOTE, actual, expected, billNo);
            }
            log.info("单据[{}] 推送后核对:金蝶分录 {} 行,与本单一致(ERP {})", docNo, actual, billNo);
        } catch (Exception e) {
            log.warn("单据[{}] 推送后核对分录数失败({}):不影响转ERP 结论,请到金蝶界面核对 ERP单号 {}",
                    docNo, e.getMessage(), billNo);
        }
        return "";
    }

    // ══════════ 计量单位解析(按当前账套动态拉取) ══════════

    private static final String UNIT_LIST_PATH = "/jdy/v2/bd/measure_unit";
    private static final String PO_LIST_PATH = "/jdy/v2/scm/pur_order";
    private static final String PO_DETAIL_PATH = "/jdy/v2/scm/pur_order_detail";

    /**
     * 采购订单**行**在金蝶侧的完成度(2026-11-28 转ERP 预检用)。
     *
     * <p>为什么要有:金蝶对「已入库满/已关闭」的采购订单分录**不允许再构建关联关系**,报的是
     * {@code 部分数据已经构建了关联关系，无法再构建关联关系。} —— 现场只看到这句原文,既不知道
     * 卡在哪一行,也不知道该减量还是该去金蝶加量(2026-11-07 / 11-11 / 11-24 三次同根事故)。
     * 出处 {@code tools/archive/_erp-link-full-20261124/README.md}。
     *
     * @param materialNo 金蝶订单行物料编码(在 MES 物料编码体系内一致,用于校验/推导挂哪一行)
     * @param qty        订单数量
     * @param inQty      已入库数量({@code in_qty};接口没给 → null)
     * @param unOutQty   未入库数量({@code un_out_qty};接口没给 → null)
     * @param closeState 行关闭状态({@code close_state}:C=全部入库 等)
     * @param ioStatus   行入库状态({@code entry_realio_status}:A/C/Z…)
     */
    private record PoLineInfo(String materialNo, double qty, Double inQty, Double unOutQty,
                              String closeState, String ioStatus) {}

    /**
     * 采购订单金蝶内部引用(src_inter_id=单据id;src_entry_id=按分录 seq 查分录id)+ 行级完成度。
     *
     * @param infoBySeq      分录序号 → 完成度(预检/报错翻译用)
     * @param seqsByMaterial 物料编码 → 该订单里所有分录序号(行上没有「采购订单行号」时按物料**唯一**推导)
     */
    private record PoRefs(String billId, Map<Integer, String> entryIdBySeq,
                          Map<Integer, PoLineInfo> infoBySeq, Map<String, List<Integer>> seqsByMaterial) {}

    /**
     * 转ERP 前置守卫(2026-11-16「金蝶在册核对」配套):**来源采购/销售订单在金蝶已删除或已作废 ⇒ 拒绝转ERP**。
     *
     * <p>为什么要有:在册核对(deploy/sync-presence.mjs)会把"金蝶侧已删除/已作废"的订单写成
     * {@code yj_doc_status.erp_close_state='D'/'Z'}(界面状态「金蝶已删除 / 金蝶已作废」)。而采购入库单
     * 转ERP 一定要带金蝶源单(`src_bill_no` + `src_seq`,见 {@link #resolvePoRefs} 那段血泪注释):
     * 金蝶侧那张订单没了 ⇒ 推送必然被金蝶拒(实测口径「单据X的源单''已被删除」),现场看不懂也修不了。
     * 这里提前拦下并**说清怎么办**,避免把金蝶原始报错抛给用户。
     *
     * <p>口径:
     * <ul>
     *   <li>取来源单号:采购入库/暂收退料 → 表头「采购订单号」(合单时是"订单1、订单2"串)+ 行级
     *       「源单编号」/「采购单号」;销售出库/销售退货 → 表头「销售订单号」;</li>
     *   <li>只拦 `D`(金蝶已删除)/`Z`(已作废、已反审核),其它状态一律放行(状态机该拦的自有别的闸门);</li>
     *   <li>**守卫自身出错绝不阻断转ERP**(源单号口径在变、别的账套列可能不同):查不出来只记 warn。</li>
     * </ul>
     */
    private void assertSourceAlive(String panelCode, String docNo, Map<String, Object> head,
                                   List<Map<String, Object>> lines) {
        String srcPanel, what;
        java.util.LinkedHashSet<String> want = new java.util.LinkedHashSet<>();
        if ("PURCHASE_IN".equals(panelCode) || "QC_RETURN".equals(panelCode)) {
            srcPanel = "PU_ORDER";
            what = "采购订单";
            addDocNos(want, str(head.get("采购订单号")));
            for (Map<String, Object> l : lines) {
                addDocNos(want, str(l.get("源单编号")));   // 采购入库行:金蝶源单号(采购订单号)
                addDocNos(want, str(l.get("采购单号")));   // 暂收退料行:采购订单号
            }
        } else if ("SALE_OUT".equals(panelCode) || "SALE_IN".equals(panelCode)) {
            srcPanel = "SO_ORDER";
            what = "销售订单";
            addDocNos(want, str(head.get("销售订单号")));
        } else {
            return;   // 其它转ERP 面板没有"来源订单"这一说
        }
        if (want.isEmpty()) return;
        try {
            String in = String.join(",", want.stream().map((x) -> "?").toList());
            Object[] args = new Object[want.size() + 1];
            args[0] = srcPanel;
            int i = 1;
            for (String w : want) args[i++] = w;
            List<Map<String, Object>> dead = jdbc.queryForList(
                    "SELECT doc_no, erp_close_state FROM yj_doc_status"
                            + " WHERE panel_code = ? AND doc_no IN (" + in + ")"
                            + " AND ISNULL(erp_close_state, N'') IN (N'D', N'Z')", args);
            if (dead.isEmpty()) return;
            StringBuilder sb = new StringBuilder();
            for (Map<String, Object> d : dead) {
                if (sb.length() > 0) sb.append("、");
                sb.append(str(d.get("doc_no")))
                        .append("D".equals(str(d.get("erp_close_state"))) ? "(金蝶已删除)" : "(金蝶已作废)");
            }
            log.warn("转ERP[{}] 被拦:来源{}{} 在 MES 里标着金蝶已删除/已作废", docNo, what, sb);
            throw new IllegalStateException("来源" + what + " " + sb + " 在金蝶侧已失效,本单不能转ERP:"
                    + "请先在金蝶恢复该" + what + "(或用另一张有效订单重新生成入库单)后再转;"
                    + "若金蝶那边其实还在,刷新列表等下一轮同步(≤5 分钟)后重试");
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            log.warn("转ERP[{}] 来源{}在册校验跳过(不影响本次推送):{}", docNo, what, e.getMessage());
        }
    }

    /** 把"订单1、订单2"/"订单1,订单2"/带空白的串拆成单号集合(addDocNos 与 assertSourceAlive 配套) */
    private static void addDocNos(java.util.Set<String> out, String raw) {
        if (raw == null || raw.isBlank()) return;
        for (String p : raw.split("[、,，;；/\\s]+")) {
            String t = p.trim();
            // 表头「销售订单号」在多单合并后带省略号(如 `A-1…`,见 deploy/sync-core.mjs saleOutOrderNo):
            // 省略号不是单号的一部分,去掉后再做在册校验(首个订单本身仍要校验死活)。
            while (t.endsWith("…")) t = t.substring(0, t.length() - 1).trim();
            if (t.endsWith("...")) t = t.substring(0, t.length() - 3).trim();
            if (!t.isEmpty()) out.add(t);
        }
    }

    /** 采购订单引用缓存(单号→引用;转ERP 为低频操作,进程内缓存即可;失败不缓存以便重试) */
    private final Map<String, PoRefs> poRefsCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** 行级订单解析结果:金蝶侧**真实**单号(可能是 MES 号回写后的 ERP单号)+ 引用 */
    private record PoLineRef(String billNo, PoRefs refs) {}

    /** 行级解析缓存(合单生单后一张入库单可跨多张采购订单,逐行解析;同号只解析一次) */
    private final Map<String, PoLineRef> poLineRefCache = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * **行级**采购订单解析(2026-11-13 合单生单):先按 MES 单号解析,解析不到再按该单的 ERP单号 兜底
     * (直推过金蝶的订单,金蝶侧号已被回写到 bd_pu_order.ERP单号)。返回的 {@code billNo} 是**金蝶侧真实号**
     * —— src_bill_no 必须写它才挂得上;两者都解析不到返回 null(该行不挂源单,不阻塞整单)。
     */
    private PoLineRef resolveLinePoRef(String poNo) {
        if (poNo == null || poNo.isBlank()) return null;
        PoRefs refs = resolvePoRefs(poNo);
        if (refs != null) return new PoLineRef(poNo, refs);
        String erpNo = mesOrderErpNo(poNo);
        if (!erpNo.isEmpty()) {
            PoRefs byErp = resolvePoRefs(erpNo);
            if (byErp != null) return new PoLineRef(erpNo, byErp);
        }
        return null;
    }

    /**
     * 按采购订单号向金蝶解析 订单单据id + 各分录id(推送 src_inter_id/src_entry_id 用)。
     * 列表接口支持 bill_no 精确过滤(实测:pur_order?bill_no=YJ-20260916-02 返回单条),
     * 详情接口 material_entity[].{seq,id} 即 分录序号→分录id。
     * 解析不到(如订单在金蝶不存在/网络异常)返回 null:调用方只推 src_bill_no/type/seq,不阻塞转ERP。
     */
    private PoRefs resolvePoRefs(String poNo) {
        if (poNo == null || poNo.isBlank()) return null;
        PoRefs cached = poRefsCache.get(poNo);
        if (cached != null) return cached;
        try {
            Map<String, String> lp = new TreeMap<>();
            lp.put("page", "1"); lp.put("page_size", "10"); lp.put("bill_no", poNo);
            JsonNode rows = kingdeeGet(PO_LIST_PATH, lp).path("rows");
            String billId = "";
            if (rows.isArray()) {
                for (JsonNode r : rows) {
                    if (poNo.equals(r.path("bill_no").asText(""))) { billId = r.path("id").asText(""); break; }
                }
            }
            if (billId.isEmpty()) {
                log.warn("金蝶账套内未找到采购订单[{}]:本次转ERP 只推 src_bill_no/src_bill_type_*/src_seq,不带 src_inter_id/src_entry_id", poNo);
                return null;
            }
            Map<String, String> dp = new TreeMap<>();
            dp.put("id", billId);
            JsonNode entries = kingdeeGet(PO_DETAIL_PATH, dp).path("material_entity");
            Map<Integer, String> bySeq = new HashMap<>();
            Map<Integer, PoLineInfo> infoBySeq = new HashMap<>();
            Map<String, List<Integer>> seqsByMaterial = new HashMap<>();
            if (entries.isArray()) {
                for (JsonNode e : entries) {
                    int seq = e.path("seq").asInt(-1);
                    String eid = e.path("id").asText("");
                    if (seq <= 0) continue;
                    if (!eid.isEmpty()) bySeq.put(seq, eid);
                    String mat = e.path("material_number").asText("");
                    infoBySeq.put(seq, new PoLineInfo(mat, e.path("qty").asDouble(0),
                            decimalOrNull(e.path("in_qty")), decimalOrNull(e.path("un_out_qty")),
                            e.path("close_state").asText(""), e.path("entry_realio_status").asText("")));
                    if (!mat.isEmpty()) {
                        seqsByMaterial.computeIfAbsent(mat, k -> new ArrayList<>()).add(seq);
                    }
                }
            }
            PoRefs out = new PoRefs(billId, bySeq, infoBySeq, seqsByMaterial);
            poRefsCache.put(poNo, out);
            log.info("金蝶采购订单[{}] 源单引用已解析:单据id={} 分录 {} 条", poNo, billId, bySeq.size());
            return out;
        } catch (Exception e) {
            log.warn("解析金蝶采购订单[{}]内部id 失败({}):本次转ERP 不带 src_inter_id/src_entry_id,其余字段照推",
                    poNo, e.getMessage());
            return null;
        }
    }

    /** 金蝶数值键 → Double;缺键/空串/null 一律 null(预检据此"拿不到就不判断") */
    private static Double decimalOrNull(JsonNode n) {
        if (n == null || n.isMissingNode() || n.isNull()) return null;
        if (n.isNumber()) return n.asDouble();
        String s = n.asText("").trim();
        if (s.isEmpty()) return null;
        try { return Double.parseDouble(s); } catch (NumberFormatException e) { return null; }
    }

    /** 数量显示(去尾零):2000.0 → 2000,10.5 → 10.5 */
    private static String fmtNum(double d) {
        return java.math.BigDecimal.valueOf(d).stripTrailingZeros().toPlainString();
    }

    /**
     * 定位本行应该挂金蝶采购订单的**哪一条分录**(2026-11-28)。
     *
     * <p>顺序:
     * <ol>
     *   <li><b>行上的「采购订单行号」</b>(物理列 源单行号;订单→暂收→检验→入库 逐站带下来)——
     *       但必须与金蝶这一分录的物料对得上,否则说明 MES 的号与金蝶的 seq 并非同一口径
     *       (手工新建的订单行「行号」可能为空或被改过),此时退化到第 2 步而不是硬挂错行;</li>
     *   <li><b>按物料唯一匹配</b>:一张采购订单里同一物料通常只有一行,能唯一命中就挂它
     *       —— 这条路解决了"历史单据行上没有行号 ⇒ 一直不带 src_seq ⇒ 金蝶按物料自己乱匹配";</li>
     *   <li>都定位不到 → 返回 null(不带 src_seq,行由金蝶按物料匹配,与旧行为一致,不阻断转ERP)。</li>
     * </ol>
     * <p>⚠ 绝不因为定位不到而阻断转ERP:本方法只决定"挂得多准",不决定"能不能推"。
     */
    private Integer resolveSrcSeq(PoRefs refs, Map<String, Object> line, String materialNo,
                                 String docNo, int rowNo, String srcPo, List<String> derivedNotes) {
        Integer declared = intOf(lineColumn(line, "源单行号", "采购订单行号"));
        if (declared != null) {
            PoLineInfo info = refs.infoBySeq().get(declared);
            if (info == null) {
                log.warn("采购入库单[{}]第{}行 采购订单行号[{}] 在采购订单[{}]分录中不存在:改为按物料匹配",
                        docNo, rowNo, declared, srcPo);
            } else if (info.materialNo().isEmpty() || info.materialNo().equals(materialNo)) {
                return declared;
            } else {
                log.warn("采购入库单[{}]第{}行 采购订单行号[{}] 在金蝶订单[{}]上是物料[{}],与本行物料[{}]不符"
                                + "(MES 行号与金蝶分区序号不同源):改为按物料匹配",
                        docNo, rowNo, declared, srcPo, info.materialNo(), materialNo);
            }
        }
        List<Integer> cands = refs.seqsByMaterial().get(materialNo);
        if (cands != null && cands.size() == 1) {
            int seq = cands.get(0);
            if (declared == null || declared != seq) {
                derivedNotes.add("第" + rowNo + "行行上没有可用的采购订单行号,已按物料[" + materialNo
                        + "]自动定位到采购订单[" + srcPo + "]第" + seq + "行");
                log.info("采购入库单[{}]第{}行按物料[{}]自动定位采购订单[{}]第{}行", docNo, rowNo, materialNo, srcPo, seq);
            }
            return seq;
        }
        if (cands != null && cands.size() > 1) {
            log.warn("采购入库单[{}]第{}行 采购订单[{}]里有 {} 行都是物料[{}],无法唯一确定挂哪一行:该行不带 src_seq",
                    docNo, rowNo, srcPo, cands.size(), materialNo);
        }
        return null;
    }

    /**
     * 转ERP 预检:目标采购订单分录在金蝶还有没有可关联量(2026-11-28)。
     *
     * <p>只**预警不拦** —— 这是刻意的:金蝶允许超送(实测同一账套里 2000 的订单行被收到 2265),
     * 而「已经构建了关联关系」只在已经超收/行已关闭时才出现;到底哪一档会被拒,**由金蝶判定**。
     * MES 若按"未入库≤0 就拒绝",会把金蝶本来肯收的单据自己焊死
     * (同一个坑 2026-11-26 在库存冲回守卫上踩过:见 AGENTS §2.4)。
     * ⇒ 预检结论拼进返回消息(成功/失败都带),失败时再由 {@link #erpHumanHint} 翻译金蝶原文。
     *
     * <p>拿不到金蝶数量族(旧账套/接口变更)时什么都不做,绝不影响推送。
     */
    private void warnPoLineQuota(String docNo, int rowNo, String materialNo, double pushQty,
                                 String srcPo, int srcSeq, PoRefs refs, List<String> quotaNotes) {
        PoLineInfo info = refs.infoBySeq().get(srcSeq);
        if (info == null || info.unOutQty() == null) return;
        double un = info.unOutQty();
        String where = "第" + rowNo + "行 " + materialNo + " 挂的采购订单[" + srcPo + "]第" + srcSeq + "行";
        String line = "已入库 " + fmtNum(info.inQty() == null ? info.qty() - un : info.inQty())
                + "/订单量 " + fmtNum(info.qty()) + "(未入库 " + fmtNum(un) + ")";
        if (un <= 1e-6) {
            // 2026-11-28 晚 口径澄清(客户:「金蝶那边是设置允许超额入库的」):
            //   真实账套**允许关联超额入库** —— 实测 YJ-20260924-04 第6行(订单 1000)被 4 张
            //   **带 src_seq 的**入库单合计收到 1125/1000;同一账套另有多行 2265/2000、41488/40000。
            //   所以「实收 > 未入库」本身不是卡点;真正卡死的是
            //   **该分录已入库满/已关闭 ⇒ 关联关系已构建完**(金蝶措辞:已经构建了关联关系 / 单据已关闭,不允许下推)。
            quotaNotes.add(where + "在金蝶" + line + (info.closeState().isEmpty() ? "" : "(行关闭 " + info.closeState() + ")")
                    + " —— **该分录已入库满/已关闭,关联关系已经构建完**,再挂会被金蝶整单拒"
                    + "(原文:已经构建了关联关系 / 单据已关闭,不允许下推);要挂必须先在金蝶给该订单加量或加行");
            log.warn("采购入库单[{}]第{}行 挂的采购订单[{}]第{}行已入库满(未入库 {}),本次要收 {},推送会被金蝶拒",
                    docNo, rowNo, srcPo, srcSeq, fmtNum(un), fmtNum(pushQty));
        } else if (pushQty > un + 1e-6) {
            quotaNotes.add(where + "金蝶未入库仅 " + fmtNum(un) + ",本次收 " + fmtNum(pushQty)
                    + "(超出 " + fmtNum(pushQty - un) + ") —— 本账套开了「允许超额入库」时可以过"
                    + "(真实账套实测有 1125/1000 的关联入库),未开则报「不允许超额入库」");
            log.info("采购入库单[{}]第{}行 超出金蝶未入库量(未入库 {},本次 {}),按账套的超额入库设置决定能否通过",
                    docNo, rowNo, fmtNum(un), fmtNum(pushQty));
        }
    }

    /** 一行金蝶订单完成度摘要(拼进报错/成功提示) */
    private static String quotaText(String docNo, int rowNo, String materialNo,
                                    String srcPo, int srcSeq, PoLineInfo info) {
        StringBuilder sb = new StringBuilder();
        sb.append("第").append(rowNo).append("行 ").append(materialNo)
                .append(" → 采购订单[").append(srcPo).append("]第").append(srcSeq).append("行:订单量 ")
                .append(fmtNum(info.qty()));
        if (info.inQty() != null) sb.append(" / 已入库 ").append(fmtNum(info.inQty()));
        if (info.unOutQty() != null) sb.append(" / 未入库 ").append(fmtNum(info.unOutQty()));
        if (!info.closeState().isEmpty()) sb.append(" / 行关闭 ").append(info.closeState());
        if (!info.ioStatus().isEmpty()) sb.append(" / 入库状态 ").append(info.ioStatus());
        return sb.toString();
    }

    /**
     * 把金蝶的原文错误翻译成"现场能照着做"的话(2026-11-28)。
     *
     * <p>只对**已知的三句**做增强(关联关系/超量入库/分录已关闭 —— 2026-11-07、11-11、11-24 三连事故),
     * 其余原样抛,不掩盖未知错误。增强内容 = 原文 + 本次各行金蝶完成度 + 三条处置建议。
     */
    private static String erpHumanHint(String err, List<String> quotaSummary, List<String> quotaNotes) {
        StringBuilder detail = new StringBuilder();
        if (quotaSummary != null && !quotaSummary.isEmpty()) {
            detail.append("\n本次各行在金蝶的完成度:\n· ").append(String.join("\n· ", quotaSummary));
        }
        if (quotaNotes != null && !quotaNotes.isEmpty()) {
            detail.append("\n预检提示:").append(String.join("；", quotaNotes));
        }
        String d = detail.toString();
        if (err.contains("已经构建了关联关系")) {
            return "金蝶接口失败: " + err
                    + "\n含义:某条采购订单分录在金蝶已经收满(或超收/已关闭),没有可再关联的数量了。" + d
                    + "\n怎么办:①减少本单数量;②在金蝶给该采购订单加量或加行(已审核订单需先反审核),再回来重转;"
                    + "③这批货确实不该再进这张订单 ⇒ 作废本单。";
        }
        if (err.contains("不允许超量入库") || err.contains("不允许超额入库")) {
            // 金蝶的实际措辞是「[采购入库单(X),商品分录第1行]反写[采购订单(Y),商品分录第2行]:不允许超额入库」
            // ⇒ 目标账套没开「允许超额入库」时才出现(测试沙箱就是没开,实测 PI-TEST-1130 被这句拒)。
            return "金蝶接口失败: " + err
                    + "\n含义:本次实收数量超过了该采购订单行的未入库量,而**当前账套没开「允许超额入库」**。" + d
                    + "\n怎么办:把本行数量改到未入库量以内;或让金蝶管理员开启「允许超额入库」后再转"
                    + "(真实账套已开启 ⇒ 同样的单在真实账套能过、在测试沙箱会被拒)。";
        }
        if (err.contains("已关闭") || err.contains("不允许下推")) {
            // 金蝶对同一件事有三种说法:①商品分录已关闭 ②单据已关闭,不允许下推
            // ③部分数据已经构建了关联关系 —— 都指"该采购订单行已入库满/已关闭,推不进去"
            return "金蝶接口失败: " + err
                    + "\n含义:该采购订单(或其中的分录)在金蝶已关闭(通常是已入库满),不能再下推/挂单。" + d
                    + "\n怎么办:在金蝶反关闭该分录、或给订单加量/加行之后,再回 MES 重转。";
        }
        return "金蝶接口失败: " + err + d;
    }

    // ══════════ 销售订单来源引用(2026-10-15) ══════════

    /**
     * 金蝶**销售订单**的接口路径与类型常量。
     *
     * <p>⚠ <b>待沙箱实测</b>:采购侧那组是真实账套实测过的
     * ({@code /jdy/v2/scm/pur_order} + {@code pur_bill_order});销售侧这一组是**按金蝶星辰
     * SCM 接口命名规律类推**的 —— 仓库内没有销售订单 API 的留档
     * (deploy/doc-endpoints.json 只有 sal_out_bound/sal_in_bound/sal_quota 三条,
     * 本地 SO_ORDER-*.jsonl 是 MES 侧镜像、不是金蝶 API schema)。
     *
     * <p>因此本实现的**安全边界**是:解析不到订单就**不推源单组**,只按普通出库单推送并提示
     * (与采购链同一口径)。也就是说,即使下面路径/常量写错,最坏结果只是"没挂上来源单" ——
     * <b>不会把整单推错、也不会因它而转ERP 失败</b>。首次对沙箱实测后,把实测值回填到这两个常量即可。
     */
    private static final String SO_LIST_PATH = "/jdy/v2/scm/sal_order";
    private static final String SO_DETAIL_PATH = "/jdy/v2/scm/sal_order_detail";
    /** 金蝶销售订单的单据类型常量(采购侧对应 pur_bill_order) */
    private static final String SO_BILL_TYPE = "sal_bill_order";
    private static final String SO_BILL_TYPE_NAME = "销售订单";

    /** 销售订单金蝶内部引用(src_inter_id=单据id;src_entry_id=按分录 seq 查分录id) */
    private record SoRefs(String billId, Map<Integer, String> entryIdBySeq) {}

    /** 销售订单引用缓存(单号→引用;转ERP 为低频操作,进程内缓存即可;失败不缓存以便重试) */
    private final Map<String, SoRefs> soRefsCache = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * 按销售订单号向金蝶解析 订单单据id + 各分录id(推送 src_inter_id/src_entry_id 用)。
     * 结构完全对齐 {@link #resolvePoRefs(String)}:列表接口按 bill_no 精确过滤拿单据 id,
     * 详情接口 material_entity[].{seq,id} 给出 分录序号→分录id。
     * 解析不到(订单不在该账套/接口路径不符/网络异常)一律返回 null —— 调用方据此**整组不推**,
     * 只按普通出库单转,并提示用户(绝不因此阻断转ERP)。
     */
    private SoRefs resolveSoRefs(String soNo) {
        if (soNo == null || soNo.isBlank()) return null;
        SoRefs cached = soRefsCache.get(soNo);
        if (cached != null) return cached;
        try {
            Map<String, String> lp = new TreeMap<>();
            lp.put("page", "1"); lp.put("page_size", "10"); lp.put("bill_no", soNo);
            JsonNode rows = kingdeeGet(SO_LIST_PATH, lp).path("rows");
            String billId = "";
            if (rows.isArray()) {
                for (JsonNode r : rows) {
                    if (soNo.equals(r.path("bill_no").asText(""))) { billId = r.path("id").asText(""); break; }
                }
            }
            if (billId.isEmpty()) {
                log.warn("金蝶账套内未找到销售订单[{}]:本次转ERP 不挂来源单(请核对账套/订单号)", soNo);
                return null;
            }
            Map<String, String> dp = new TreeMap<>();
            dp.put("id", billId);
            JsonNode entries = kingdeeGet(SO_DETAIL_PATH, dp).path("material_entity");
            Map<Integer, String> bySeq = new HashMap<>();
            if (entries.isArray()) {
                for (JsonNode e : entries) {
                    int seq = e.path("seq").asInt(-1);
                    String eid = e.path("id").asText("");
                    if (seq > 0 && !eid.isEmpty()) bySeq.put(seq, eid);
                }
            }
            SoRefs out = new SoRefs(billId, bySeq);
            soRefsCache.put(soNo, out);
            log.info("金蝶销售订单[{}] 源单引用已解析:单据id={} 分录 {} 条", soNo, billId, bySeq.size());
            return out;
        } catch (Exception e) {
            log.warn("解析金蝶销售订单[{}]内部id 失败({}):本次转ERP 不挂来源单,其余字段照推",
                    soNo, e.getMessage());
            return null;
        }
    }

    /** 金蝶 GET(签名 + app-token,与计量单位拉取同款);返回 data 节点,errcode!=0 抛业务异常 */    private JsonNode kingdeeGet(String path, Map<String, String> params) throws Exception {
        ensureCreds();
        String[] tn = timestampNonce();
        String url = API_BASE + path + "?" + qs(params, false);
        Map<String, String> headers = baseHeaders(tn);
        headers.put("X-Api-Signature", apiSignature("GET", path, params, tn[1], tn[0]));
        headers.put("app-token", getToken());
        headers.put("X-GW-Router-Addr", domain);
        JsonNode res = http("GET", url, headers, null);
        long code = res.path("errcode").asLong(-1);
        if (code != 0) {
            throw new RuntimeException("金蝶接口失败(" + code + "): " + res.path("description").asText(res.toString()));
        }
        return res.path("data");
    }

    /**
     * 档案名称 → 编码(生产领料单推送用:生产车间→部门编码、领用人→员工编码)。
     * 档案表/列名由调用方给定(bs_dept 部门名称/部门编码、bs_emp 员工名称/员工编码);
     * 查不到或库结构不一致一律返回空串 —— 该字段是"能带就带",绝不因档案缺失阻断转ERP。
     */
    private String archiveCode(String table, String nameCol, String codeCol, String name) {
        if (name == null || name.isBlank()) return "";
        try {
            List<String> hit = jdbc.queryForList(
                    "SELECT " + codeCol + " FROM " + table + " WHERE " + nameCol + " = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, name);
            return hit.isEmpty() ? "" : String.valueOf(hit.get(0));
        } catch (Exception e) {
            log.warn("档案解析失败({}.{} = {})→{}: {}", table, nameCol, name, codeCol, e.getMessage());
            return "";
        }
    }

    /**
     * 暂收退料单的头「供应商」→ 金蝶 `supplier_number`(2026-10-19 转ERP 接入时新增)。
     *
     * <p>为什么不能照抄其他入库单的 {@link #archiveCode}：那条走 `bs_supplier`，而**两个账套都没有这张表**
     * （供应商档案是 `dm_gf`，列 `dm`/`mc`）—— 照抄会因异常被吞而恒返回空串，金蝶只会回一句
     * 「参数supplier_number不能为空」，排查起来要绕一大圈。
     *
     * <p>口径（两条账套都实测过）：
     * <ol>
     *   <li>值本身就是一个**存在的编码**（正式账套存名称、测试账套那一列里存的其实是编码 GYS00002）⇒ 直接用；</li>
     *   <li>否则按**名称**反查 `dm_gf.mc → dm`（正式账套实测按名称 100% 命中，如
     *       广东元丰化学试剂有限公司 ⇒ YJ-YFHX）；</li>
     *   <li>都查不到返回空串，由调用方拦下并给出可读提示（不静默推空）。</li>
     * </ol>
     * 表/列缺失（迁移未跑、旧血统）一律按"查不到"处理，不抛异常。
     */
    private String supplierNumberOfQcReturn(String raw) {
        String v = str(raw);
        if (v.isEmpty()) return "";
        try {
            List<String> byCode = jdbc.queryForList(
                    "SELECT TOP 1 dm FROM dm_gf WHERE dm = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, v);
            if (!byCode.isEmpty()) return str(byCode.get(0));
        } catch (Exception ignore) { /* dm_gf 不存在等:走名称兜底 */ }
        try {
            List<String> byName = jdbc.queryForList(
                    "SELECT TOP 1 dm FROM dm_gf WHERE mc = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, v);
            if (!byName.isEmpty()) return str(byName.get(0));
        } catch (Exception ignore) { /* 同上 */ }
        return "";
    }

    /**
     * 仓库**名称** → 仓库编码(`bs_wh.仓库名称 → 仓库编码`)。
     * 暂收退料单只有单头「仓库」且存名称，而金蝶行级要 `stock_number`+`stock_id` ⇒ 先换编码再按编码取 id。
     * 查不到返回空串（调用方拦下并提示），不做"猜一个默认仓"。
     */
    private String warehouseCodeByName(String name) {
        String v = str(name);
        if (v.isEmpty()) return "";
        try {
            List<String> hit = jdbc.queryForList(
                    "SELECT TOP 1 仓库编码 FROM bs_wh WHERE (仓库名称 = ? OR 仓库编码 = ?)"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, v, v);
            return hit.isEmpty() ? "" : str(hit.get(0));
        } catch (Exception e) {
            log.warn("暂收退料单仓库[{}]→编码解析失败: {}", v, e.getMessage());
            return "";
        }
    }

    /** 暂收退料单的「退货原因」兜底:行上「不良原因」去重后拼接(头列 退货原因 实测全空) */
    private String badReasonOf(List<Map<String, Object>> lines) {
        java.util.LinkedHashSet<String> set = new java.util.LinkedHashSet<>();
        for (Map<String, Object> line : lines == null ? List.<Map<String, Object>>of() : lines) {
            String r = str(line.get("不良原因"));
            if (!r.isEmpty()) set.add(r);
        }
        return String.join("；", set);
    }

    /** 宽松取整(采购订单行号列是文本:"3"/"3.0" 都能取;非数字返回 null) */    private static Integer intOf(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        if (s.isEmpty()) return null;
        try {
            return (int) Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** 数值 → 干净的十进制字符串(去尾零、不用科学计数):pur_order 接口的 qty/price/cess 按字符串收 */
    private static String plainDecimal(double d) {
        if (d == 0) return "0";
        return java.math.BigDecimal.valueOf(d).stripTrailingZeros().toPlainString();
    }

    /** MES 采购订单直推后回写的金蝶侧真实号(bd_pu_order.ERP单号);未推过返回空串 */
    private String mesOrderErpNo(String poNo) {
        if (poNo == null || poNo.isBlank()) return "";
        try {
            return jdbc.queryForObject(
                    "SELECT ISNULL(ERP单号, N'') FROM bd_pu_order WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    String.class, poNo);
        } catch (Exception e) {
            return ""; // 查不到/多行异常都按"无"处理,不影响推送主流程
        }
    }

    /**
     * 行取值:本服务的行来自 `SELECT * FROM bl_xxx`,键是**物理列名**(不是面板标签)。
     * 采购订单行号在库里的列名是 源单行号(面板标签为「采购订单行号」,见 migrate-po-chain-link.sql),
     * 故按列名优先、标签兜底取值 —— 2026-09-20 沙箱实测踩坑:只按标签取会恒 null,
     * src_seq 静默丢失(日志出现"该行不带 src_seq")。
     */
    private static Object lineColumn(Map<String, Object> line, String... names) {
        for (String n : names) {
            Object v = line.get(n);
            if (v != null && !String.valueOf(v).isBlank()) return v;
        }
        return null;
    }

    /**
     * 这一行是不是**赠品**(2026-12-04 用户口径:「有采购订单号,但是采购订单行号为 0,价格也为 0,
     * 这是和非赠品的区分」;判据与销售侧 {@code frontend/src/business/shipNote.js} 的 isGiftLine 同源)。
     *
     * <p>判据(任一成立):
     * <ul>
     *   <li>行「是否赠品」= true / 1 / 是 / y(金蝶 is_free;正式库 bl_sale_out 实测赠品行全为该值);</li>
     *   <li>行「采购订单行号」(物理列 `源单行号`)恰为 **0** **且**「单价」为 **0** —— 金蝶把赠品挂在
     *       订单第 0 分录、单价填 0,这是"有订单号但不占分录"的唯一表达。**两个条件必须同时满足**:
     *       只认行号 0 会把「手工建单行号留空/误填 0 但单价正常」的真货当赠品,只认单价 0 会把
     *       退货/样品/免单行一律吞掉。</li>
     * </ul>
     *
     * <p>⚠ 只用于"这行该不该挂金蝶源单分录"与前端拆分判定,<b>不</b>用来决定金额/成本口径
     * (赠品 0 价由行上的单价/金额列本身表达,见 AGENTS「赠品不算价格,只加入数量」)。
     */
    private boolean isGiftPurchaseLine(Map<String, Object> line) {
        String flag = str(lineColumn(line, "是否赠品")).toLowerCase(java.util.Locale.ROOT);
        if ("true".equals(flag) || "1".equals(flag) || "是".equals(flag) || "y".equals(flag)) return true;
        Integer seq = intOf(lineColumn(line, "源单行号", "采购订单行号"));
        if (seq == null || seq != 0) return false;
        Object rawPrice = lineColumn(line, "单价");
        if (rawPrice == null) return false;
        try {
            return Math.abs(Double.parseDouble(String.valueOf(rawPrice).trim())) < 1e-9;
        } catch (NumberFormatException ex) {
            return false;   // 单价不是数字(老数据/脏值)⇒ 不判赠品,维持原路径
        }
    }

    // ══════════ 档案缓存(编号→金蝶内部id)══════════
    //
    // 2026-11-12 客户报障「转ERP 反应好慢,要等很久」的实测拆解(tools/archive/_erp-speed-20261112/probe.mjs,
    // 每次调用 0.2~0.8s,真实账套 3981 个商品 ⇒ 商品档案要分 20 页):
    //   · 冷启动(进程刚起 / 缓存过期):取 token ≈ 2s + 商品 20 页 ≈ 8~16s + 仓库/职员/部门/单位 ≈ 1.5s
    //     ⇒ 第一次点转ERP 要等十几秒,用户以为没反应 → 点第二下 → 与"重复入库"直接相关;
    //   · 热缓存:只剩"源单解析(2 次 GET)+ 金蝶保存 1 次 POST",实测 1~4s,属正常。
    // 因此这里做两件事:① 各档案**互不阻塞**(不同档案并行拉,同一档案仍加锁只拉一次);
    // ② 后台线程启动后预热 + 每 3 小时刷一次,让用户第一次点击就是热的(见 warmUpArchives)。

    /** 档案缓存:缓存键 → {Map<编号,金蝶id>, 加载时刻};键 = material / unit / bd:<path> */
    private final Map<String, Object[]> idMapCache = new java.util.concurrent.ConcurrentHashMap<>();
    /** 每个缓存键一把锁:同一档案并发只拉一次,不同档案并行(原来全是 synchronized 方法,只能排队) */
    private final Map<String, java.util.concurrent.locks.ReentrantLock> idMapLocks = new java.util.concurrent.ConcurrentHashMap<>();

    /** 拉取一张档案(可能抛异常,由调用方决定是否兜底),返回 编号→金蝶id */
    @FunctionalInterface
    private interface IdMapLoader { Map<String, String> load() throws Exception; }

    @SuppressWarnings("unchecked")
    private Map<String, String> cachedIdMap(String key, String label, IdMapLoader loader) throws Exception {
        ensureCreds();
        Object[] hit = idMapCache.get(key);
        if (hit != null && System.currentTimeMillis() - (long) hit[1] < 22 * 3600_000L) {
            return (Map<String, String>) hit[0];
        }
        java.util.concurrent.locks.ReentrantLock lock =
                idMapLocks.computeIfAbsent(key, k -> new java.util.concurrent.locks.ReentrantLock());
        lock.lock();
        try {
            hit = idMapCache.get(key);
            if (hit != null && System.currentTimeMillis() - (long) hit[1] < 22 * 3600_000L) {
                return (Map<String, String>) hit[0];
            }
            Map<String, String> m = loader.load();
            idMapCache.put(key, new Object[]{m, System.currentTimeMillis()});
            log.info("金蝶{}档案已加载({}个,按当前账套,缓存22h)", label, m.size());
            return m;
        } finally {
            lock.unlock();
        }
    }

    /** 作废某个档案缓存(下次取用会重新拉):单位档案补建后重试要用 */
    private void invalidateIdMap(String key) {
        idMapCache.remove(key);
    }

    /** 强制重载(预热用:不看 TTL,拉完直接换掉缓存) */
    private void reloadIdMap(String key, String label, IdMapLoader loader) throws Exception {
        ensureCreds();
        java.util.concurrent.locks.ReentrantLock lock =
                idMapLocks.computeIfAbsent(key, k -> new java.util.concurrent.locks.ReentrantLock());
        lock.lock();
        try {
            Map<String, String> m = loader.load();
            idMapCache.put(key, new Object[]{m, System.currentTimeMillis()});
            log.info("金蝶{}档案已预热({}个)", label, m.size());
        } finally {
            lock.unlock();
        }
    }

    /**
     * 当前账套的 计量单位名称→金蝶单位ID 缓存(22h,随 token 生命周期量级)。
     * 单位ID按账套各不同(米=8 是读入账套的ID,测试套里 id=8 可能是别的单位),
     * 切换测试/真实账套后自动按新凭证重拉,无需改代码或本地档案。
     */
    private Map<String, String> unitMap() throws Exception {
        // 凭证先行:本方法可能先于 getToken() 被调用(推送流程④),Spring 未配时须先装 config.json,
        // 否则 clientSecret 为空 → SecretKeySpec "Empty key"(cachedIdMap 里已 ensureCreds)
        return cachedIdMap("unit", "计量单位", this::loadUnitMap);
    }

    private Map<String, String> loadUnitMap() throws Exception {
        Map<String, String> m = new HashMap<>();
        for (int page = 1; page <= 10; page++) {
            Map<String, String> params = new TreeMap<>();
            params.put("page", String.valueOf(page));
            params.put("page_size", "200");
            String[] tn = timestampNonce();
            String url = API_BASE + UNIT_LIST_PATH + "?" + qs(params, false);
            Map<String, String> headers = baseHeaders(tn);
            headers.put("X-Api-Signature", apiSignature("GET", UNIT_LIST_PATH, params, tn[1], tn[0]));
            headers.put("app-token", getToken());
            headers.put("X-GW-Router-Addr", domain);
            JsonNode res = http("GET", url, headers, null);
            if (res.path("errcode").asLong(-1) != 0) {
                throw new RuntimeException("获取金蝶计量单位列表失败: "
                        + res.path("description").asText(res.toString()));
            }
            JsonNode rows = res.path("data").path("rows");
            int n = 0;
            if (rows.isArray()) {
                for (JsonNode r : rows) {
                    String nm = r.path("name").asText("");
                    if (!nm.isBlank()) m.put(nm, r.path("id").asText(""));
                    n++;
                }
            }
            if (n < 200) break;
        }
        if (m.isEmpty()) throw new RuntimeException("金蝶计量单位列表为空(账套无单位档案?)");
        return m;
    }

    private static final String MATERIAL_LIST_PATH = "/jdy/v2/bd/material";
    /** 商品档案分页上限(真实账套约数千商品,200/页 → 30 页足够;超出仅告警不阻塞) */
    private static final int MATERIAL_MAX_PAGES = 30;

    /** 基础资料:仓库 / 职员(与商品\|计量单位同款 number→id;金蝶保存接口收的是 *_id) */
    private static final String STORE_LIST_PATH = "/jdy/v2/bd/store";
    private static final String EMP_LIST_PATH = "/jdy/v2/bd/emp";
    /** 部门档案(2026-10-14 产品入库单转ERP 用:金蝶 inv_product 头收 dept_number/dept_id) */
    private static final String DEPT_LIST_PATH = "/jdy/v2/bd/department";
    /**
     * 基础资料 编号 → 金蝶内部id(按当前账套实时拉取)。
     *
     * 为什么必须换成 id:金蝶保存接口(inv_pick/pur_inbound/sal_out_bound)收的是
     * material_id/stock_id/unit_id/emp_id,**不认** *_number —— 未知键被**静默忽略**。
     * 2026-10-04 沙箱实测实锤:材料出库转ERP 行上只推了 stock_number(=CK00006,仓库档案里确实存在),
     * 金蝶仍报「请填写"材料分录"第1行:"仓库"」;补 stock_id 后才收单。
     */
    private Map<String, String> basedataIdMap(String path, String label) throws Exception {
        return cachedIdMap("bd:" + path, label, () -> loadPagedNumberIdMap(path, label));
    }

    /** 通用分页拉取:number→id(仓库/职员/部门/*;商品走 {@link #loadMaterialMap} 因为日志口径不同) */
    private Map<String, String> loadPagedNumberIdMap(String path, String label) throws Exception {
        Map<String, String> m = new HashMap<>();
        for (int page = 1; page <= MATERIAL_MAX_PAGES; page++) {
            JsonNode rows = kingdeeGet(path, Map.of("page", String.valueOf(page), "page_size", "200")).path("rows");
            int n = 0;
            if (rows.isArray()) {
                for (JsonNode r : rows) {
                    String no = r.path("number").asText("");
                    if (!no.isBlank()) m.put(no, r.path("id").asText(""));
                    n++;
                }
            }
            if (n < 200) break;
        }
        if (m.isEmpty()) throw new RuntimeException("金蝶" + label + "档案为空(账套无该基础资料?)");
        return m;
    }

    /** basedataIdMap 的"绝不阻断转ERP"包装:拉不到只告警,返回空表(调用方按"不带该id"处理) */
    private Map<String, String> safeIdMap(String path, String label) {
        try {
            return basedataIdMap(path, label);
        } catch (Exception e) {
            log.warn("金蝶{}档案加载失败({}):本次不带对应 id 字段", label, e.getMessage());
            return Map.of();
        }
    }

    // ══════════════════ 仓位(库位 sp):编码 → 金蝶 sp_id ══════════════════

    /**
     * 可能同时带「仓位编码 + 仓位id」两列的 MES 行表(按"最可能有值"的顺序试)。
     * 产品入库/其他出入库/暂收退料这几张**目前没有仓位列**,{@link #spIdTables()} 会按
     * INFORMATION_SCHEMA 实测过滤掉 —— 将来补了列就自动纳入,不用改这里。
     */
    private static final String[] SP_ID_TABLES = {"bl_purchase_in", "bl_sale_out", "bl_material_out",
            "bl_sale_in", "bl_material_ret", "bl_pu_order", "bl_finish_in", "bl_other_in", "bl_other_out",
            "qc_return_detail"};

    /** 仓位编码 → sp_id 缓存(只缓存命中的;没命中不入缓存,数据补上后下一单就能取到) */
    private final Map<String, String> spIdCache = new java.util.concurrent.ConcurrentHashMap<>();
    /** 实测存在「仓位编码 + 仓位id」两列的行表(懒加载,进程内不变) */
    private volatile List<String> spIdTables;

    /**
     * MES 仓位编码 → 金蝶仓位 id(sp_id)。
     *
     * <p><b>为什么要反查而不是直接拉档案</b>:金蝶**没有开放仓位档案接口**(2026-12-01 实测
     * {@code /jdy/v2/bd/store_space} · {@code /bd/space} · {@code /bd/stock_place} ·
     * {@code /bd/storeplace} 全 HTTP 519)。而保存接口只认 {@code *_id}(同仓库/单位/商品,
     * 见 {@link #basedataIdMap} 那段 2026-10-04 实测:{@code stock_number} 传了被静默忽略)。
     * 所以 sp_id 只能用**已同步进来的金蝶单据**当映射表反推:金蝶侧只要有一张带仓位的单据
     * (人工补的、或将来同步回来的),这里就能取到 id。
     *
     * <p>取不到返回空串 —— 调用方不写 {@code sp_id}、只带 {@code sp_number} 并 warn,
     * 绝不让"仓位查不到 id"把整单转ERP 堵死。
     */
    private String spIdOf(String binNo) {
        String code = binNo == null ? "" : binNo.trim();
        if (code.isEmpty()) return "";
        String hit = spIdCache.get(code);
        if (hit != null) return hit;
        for (String t : spIdTables()) {
            try {
                String id = jdbc.queryForObject(
                        "SELECT TOP 1 RTRIM([仓位id]) FROM dbo." + t
                                + " WHERE RTRIM([仓位编码]) = ? AND ISNULL([仓位id], N'') <> N''"
                                + "   AND ISNULL(asp_cancel, 'N') <> 'Y'", String.class, code);
                if (id != null && !id.isBlank()) {
                    spIdCache.put(code, id.trim());
                    return id.trim();
                }
            } catch (Exception e) {
                log.debug("仓位id 反查跳过 {}.{} : {}", t, code, e.getMessage());
            }
        }
        return "";
    }

    /** 实测哪些行表同时有「仓位编码」「仓位id」两列(缺列的整张跳过,避免 SQL 207 刷屏) */
    private List<String> spIdTables() {
        List<String> cached = spIdTables;
        if (cached != null) return cached;
        List<String> ok = new ArrayList<>();
        for (String t : SP_ID_TABLES) {
            try {
                Integer n = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ?"
                                + "   AND COLUMN_NAME IN (N'仓位编码', N'仓位id')", Integer.class, t);
                if (n != null && n == 2) ok.add(t);
            } catch (Exception e) {
                log.debug("仓位id 反查表探测失败 {} : {}", t, e.getMessage());
            }
        }
        spIdTables = ok;
        log.info("仓位id 反查可用行表 {} 张: {}", ok.size(), ok);
        return ok;
    }

    /**
     * 当前账套的 存货编码→金蝶商品ID 缓存(22h)。
     * 为什么必须传 material_id:采购入库**挂来源单**时金蝶按 material_id 与源单分录比对,
     * 只传 material_number 会被判 `materialid_id：null 跟源单的数据不一致`(2026-09-20 沙箱实测);
     * 商品ID同样按账套各不同(与单位ID 同理),故按当前凭证实时拉取,测试/真实套切换零改动。
     * 列表接口不支持 number 精确过滤(实测传 number 返回的仍是首页),故整册分页拉取后建索引。
     */
    private Map<String, String> materialMap() throws Exception {
        return cachedIdMap("material", "商品", this::loadMaterialMap);
    }

    private Map<String, String> loadMaterialMap() throws Exception {
        Map<String, String> m = new HashMap<>();
        int page = 0;
        for (; page < MATERIAL_MAX_PAGES; page++) {
            JsonNode rows = kingdeeGet(MATERIAL_LIST_PATH,
                    Map.of("page", String.valueOf(page + 1), "page_size", "200")).path("rows");
            int n = 0;
            if (rows.isArray()) {
                for (JsonNode r : rows) {
                    String no = r.path("number").asText("");
                    if (!no.isBlank()) m.put(no, r.path("id").asText(""));
                    n++;
                }
            }
            if (n < 200) break;
        }
        if (m.isEmpty()) throw new RuntimeException("金蝶商品档案为空(账套无商品?)");
        log.info("金蝶商品档案已加载({}个,{}页,按当前账套,缓存22h)", m.size(), page + 1);
        return m;
    }

    // ══════════ 档案预热(让"第一次点转ERP"就是热的)══════════

    /** 预热开关(联调/探针环境可关掉:`kingdee.push.warmup=false`,默认开) */
    @Value("${kingdee.push.warmup:true}")
    private boolean warmupEnabled;

    /**
     * 启动后预热 + 每 3 小时刷新一次(远小于 22h 有效期,所以正常使用永远不会踩到冷启动)。
     *
     * <p>为什么不在启动时同步预热:会拖慢启动,而且金蝶一通慢就会拖住整个应用;这里起**守护线程**,
     * 先等 20s(让应用起完),之后每轮把 5 张档案**并行**拉一遍(单张内部仍是分页顺序拉),
     * 顺手把快过期的 app-token 换新。任何异常只记日志、绝不外抛 —— 预热失败只等于"没变快",不能影响业务。
     */
    @jakarta.annotation.PostConstruct
    void startArchiveWarmUp() {
        if (!warmupEnabled) {
            log.info("金蝶档案预热已关闭(kingdee.push.warmup=false)");
            return;
        }
        Thread t = new Thread(() -> {
            try {
                Thread.sleep(20_000);
            } catch (InterruptedException e) {
                return;
            }
            while (!Thread.currentThread().isInterrupted()) {
                try {
                    warmUpArchives();
                } catch (Throwable e) {
                    log.warn("金蝶档案预热失败(不影响业务,下次点击时按需加载): {}", e.getMessage());
                }
                try {
                    Thread.sleep(3 * 3600_000L);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }, "kingdee-archive-warmup");
        t.setDaemon(true);
        t.start();
        log.info("金蝶档案预热已排程(启动 20s 后首轮,之后每 3 小时一轮)");
    }

    /** 预热一轮:5 张档案并行拉 + token 保鲜。任意一张失败不影响其它张、也不外抛。 */
    private void warmUpArchives() throws Exception {
        ensureCreds(); // 没配凭证(纯本地只读环境)直接跳过,不要打扰金蝶
        // token 剩余寿命 < 6h 就换新:避免"某天第一次点击正好踩上 token 过期"又要多等 2~4s
        long remain = tokenExpiresAt - System.currentTimeMillis();
        if (cachedToken == null || remain < 6 * 3600_000L) {
            cachedToken = null;
            tokenExpiresAt = 0;
            getToken();
        }
        long t0 = System.currentTimeMillis();
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(5, r -> {
            Thread th = new Thread(r, "kingdee-archive-warmup-worker");
            th.setDaemon(true);
            return th;
        });
        try {
            List<java.util.concurrent.Future<?>> jobs = new ArrayList<>();
            jobs.add(pool.submit(() -> reloadQuietly("material", "商品", this::loadMaterialMap)));
            jobs.add(pool.submit(() -> reloadQuietly("bd:" + STORE_LIST_PATH, "仓库",
                    () -> loadPagedNumberIdMap(STORE_LIST_PATH, "仓库"))));
            jobs.add(pool.submit(() -> reloadQuietly("bd:" + EMP_LIST_PATH, "职员",
                    () -> loadPagedNumberIdMap(EMP_LIST_PATH, "职员"))));
            jobs.add(pool.submit(() -> reloadQuietly("bd:" + DEPT_LIST_PATH, "部门",
                    () -> loadPagedNumberIdMap(DEPT_LIST_PATH, "部门"))));
            jobs.add(pool.submit(() -> reloadQuietly("unit", "计量单位", this::loadUnitMap)));
            for (java.util.concurrent.Future<?> f : jobs) {
                try {
                    f.get(3, java.util.concurrent.TimeUnit.MINUTES);
                } catch (Exception e) {
                    log.warn("金蝶档案预热有一项未完成: {}", e.getMessage());
                }
            }
        } finally {
            pool.shutdownNow();
        }
        log.info("金蝶档案预热完成(5 张档案并行,共 {}ms):下次点转ERP 不再等冷启动", System.currentTimeMillis() - t0);
    }

    /** 预热用的"单张失败不影响其它张"包装 */
    private void reloadQuietly(String key, String label, IdMapLoader loader) {
        try {
            reloadIdMap(key, label, loader);
        } catch (Exception e) {
            log.warn("金蝶{}档案预热失败({}):不影响使用,点击时按需加载", label, e.getMessage());
        }
    }

    // ══════════ HTTP(原始字节控制) ══════════

    private synchronized String getToken() throws Exception {
        ensureCreds();
        if (cachedToken != null && System.currentTimeMillis() < tokenExpiresAt) return cachedToken;
        boolean dyn = !dynamicInstanceId().isEmpty();
        if (dyn) fetchAuthorization();
        JsonNode body = requestToken();
        if (body.path("errcode").asLong(-1) != 0) {
            // 1030002006: 授权密钥校验失败(appSecret 已 24h 轮换)→ 动态授权下重取授权信息再试一次
            if (dyn && body.path("errcode").asLong(-1) == 1030002006L) {
                fetchAuthorization();
                body = requestToken();
            }
            if (body.path("errcode").asLong(-1) != 0) {
                throw new RuntimeException("获取app-token失败: " + body.path("description").asText(body.toString()));
            }
        }
        cachedToken = body.path("data").path("app-token").asText("");
        if (cachedToken.isBlank()) throw new RuntimeException("app-token响应缺少字段");
        tokenExpiresAt = System.currentTimeMillis() + 22 * 3600_000L;
        log.info("金蝶 app-token 已获取(缓存22h)");
        return cachedToken;
    }

    private JsonNode requestToken() throws Exception {
        String appSignature = Base64.getEncoder().encodeToString(
                hex(hmacSha256(appSecret, appKey)).getBytes(StandardCharsets.UTF_8));
        Map<String, String> params = new TreeMap<>();
        params.put("app_key", appKey);
        params.put("app_signature", appSignature);
        String[] tn = timestampNonce(); // tn[0]=时间戳 tn[1]=随机数
        String qsSingle = qs(params, false);  // URL 用单次编码
        String url = API_BASE + TOKEN_PATH + "?" + qsSingle;
        Map<String, String> headers = baseHeaders(tn);
        headers.put("X-Api-Signature", apiSignature("GET", TOKEN_PATH, params, tn[1], tn[0]));
        headers.put("X-GW-Router-Addr", domain);
        return http("GET", url, headers, null);
    }

    /**
     * 动态授权(与 deploy/kingdee-client.mjs fetchAuthorization 同算法):
     * 凭第三方实例id 调 push_app_authorize 取当前 appKey/appSecret/domain。
     * appKey/appSecret 官方 24h 轮换(沙箱同样轮换),不能写死,须每次取新 token 前刷新;
     * 响应 data 为数组,取 status=1 的授权记录(无则首条),兼容 errcode/code 两种格式。
     */
    private void fetchAuthorization() throws Exception {
        Map<String, String> params = new TreeMap<>();
        params.put("outerInstanceId", dynamicInstanceId());
        String[] tn = timestampNonce();
        String url = API_BASE + AUTH_PATH + "?" + qs(params, false);
        Map<String, String> headers = baseHeaders(tn);
        headers.put("X-Api-Signature", apiSignature("POST", AUTH_PATH, params, tn[1], tn[0]));
        headers.put("X-GW-Router-Addr", domain);
        JsonNode res = http("POST", url, headers, "{}".getBytes(StandardCharsets.UTF_8));
        boolean ok = res.path("errcode").asLong(-1) == 0 || res.path("code").asLong(-1) == 200;
        if (!ok) {
            String err = res.toString();
            throw new RuntimeException("主动获取授权失败: " + (err.length() > 300 ? err.substring(0, 300) : err));
        }
        JsonNode data = res.path("data");
        JsonNode hit = null;
        if (data.isArray()) {
            for (JsonNode x : data) {
                if ("1".equals(x.path("status").asText(""))) { hit = x; break; }
            }
            if (hit == null && !data.isEmpty()) hit = data.get(0);
        }
        if (hit == null || hit.path("appKey").asText("").isBlank() || hit.path("appSecret").asText("").isBlank())
            throw new RuntimeException("授权信息响应中缺少 appKey/appSecret");
        appKey = hit.path("appKey").asText();
        appSecret = hit.path("appSecret").asText();
        String d = hit.path("domain").asText("");
        if (!d.isBlank()) domain = d;
        log.info("金蝶动态授权已刷新(appKey={}, 24h轮换自动适配)", appKey);
    }

    private JsonNode postJson(String path, ObjectNode bodyObj) throws Exception {
        ensureCreds();
        String token = getToken();
        String[] tn = timestampNonce(); // tn[0]=时间戳 tn[1]=随机数
        Map<String, String> headers = baseHeaders(tn);
        headers.put("X-Api-Signature", apiSignature("POST", path, new TreeMap<>(), tn[1], tn[0]));
        headers.put("app-token", token);
        headers.put("X-GW-Router-Addr", domain);
        return http("POST", API_BASE + path, headers, json.writeValueAsString(bodyObj).getBytes(StandardCharsets.UTF_8));
    }

    /** HttpURLConnection:URL 字符串原样发送(不重编码);含错误响应体回读 */
    private JsonNode http(String method, String urlStr, Map<String, String> headers, byte[] body) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod(method);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(60000);
        conn.setInstanceFollowRedirects(false);
        for (Map.Entry<String, String> h : headers.entrySet()) conn.setRequestProperty(h.getKey(), h.getValue());
        if (body != null) {
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Length", String.valueOf(body.length));
            try (OutputStream os = conn.getOutputStream()) { os.write(body); }
        }
        int status = conn.getResponseCode();
        InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        String text;
        if (is == null) text = "";
        else { ByteArrayOutputStream buf = new ByteArrayOutputStream(); is.transferTo(buf); text = buf.toString(StandardCharsets.UTF_8); }
        conn.disconnect();
        if (text.isBlank()) throw new RuntimeException("金蝶接口空响应(HTTP " + status + ")");
        return json.readTree(text);
    }

    // ══════════ 签名与编码(与 kingdee-client.mjs 逐字节对齐) ══════════

    private Map<String, String> baseHeaders(String[] tn) {
        Map<String, String> h = new LinkedHashMap<>();
        h.put("Content-Type", "application/json");
        h.put("X-Api-ClientID", clientId);
        h.put("X-Api-Auth-Version", "2.0");
        h.put("X-Api-TimeStamp", tn[0]);
        h.put("X-Api-Nonce", tn[1]);
        h.put("X-Api-SignHeaders", "X-Api-TimeStamp,X-Api-Nonce");
        return h;
    }

    /** JavaScript encodeURIComponent 等价(URLEncoder 差异修正: + → %20, %7E → ~) */
    private String enc(String s) {
        try {
            return URLEncoder.encode(s, "UTF-8").replace("+", "%20").replace("%7E", "~");
        } catch (java.io.UnsupportedEncodingException e) { throw new RuntimeException(e); }
    }

    /** 查询串(参数名 ASCII 排序;doubleEnc=true 双重编码用于签名原文,false 单次用于 URL) */
    private String qs(Map<String, String> params, boolean doubleEnc) {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : new TreeMap<>(params).entrySet()) {
            if (sb.length() > 0) sb.append('&');
            String v = doubleEnc ? enc(enc(e.getValue())) : enc(e.getValue());
            sb.append(e.getKey()).append('=').append(v);
        }
        return sb.toString();
    }

    private String[] timestampNonce() {
        return new String[]{
                String.valueOf(System.currentTimeMillis()),
                String.valueOf(new Random().nextInt(2147483646) + 1)
        };
    }

    /** API 签名:HMAC→hex(小写)→Base64(hex字符串);原文=METHOD\n enc(path)\n 双编码QS\n nonce行\n ts行\n(尾换行必须有) */
    private String apiSignature(String method, String path, Map<String, String> params, String nonce, String timestamp)
            throws Exception {
        String plain = method.toUpperCase() + "\n"
                + enc(path) + "\n"
                + qs(params, true) + "\n"
                + "x-api-nonce:" + nonce + "\n"
                + "x-api-timestamp:" + timestamp + "\n";
        return Base64.getEncoder().encodeToString(
                hex(hmacSha256(clientSecret, plain)).getBytes(StandardCharsets.UTF_8));
    }

    // ══════════ 工具 ══════════

    private String str(Object v) { return v == null ? "" : String.valueOf(v).trim(); }
    private double num(Map<String, Object> row, String key) {
        Object v = row.get(key);
        if (v == null) return 0;
        try { return Double.parseDouble(String.valueOf(v)); } catch (NumberFormatException e) { return 0; }
    }
    private byte[] hmacSha256(String key, String message) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
    }
    private String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
