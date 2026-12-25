package com.yinjia.mes.service;

/** 同名员工、委托建单、重新提交及历史留痕缺失。无需数据库。 */
public class SampleProgressOwnerTest {
    public static void main(String[] args) {
        var creator = new SampleProgressOwner("zhangsan01", false);
        var sender = new SampleProgressOwner("zhangsan02", false);
        var editor = new SampleProgressOwner("editor", true);
        // 两个账号的姓名均为张三。姓名不进入授权参数，单据由 01 创建、02 提交。
        check(creator.canEdit("zhangsan01", true, null, null, null, null, false), "创建人草稿");
        check(!sender.canEdit("zhangsan01", true, null, null, null, null, false), "同名者不能改草稿");
        check(!creator.canEdit("zhangsan01", false, "SUBMIT", "PENDING", "zhangsan02", "zhangsan02", true),
                "同名创建人不能覆盖提交人");
        check(sender.canEdit("zhangsan01", false, "SUBMIT", "PENDING", "zhangsan02", null, false),
                "归档后仍认提交留痕");
        check(!sender.canEdit("zhangsan01", false, "SUBMIT", "PENDING", "zhangsan01", "zhangsan01", true),
                "换人重新提交后旧提交人无权编辑");
        for (String action : new String[]{"REJECT", "WITHDRAW", "UNAUDIT"}) {
            check(!sender.canEdit("zhangsan01", true, action, null, null, "zhangsan02", true), action);
            check(creator.canEdit("zhangsan01", true, action, null, null, "zhangsan02", true), "退回草稿");
        }
        check(!creator.canEdit("zhangsan01", false, null, null, null, null, false), "历史单缺账号");
        check(!creator.canEdit("zhangsan01", false, "SUBMIT", "PENDING", " ", null, false), "空提交账号");
        check(sender.canEdit("zhangsan01", false, null, null, null, "zhangsan02", true), "状态保有提交账号和时间");
        check(!sender.canEdit("zhangsan01", false, null, null, null, "zhangsan02", false), "状态缺提交时间");
        check(editor.canEdit("zhangsan01", true, null, null, null, null, false), "修改权可编辑可见的他人草稿");
        check(editor.canEdit("zhangsan01", false, "SUBMIT", "PENDING", "zhangsan02", null, false),
                "修改权可编辑他人已提交单");
        check(editor.canEdit("zhangsan01", false, null, null, null, null, false), "修改权可补录历史缺失进度");
        check(!new SampleProgressOwner("", true).canEdit("", true, null, null, null, null, false), "空登录账号");
        System.out.println("[PASS] 样品进度面板修改权限、提交账号、同名、重新提交、退回与历史缺失");
    }

    private static void check(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
    }
}
