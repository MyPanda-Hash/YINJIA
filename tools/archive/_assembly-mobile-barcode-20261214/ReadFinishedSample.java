import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.io.File;
import javax.imageio.ImageIO;

/** 从测试组件截图反读二维码，无打印机、无接口写入。 */
class ReadFinishedSample {
    public static void main(String[] args) throws Exception {
        var image = ImageIO.read(new File(args[0]));
        int w = image.getWidth(), h = image.getHeight();
        var pixels = new RGBLuminanceSource(w, h, image.getRGB(0, 0, w, h, null, 0, w));
        var result = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(pixels)));
        System.out.println(result.getText());
        if (!"TEST-FG|20261214".equals(result.getText())) {
            throw new AssertionError("成品样签码内容有变");
        }
    }
}
