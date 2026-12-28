package com.yinjia.mes.app;

public class PhotoRotationTest {
    private static void check(int sensor, int device, int display, int expected) {
        int actual = PhotoRotation.clockwise(sensor, device, display);
        if (actual != expected) throw new AssertionError(actual + " != " + expected);
    }

    public static void main(String[] args) {
        check(90, -1, 0, 90);    // 平放拍流程卡
        check(90, 0, 0, 90);
        check(90, 90, 0, 180);
        check(90, 180, 0, 270);
        check(90, 270, 0, 0);    // 横拍
        check(90, 359, 0, 90);
        check(90, 44, 0, 90);
        check(90, 45, 0, 180);
        check(270, 0, 0, 270);   // 后摄安装方向不同
        check(0, -1, 270, 90);   // 原生横屏平板锁到竖屏
        check(270, -1, 180, 90);
        System.out.println("PASS: 11 camera angles");
    }
}
