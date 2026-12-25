package com.yinjia.mes.service;

/** 历史单据可能记录登录时输入的拼写。仅折叠账号的 ASCII 字母，不合并空账号或形似字符。 */
final class AccountIdentity {
    private AccountIdentity() {}

    private static int fold(char c) {
        return c >= 'A' && c <= 'Z' ? c + ('a' - 'A') : c;
    }

    static boolean same(String a, String b) {
        if (a == null || b == null || a.isBlank() || a.length() != b.length()) return false;
        for (int i = 0; i < a.length(); i++) {
            if (fold(a.charAt(i)) != fold(b.charAt(i))) return false;
        }
        return true;
    }
}
