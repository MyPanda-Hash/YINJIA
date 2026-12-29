package com.yinjia.mes.service;

import java.util.regex.Pattern;

/** 袋码末段取不可复用的复称流水号。锅内序号只用于纸面展示，撤回重称后可能重复。 */
final class SemiBagCode {
    private static final int MAX_LENGTH = 120;
    private static final Pattern FORMAT = Pattern.compile(
            "[^|\\p{Cntrl}]{1,60}\\|[^|\\p{Cntrl}]{1,60}\\|[0-9]+(?:\\.[0-9]+)?\\|B[1-9][0-9]*");

    private SemiBagCode() {}

    static boolean valid(String raw) {
        return raw.length() <= MAX_LENGTH && FORMAT.matcher(raw).matches();
    }

    static String withBagId(String prefix, long weighId) {
        String qr = prefix + "|B" + weighId;
        if (qr.length() > MAX_LENGTH) throw new IllegalArgumentException("半成品袋码超过 120 个字符");
        if (!valid(qr))
            throw new IllegalArgumentException("半成品编码或批次号无效，无法生成袋码");
        return qr;
    }
}
