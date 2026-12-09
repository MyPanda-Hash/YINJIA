package com.yinjia.mes.service;

/** 直测 {@link ProcBomArchiveSyncService#contentOf}:理论最高灌料重量 × 添加比例,算不出退回源单值。 */
public class ContentCalcProbe {
    public static void main(String[] args) {
        String[][] cases = {
                {"160.3", "39.00%", "58.27", "62.52"},
                {"160.3", "25%", "37.35", "40.08"},
                {"160.3", "28.00%", "41.83", "44.88"},
                {"160.3", "8%", "11.95", "12.82"},
                {"160.3", "0.39", "58.27", "62.52"},
                {"160.3 g", "39", "58.27", "62.52"},
                {"", "39%", "58.27", "58.27"},
                {"160.3", "abc", "58.27", "58.27"},
                {"0", "39%", "58.27", "58.27"},
        };
        boolean ok = true;
        for (String[] c : cases) {
            String got = ProcBomArchiveSyncService.contentOf(c[0], c[1], c[2]);
            boolean pass = c[3].equals(got);
            ok &= pass;
            System.out.printf("%s pour=%s ratio=%s -> %s (期望 %s)%n", pass ? "PASS" : "FAIL", c[0], c[1], got, c[3]);
        }
        if (!ok) System.exit(1);
        System.out.println("[PASS] 单支含量g = 理论最高灌料重量 × 添加比例");
    }
}
