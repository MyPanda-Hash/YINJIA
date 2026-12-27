package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;

/** 缺失映射是早期结论丢失的原因。直接走两种保存入口，必须在发起任何数据库操作前终止。 */
public class RecordConclusionTest {
    public static void main(String[] args) throws Exception {
        var constructor = ButtonService.class.getConstructors()[0];
        var buttons = (ButtonService) constructor.newInstance(new Object[constructor.getParameterCount()]);
        var papers = Map.of("RD_FILTER_EFF", "数据结论", "RD_ANTIBACT", "数据结论",
                "RD_RO_PROTECT", "测试结论", "RD_SOAK", "实验结论");
        for (var entry : papers.entrySet()) {
            String key = entry.getValue();
            var wrong = new PanelRegistry.FieldDef("物理列", key, null, "文本", null, null, null, null, null,
                    "detail", 10, true, false, false, null, null, true, null, null);
            for (var fields : List.of(List.<PanelRegistry.FieldDef>of(), List.of(wrong))) {
                var panel = new PanelRegistry.PanelDef(entry.getKey(), "记录表", null, null, "doc", null,
                        "表头", "单据编号", null, null, null, null, null, null, null, null, fields);
                for (boolean submit : List.of(true, false)) {
                    try {
                        buttons.save(panel, Map.of("编号", "FE-test", key, "测试结论\n第二行"), submit);
                        throw new AssertionError("无结论表头映射时不应成功");
                    } catch (IllegalStateException e) {
                        if (!e.getMessage().startsWith("结论字段未配置")) throw e;
                    }
                }
            }
        }
    }
}
