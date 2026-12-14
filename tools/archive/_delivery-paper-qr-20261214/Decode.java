import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.qrcode.QRCodeReader;
import javax.imageio.ImageIO;
import java.io.File;
import java.util.Map;

class Decode {
    public static void main(String[] args) throws Exception {
        for (String path : args) {
            var image = ImageIO.read(new File(path));
            var bitmap = new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(image)));
            String text = new QRCodeReader().decode(bitmap, Map.of(DecodeHintType.TRY_HARDER, true)).getText();
            String expected = "DEMO-20261214-01@DEMO-001@2600;DEMO-20261214-01@DEMO-002@600"
                + (path.contains("merged-") ? ";DEMO-20261214-02@DEMO-003@500" : "");
            System.out.println(path + " " + text);
            if (!expected.equals(text)) throw new AssertionError(text);
        }
    }
}
