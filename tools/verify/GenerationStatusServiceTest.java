package com.yinjia.mes.service;

/** 用 backend/target/classes 和运行依赖编译执行。 */
public class GenerationStatusServiceTest {
    public static void main(String[] args) {
        for (String panel : new String[]{"PU_ORDER", "QC_RECV", "SO_ORDER"}) {
            if (!GenerationStatusService.supports(panel)) throw new AssertionError(panel);
        }
        if (GenerationStatusService.supports("QC_INSP")) throw new AssertionError("灰色生单占位");
        if (!"PO@01#23".equals(GenerationStatusService.orderKey("PO@01#23@48")))
            throw new AssertionError("已打印隔离行");
        check("未生单", new double[]{10, 0, 0});
        check("部分生单", new double[]{10, 6, 0});
        check("部分生单", new double[]{10, 12, 0}, new double[]{2, 0, 0});
        check("部分生单", new double[]{10, 10, 1});
        check("已生单", new double[]{10, 11, 1}, new double[]{3, 3, 0});
        check("已生单", new double[]{0.3, 0.1 + 0.2, 0}, new double[]{0, 0, 0});
        System.out.println("[PASS] 生单状态、隔离行、跨行超送、退货回冲、浮点容差");
    }

    private static void check(String expected, double[]... lines) {
        var progress = new GenerationStatusService.Progress();
        for (double[] line : lines) progress.add(line[0], line[1], line[2]);
        if (!expected.equals(progress.state())) throw new AssertionError(expected + " / " + progress.state());
    }
}