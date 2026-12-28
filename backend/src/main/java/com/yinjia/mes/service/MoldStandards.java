package com.yinjia.mes.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** 同一版炭棒工艺的表头、检验标准和巡线带入值，不含单据实测数据。 */
record MoldStandards(Map<String, Object> fields) {
    private static final Pattern NOMINAL = Pattern.compile(
            "^(?:(?:外径?|内径?|长(?:度)?)\\s*[:：]?\\s*)?[φΦØ⌀]?(\\d+(?:\\.\\d+)?)"
            + "(?:\\s*mm)?(?:\\s*(?:±|\\+/?-|[+\\-])\\s*\\d+(?:\\.\\d+)?"
            + "(?:\\s*[/,，]?\\s*[+\\-]\\s*\\d+(?:\\.\\d+)?)?)?(?:\\s*mm)?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern HAS_HEIGHT = Pattern.compile("\\d\\s*(?:cm|mm|厘米|毫米|米)", Pattern.CASE_INSENSITIVE);
    private static final Pattern HAS_COUNT = Pattern.compile("[\\d一二三四五六七八九十]\\s*次");

    static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    static String baseCode(Object code) {
        return text(code).replaceFirst("(?i)(?:\\s*-tb)+$", "").trim();
    }

    static String rodCode(Object productCode) {
        String base = baseCode(productCode);
        return base.isEmpty() ? "" : base + "-TB";
    }

    private String get(String key) {
        String value = text(fields.get(key));
        return value.equals("/") || value.equals("／") ? "" : value;
    }

    String number() { return get("单据编号"); }

    Map<String, Object> firstHead() {
        Map<String, Object> head = new LinkedHashMap<>();
        if (!number().isEmpty()) {
            head.put("工艺清单单号", number());
            head.put("规格型号", model());
            for (String key : new String[]{"表单管理人", "密级", "使用范围"}) {
                if (!get(key).isEmpty()) head.put(key, get(key));
            }
        }
        return head;
    }

    Map<String, Object> patrol(String productCode) {
        String actual = get("产品编号");
        String rod = actual.toUpperCase(Locale.ROOT).endsWith("TB") ? actual : rodCode(productCode);
        return Map.of("工艺清单单号", number(), "工艺版本", get("版本号"),
                "编号1", rod, "型号1", model(), "内径标准1", diameter("内径"),
                "长度标准1", length(), "重量标准1", weight());
    }

    /** 成品型号不可作炭棒尺寸的回退。没有完整三维时不把两维拼成一个容易误读的型号。 */
    String model() {
        String outer = nominal("炭棒规格1", "外径mm");
        String inner = nominal("炭棒规格2", "内径mm");
        String length = nominal("炭棒规格3", "");
        return outer.isEmpty() || inner.isEmpty() || length.isEmpty()
                ? "" : String.join("×", outer, inner, length);
    }

    private String nominal(String key, String backup) {
        String value = get(key);
        var match = NOMINAL.matcher(value.isBlank() ? get(backup) : value);
        return match.matches() ? match.group(1) : "";
    }

    private static String stripUnit(String raw, String suffix) {
        String value = raw.trim();
        if (value.toLowerCase(Locale.ROOT).endsWith(suffix.toLowerCase(Locale.ROOT))) {
            value = value.substring(0, value.length() - suffix.length()).trim();
        }
        return "/".equals(value) || "／".equals(value) ? "" : value;
    }

    String diameter(String key) {
        String value = stripUnit(get(key + "mm"), "mm");
        String tol = stripUnit(get(key + "公差"), "mm")
                .replaceFirst("^(?:±|\\+\\s*/?\\s*-)\\s*", "±");
        if (tol.isEmpty() || value.isEmpty() || !value.matches("\\d+(?:\\.\\d+)?")) return value;
        if (tol.matches("\\d+(?:\\.\\d+)?")) return value + "±" + tol;
        if (tol.matches("^[±+\\-].*")) return value + tol;
        return value + " (" + tol + ")";
    }

    String length() { return range("最短长度mm", "中间值mm", "最长长度mm", "mm", "长度要求"); }
    String weight() { return range("最低重量g", "中间值g", "最高重量g", "g", "重量要求"); }

    private String range(String lowKey, String midKey, String highKey, String unit, String legacy) {
        String low = stripUnit(get(lowKey), unit);
        String mid = stripUnit(get(midKey), unit);
        String high = stripUnit(get(highKey), unit);
        if (low.isEmpty() && mid.isEmpty() && high.isEmpty()) return get(legacy);
        String band = low.isEmpty() ? (high.isEmpty() ? "" : "≤" + high)
                : high.isEmpty() ? "≥" + low : low + "～" + high;
        if (band.isEmpty()) return "中间值 " + mid + " " + unit;
        return band + " " + unit + (mid.isEmpty() ? "" : "（中间值 " + mid + "）");
    }

    String drop() {
        String req = get("跌落要求").replaceFirst("^(?:成型强度|跌落要求)\\s*[:：]\\s*", "");
        String height = stripUnit(get("跌落高度cm"), "cm");
        String count = stripUnit(get("跌落次数"), "次");
        var parts = new ArrayList<String>();
        if (!height.isEmpty() && !HAS_HEIGHT.matcher(req).find()) parts.add("高度" + height + "cm");
        if (!count.isEmpty() && !HAS_COUNT.matcher(req).find()) parts.add("跌落" + count + "次");
        if (!req.isEmpty()) parts.add(req);
        return String.join("，", parts);
    }

    /** 兼容只填数值、已带单位及含流速等条件的整段标准。 */
    String pressure() {
        String value = stripUnit(get("压降标准kpa"), "kPa");
        return value.matches(".*[0-9]$") ? value + "kPa" : value;
    }

    String compression() {
        var parts = new ArrayList<String>();
        measure(parts, "测试间距mm", "测试间距", "mm");
        measure(parts, "压头下降速度", "压头下降速度", "mm/min");
        measure(parts, "强度要求kgf", "强度要求", "kgf");
        return String.join("，", parts);
    }

    private void measure(ArrayList<String> parts, String key, String title, String unit) {
        String value = stripUnit(get(key), unit);
        if (!value.isEmpty()) parts.add(title + " " + value + (value.matches(".*[0-9.]$") ? unit : ""));
    }
}
