package com.yinjia.mes.service;

import com.yinjia.mes.config.DiagnosticLog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/** 包住权限校验和整个业务事务。失败按原异常返回，日志不得影响业务结果。 */
@Service
public class PanelOperationLog {
    private static final Logger log = LoggerFactory.getLogger(PanelOperationLog.class);
    public static final List<String> APPROVAL_ACTIONS = List.of(
            "提交审批", "审批通过", "审批驳回", "撤回审批", "审核", "跳检审核", "弃审",
            "删除审批通过", "删除审批驳回", "修改审批通过", "修改审批驳回", "终止审批通过", "终止审批驳回",
            "提交会签", "会签通过", "会签驳回", "撤回会签", "规格与BOM审批", "规格与BOM弃审");
    public static final List<String> VIEW_ONLY_ACTIONS = List.of(
            "刷新", "查找", "查询", "审批情况", "修改记录", "查询可转ERP", "台账联动选项", "表格调整", "表头调整");
    private static final Pattern TECHNICAL = Pattern.compile(
            "(?i)password|secret|token|authorization|cookie|bearer|密码|口令|密钥|jdbc:|https?://|exception|"
                    + "\\b(sql|select|insert|delete|update|exec|merge|from|where|drop|alter)\\b|[{}\\r\\n]");

    private final PanelRegistry registry;
    private final UsageLogService usage;

    public PanelOperationLog(PanelRegistry registry, UsageLogService usage) {
        this.registry = registry;
        this.usage = usage;
    }

    public static boolean isApproval(String action) {
        return action != null && APPROVAL_ACTIONS.contains(action);
    }

    public Map<String, Object> call(String panel, String button, Map<String, Object> form, String ip,
                                    Supplier<Map<String, Object>> operation) {
        if (VIEW_ONLY_ACTIONS.contains(button)) return operation.get();
        Map<String, Object> result;
        try {
            result = operation.get();
        } catch (RuntimeException failure) {
            record(panel, button, form, null, null, ip, failure);
            throw failure;
        }
        record(panel, button, form, result, null, ip, null);
        return result;
    }

    /** 专用审批接口在自己的业务事务里记录成功签名。这里只补被拒、回滚的尝试。 */
    public <T> T approval(String panel, String action, String no, String ip, Supplier<T> operation) {
        try {
            return operation.get();
        } catch (RuntimeException failure) {
            record(panel, action, null, null, Collections.singletonList(no == null ? null : no.trim()), ip, failure);
            throw failure;
        }
    }

    public void delete(String panel, List<String> ids, String ip, Runnable operation) {
        try {
            operation.run();
        } catch (RuntimeException failure) {
            record(panel, "删除", null, null, ids, ip, failure);
            throw failure;
        }
        record(panel, "删除", null, null, ids, ip, null);
    }

    private void record(String panel, String button, Map<String, Object> form, Map<String, Object> result,
                        List<String> ids, String ip, RuntimeException failure) {
        String no = null;
        try {
            var auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth == null || auth.getName() == null) return;
            PanelRegistry.PanelDef def = null;
            try {
                def = registry.panel(panel);
            } catch (RuntimeException e) {
                log.warn("面板名称回退 panel={} column=panel_name {}", panel, DiagnosticLog.trace(e));
            }
            // 新建单号由服务端生成，已有单以请求为准，避免把下游单号记到当前面板。
            no = docNo(def, form);
            if (no == null) no = docNo(def, result);
            var numbers = ids == null || ids.isEmpty() ? Collections.singletonList(no)
                    : ids.stream().distinct().toList();
            String action = "提交".equals(button) ? "保存" : button;
            if (("删除".equals(button) || "删除单据".equals(button))
                    && result != null && "删除申请中".equals(result.get("单据状态"))) action = "申请删除";
            usage.recordPanelAction(auth.getName(), panel, def == null ? panel : def.name(),
                    action, numbers, ip, failure == null ? null : reason(failure));
        } catch (RuntimeException e) {
            log.warn("操作记录写入失败 panel={} doc={} action={} column=yj_usage_log.action_result {}",
                    panel, no, button, DiagnosticLog.trace(e));
        }
    }

    private static String docNo(PanelRegistry.PanelDef def, Map<String, Object> data) {
        if (data == null || data.isEmpty()) return null;
        for (String key : List.of("编号", "单据编号", "记录编号")) {
            Object value = data.get(key);
            if (value != null && !value.toString().isBlank()) return value.toString();
        }
        if (def == null || def.groupCol() == null) return null;
        var field = def.byCol(def.groupCol());
        Object value = field == null ? null : data.get(field.label());
        return value == null || value.toString().isBlank() ? null : value.toString();
    }

    /** 不保存请求正文、SQL、技术异常或权限检查的内部细节。 */
    static String reason(RuntimeException e) {
        if (e instanceof AccessDeniedException) return "没有操作权限";
        if (e instanceof IllegalArgumentException || e instanceof IllegalStateException) {
            String message = e.getMessage();
            if (e.getCause() == null && message != null && !message.isBlank()
                    && !TECHNICAL.matcher(message).find()) return message;
            return "业务校验未通过";
        }
        return "服务异常";
    }
}
