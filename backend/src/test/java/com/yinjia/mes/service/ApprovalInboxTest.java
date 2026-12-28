package com.yinjia.mes.service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 直接运行 main。使用虚构账号，不登录、不写库。 */
public final class ApprovalInboxTest {
    private static final Set<String> ADMINS = Set.of("supervisor");
    private static int checks;

    private static void check(boolean pass, String reason) {
        checks++;
        if (!pass) throw new AssertionError(reason);
    }

    private static Map<String, Object> row(String author) {
        Map<String, Object> row = new HashMap<>();
        row.put("doc_no", "DEMO");
        row.put("pending", "Y");
        row.put("pending_by", author);
        return row;
    }

    public static void main(String[] args) {
        var panel = new ApprovalInbox.Group("RD_APPROVAL", ADMINS, List.of("one", "two", "read", "noReview", "noView"));
        panel.add("one", "view,query,audit", true);
        panel.add("two", "view, audit,selfaudit", true);
        panel.add("read", "view", false);
        panel.add("noView", "view_all,audit", true);
        panel.add("noReview", "view,selfaudit", true);
        var request = row("ONE");
        check(panel.task("one", request) == null, "本人提交、多人可批且无自审权时不提示");
        check(panel.task("TWO", request) != null, "显式审核角色应收到待办，账号折叠大小写");
        check(panel.task("two", row("two")) != null, "授权自审的提交人仍有待办");
        for (var user : List.of("supervisor", "read", "noView", "noReview", "other")) {
            check(panel.task(user, request) == null, "非本人的审批任务不能提示 " + user);
        }
        for (var state : List.of("canceled", "stopped", "erp_close_state")) {
            var closed = row("one");
            closed.put(state, state.equals("erp_close_state") ? "H" : "Y");
            check(panel.task("two", closed) == null, "已终止或作废不提示 " + state);
        }
        var suspended = row("one");
        suspended.put("term_state", "P1");
        check(panel.task("two", suspended) == null, "终止审批另有收件人");
        suspended.remove("term_state");
        suspended.put("signoff_pending", "Y");
        check(panel.task("two", suspended) == null, "会签并未结束");
        var appointed = new ApprovalInbox.Group("QC_INSP_REC", ADMINS, List.of("ONE"));
        appointed.add("one", "view,audit", true);
        appointed.add("two", "view,audit", true);
        check(appointed.reviewers("author", true, null).equals(List.of("one")), "点名配置只通知该审批人");
        check(appointed.task("two", row("author")) == null, "审批权与待办区分");
        var unassigned = new ApprovalInbox.Group("RD_PLAN", ADMINS, List.of());
        check(unassigned.task("supervisor", request) == null, "无点名不转给管理员");
        unassigned.add("one", "view,audit", true);
        check(unassigned.task("one", request) == null, "单一角色也不能代替点名");
        unassigned.add("two", "view,audit", true);
        check(unassigned.reviewers("other", true, null).isEmpty(), "未分配不群发");
        check(unassigned.reviewers("other", false, null).isEmpty(), "未点名的修改删除不群发");
        var named = new ApprovalInbox.Group("RD_PLAN", ADMINS, List.of("one"));
        named.add("one", "view,audit", true);
        check(named.task("one", request) != null, "点名后保留单人自审规则");
        var owners = new ApprovalInbox.Group("RD_PROD_INFO", ADMINS, List.of());
        owners.add("one", "view,audit", true);
        owners.add("two", "view,audit", true);
        owners.add("read", "view", false);
        var sheet = row("author");
        check(owners.task("two", sheet) == null, "未填产品负责人不派单");
        sheet.put("product_owner", "TWO");
        check(owners.task("two", sheet) != null && owners.task("one", sheet) == null, "只派给有审批权限的产品负责人");
        check(owners.reviewers("author", true, "read").isEmpty(), "产品负责人无权审批时不转派");
        check(owners.reviewers("two", true, "two").isEmpty(), "产品负责人不绕过自审限制");
        check(appointed.reviewers("author", true, "two").equals(List.of("one")), "配置不被其他字段替代");
        var product = new ApprovalInbox.Group("RD_PROD_INFO", ADMINS, List.of("one"));
        product.add("one", "view,audit", true);
        product.add("chosen", "view", false);
        check(product.task("one", request) == null, "两级单不使用单人自审兜底");
        request.put("approve_node", 2);
        request.put("l2_approver", "Chosen");
        check(product.task("chosen", request).label().equals("待二级审批"),
                "二级只提醒实际选中账号，无需一级审核词");
        check(product.task("one", request) == null && product.task("supervisor", request) == null,
                "转二级后一级与代管人员不再有此待办");
        var fixed = new ApprovalInbox.Group(ButtonService.ADMIN_L2_PANELS.iterator().next(), ADMINS, List.of());
        fixed.add("chosen", "view,audit", true);
        check(fixed.task("supervisor", request) != null && fixed.task("chosen", request) == null,
                "固定管理员二级按真实审批节点，不受历史指派值干扰");
        check(new ApprovalInbox.Group("RD_CHANGE", ADMINS, List.of()).task("supervisor", request) != null,
                "变更会签后的最终批准仍提醒管理员");
        request.put("modify_state", "R");
        request.put("modify_req_by", "other");
        check(panel.task("two", request).kind().equals("modify"), "修改申请不沿用上次确认的二级人");
        request.put("deleting", "Y");
        request.put("delete_req_by", "two");
        check(panel.task("one", request).kind().equals("delete") && panel.task("two", request) == null,
                "删除优先级与单据状态一致，排除申请人");
        System.out.println("ApprovalInboxTest PASS " + checks);
    }
}
