package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.Arrays;

/** 离线回放两种 DZ-06 报文，运行本类 main 即可，无需连接数据库。 */
public final class ScaleFramesTest {
    private static void expect(String raw, String... expected) {
        var actual = ScaleFrames.parse(raw);
        if (!actual.equals(Arrays.stream(expected).map(BigDecimal::new).toList())) {
            throw new AssertionError("unexpected weights: " + actual);
        }
    }

    private static void reject(String raw) {
        try {
            ScaleFrames.parse(raw);
            throw new AssertionError("unexpectedly accepted: " + raw);
        } catch (IllegalArgumentException expected) {
            // 格式或精度错误必须整包拒绝。
        }
    }

    public static void main(String[] args) {
        String first = "+000.39000.00kg\r\n";
        String second = "+0000.320000.00kg\r\n";
        expect(first, "0.39");
        expect(second, "0.32");
        expect(second.repeat(2), "0.32");
        expect(first + second + "+0000.000000.00kg\r\n", "0.39", "0.32", "0.00");
        expect("+0012.340123.45kg", "12.34");
        expect("-0000.320001.00kg", "-0.32");
        expect("+012.34-001.00kg", "12.34");
        expect("ST,GS,+ 0.32kg", "0.32");
        expect("320g", "0.320");
        reject("+0000.32000.00kg");
        reject("+000.320000.00kg");
        reject("+000.320000.000kg");
        reject(second + "DZ-002");
        reject("+0000.320000.");
        reject("0.01g");
        System.out.println("PASS: DZ-001 / DZ-002, tare, sign, units and bad frames");
    }
}
