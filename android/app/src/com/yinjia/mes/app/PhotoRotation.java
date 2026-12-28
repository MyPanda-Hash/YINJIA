package com.yinjia.mes.app;

/** 后摄原始像素 → 正向 JPEG。设备平放拍纸张、方向不可用时跟随竖屏取景框。 */
final class PhotoRotation {
    private PhotoRotation() {}

    static int clockwise(int sensor, int device, int display) {
        int turn = device < 0 ? 360 - display : ((device + 45) / 90) * 90;
        return (sensor + turn) % 360;
    }
}
