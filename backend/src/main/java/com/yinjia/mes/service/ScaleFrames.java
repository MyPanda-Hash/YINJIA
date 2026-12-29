package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** W111 一个请求可携带多条 CRLF 分隔的完整帧。先整体校验，避免把半帧或设备编号当重量。 */
final class ScaleFrames {
    private ScaleFrames() {}

    private static final Pattern DUAL = Pattern.compile(
            "([+-]?)\\s*(\\d{3}\\.\\d{2})[+-]?\\d{3}\\.\\d{2}\\s*(kg)", Pattern.CASE_INSENSITIVE);
    private static final Pattern SINGLE = Pattern.compile(
            "(?:ST\\s*,\\s*(?:GS|NT)\\s*,\\s*|wn\\s*)?([+-]?)\\s*(\\d{1,4}(?:\\.\\d{1,4})?)\\s*(kg|g)?",
            Pattern.CASE_INSENSITIVE);

    static List<BigDecimal> parse(String raw) {
        if (raw == null || raw.isBlank() || raw.length() > 4096) throw badFrame();
        List<BigDecimal> frames = new ArrayList<>();
        for (String line : raw.strip().split("[\\r\\n]+")) {
            String s = line.strip();
            var m = DUAL.matcher(s);
            if (!m.matches()) {
                m = SINGLE.matcher(s);
                if (!m.matches()) throw badFrame();
            }
            BigDecimal kg = new BigDecimal(m.group(1) + m.group(2));
            if ("g".equalsIgnoreCase(m.group(3))) kg = kg.movePointLeft(3);
            // 采集值列 decimal(18,4)，不可把过小的非零读数静默舍入为零。
            if (kg.stripTrailingZeros().scale() > 4) throw badFrame();
            // 现场常把同一帧发两遍；连续相同的值在同一请求内只鉴权、处理一次。
            if (frames.isEmpty() || kg.compareTo(frames.getLast()) != 0) frames.add(kg);
            if (frames.size() > 64) throw badFrame();
        }
        return frames;
    }

    private static IllegalArgumentException badFrame() {
        return new IllegalArgumentException("重量报文格式、单位或精度不正确");
    }
}
