package com.yinjia.mes.service;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.util.Base64;
import java.util.List;
import java.util.Map;

/** 无数据库的打印站任务测试。将 PNG 反扫，验证组装与混料的商品码。 */
public class WoBomQrTest {
    private static String decode(Object url) throws Exception {
        String b64 = ((String) url).substring("data:image/png;base64,".length());
        var image = ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(b64)));
        int w = image.getWidth(), h = image.getHeight();
        var source = new RGBLuminanceSource(w, h, image.getRGB(0, 0, w, h, null, 0, w));
        return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
    }

    public static void main(String[] args) throws Exception {
        var service = new WoBomSheetService(null, null, null);
        for (String kind : List.of("组装", "混料")) {
            String code = "组装".equals(kind) ? "00017**TB" : "YJ-料-A";
            var row = Map.of("子件编码", "00017**TB", "物料编号", "YJ-料-A", "批号", "PC0000", "标准用量", "3");
            var columns = List.of(Map.of("键", "行序"), Map.of("键", "子件编码"));
            Map<String, Object> verified = Map.of("清单类型", kind, "纸面", Map.of("列", columns),
                    "明细", List.of(row, row, Map.of("子件编码", " ", "物料编号", "")));
            String original = WoBomSheetService.signature(verified);
            var job = service.stationTable(verified);
            if (!original.equals(WoBomSheetService.signature(verified))) throw new AssertionError("预览被修改");
            var cols = (List<?>) ((Map<?, ?>) job.get("纸面")).get("列");
            if (!"二维码".equals(((Map<?, ?>) cols.get(1)).get("键"))) throw new AssertionError(cols);
            var rows = (List<?>) job.get("明细");
            if (rows.size() != 3 || ((Map<?, ?>) rows.get(2)).containsKey("二维码图")) throw new AssertionError("空编码");
            for (int i = 0; i < 2; i++) {
                String text = decode(((Map<?, ?>) rows.get(i)).get("二维码图"));
                if (!text.equals("0@" + code)) throw new AssertionError(text);
            }
        }
        System.out.println("[PASS] WoBomQrTest");
    }
}
