import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import com.yinjia.mes.service.FinishCardRenderer;
import com.yinjia.mes.service.FinishCardRenderer.Card;
import com.yinjia.mes.service.FinishCardRenderer.Paper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Map;

/** 用现场样张文字与虚构箱码校验两种走纸尺寸，样张没有对应的业务记录。 */
public class VerifyFinishCard {
    static String decode(BufferedImage image) throws Exception {
        int w=image.getWidth(), h=image.getHeight();
        int[] rgb=image.getRGB(0,0,w,h,null,0,w);
        var bitmap=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(w,h,rgb)));
        try {
            return new QRCodeReader().decode(bitmap,Map.of(DecodeHintType.TRY_HARDER,true)).getText();
        } catch (NotFoundException e) {
            return null;
        }
    }

    static BufferedImage png(String data) throws Exception {
        return ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(data.split(",",2)[1])));
    }

    public static void main(String[] args) throws Exception {
        var dir=Path.of(args[0]);
        var card=new Card("S031","28复合/大T33","28*12*178",LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-08"));
        for (Paper paper : Paper.values()) {
            for (boolean qr : new boolean[]{true,false}) {
                int qty=25;
                String code=qr ? "SAMPLE:0123456789ABCDEF0123456789ABCD:25" : null;
                var image=png(FinishCardRenderer.image(card,qty,paper,code));
                String name=paper.width+"x"+paper.height+(qr?"-qr":"-original");
                if (image.getWidth()!=paper.width*12 || image.getHeight()!=paper.height*12 ||
                     !java.util.Objects.equals(code,decode(image))) throw new AssertionError(name);
                ImageIO.write(image,"png",dir.resolve(name+".png").toFile());
                System.out.printf("%s %dx%d PASS%n",name,image.getWidth(),image.getHeight());
            }
        }
    }
}
