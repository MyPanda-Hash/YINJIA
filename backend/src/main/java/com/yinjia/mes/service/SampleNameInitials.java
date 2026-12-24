package com.yinjia.mes.service;

import java.text.Normalizer;
import net.sourceforge.pinyin4j.PinyinHelper;

/** 外部开发样品单的姓名缩写。中文逐字取拼音，拉丁文逐词取首字母。 */
final class SampleNameInitials {
    private SampleNameInitials() {}

    static String of(String name) {
        String text = Normalizer.normalize(name == null ? "" : name.strip(), Normalizer.Form.NFKD)
                .replaceAll("\\p{M}+", "");
        // 复姓的读音不能按单字首选音拆解。
        String compound = text.length() < 2 ? "" : switch (text.substring(0, 2)) {
            case "尉迟", "尉遲" -> "YC";
            case "长孙", "長孫" -> "CS";
            case "万俟", "萬俟" -> "MQ";
            case "单于", "單于" -> "CY";
            default -> "";
        };
        StringBuilder result = new StringBuilder(compound);
        boolean inWord = false;
        for (int i = compound.length(); i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z') {
                if (!inWord) result.append(Character.toUpperCase(c));
                inWord = true;
                continue;
            }
            inWord = false;
            if (Character.isWhitespace(c) || "·•.-'’".indexOf(c) >= 0) continue;
            result.append(initial(c, result.isEmpty()));
        }
        if (result.isEmpty()) throw invalidName();
        return result.toString();
    }

    private static char initial(char c, boolean surname) {
        if (surname) {
            switch (c) {
                case '曾', '查': return 'Z';
                case '单', '單': return 'S';
                case '仇', '覃': return 'Q';
                case '解': return 'X';
                case '区', '區': return 'O';
                case '种', '種': return 'C';
                case '乐', '樂': return 'Y';
            }
        }
        String[] syllables = PinyinHelper.toHanyuPinyinStringArray(c);
        if (syllables == null || syllables.length == 0) throw invalidName();
        return Character.toUpperCase(syllables[0].charAt(0));
    }

    private static IllegalArgumentException invalidName() {
        return new IllegalArgumentException("请先维护用户真实姓名，再生成样品单号");
    }
}
