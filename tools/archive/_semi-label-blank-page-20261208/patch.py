# -*- coding: utf-8 -*-
"""
把「标识卡偶数页出现空页」的修复打进两份打印代理脚本。

原始文件:UTF-8 带 BOM + CRLF。读的时候用 utf-8-sig,写回时手写 BOM + 保持 CRLF,
保证除目标函数外的字节完全不变(PS 脚本被 BOM/换行改动会让 git diff 全文件变红)。

根因:System.Drawing.Printing 完全按 DefaultPageSettings.PaperSize 分页,不看驱动实际纸宽。
     驱动纸型与名义 100×120mm 差一点点,一张标签画完还剩一丁点纸 ⇒ 引擎多出一页白纸,
     n 张标签 = 2n 页,空页全落在偶数位。
修法:① 先按尺寸(容差 3mm)在驱动纸型里认一张,认不到才自建 —— 让引擎分页高度 = 我们画的框;
     ② 绘制坐标一律用本页实际尺寸($e.PageSettings.PaperSize)+ 可打印区原点(HardMarginX/Y);
     ③ 越界分支显式 $e.HasMorePages = $false(只 return 会沿用上一轮的 $true ⇒ 无限续页)。
"""
import io
import sys

BOM = b'\xef\xbb\xbf'
OLD_SIGN = "    $doc.DocumentName = 'YINJIA-MES 半成品标识卡'\r\n"
OLD_TAIL = "            if (($idx + 1) -lt $all.Count) { $e.HasMorePages = $true }\r\n"

NEW_PAPER = '''    $doc.DocumentName = 'YINJIA-MES 半成品标识卡'
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController

    # 🔴🔴 2026-12-08 用户报障:「标识卡打印,**偶数页会出现空页**」—— 根因就在下面这段纸型设置。
    #
    #   System.Drawing 的打印引擎**完全按 `DefaultPageSettings.PaperSize` 分页**,不看驱动实际纸宽:
    #   驱动里装的标签纸(100×120mm)与这里设的值只要差一点点,一张标签画完还剩一丁点"纸",
    #   引擎就当成多出一页 ⇒ **一张标签 = 两页,第二页全白**;n 张标签 = 2n 页,空页全在偶数位。
    #   现场三种情况都会踩:
    #     ① 自定义 `PaperSize` 被驱动丢掉(和 2026-11-02「Print to PDF 丢自定义纸型」同一个坑),
    #        引擎退回默认纸(A4 高 1169),而内容只有 472 ⇒ 每张标签后必然多一张白页;
    #     ② 驱动里的标签纸叫「100 x 120 mm」/「100×120」,不等于我们拼的 `100x120mm` ⇒ 走自建大小;
    #     ③ 驱动纸型与名义 100×120mm 不同批(实际 99.6×118)⇒ 高度超一点点,断成两页。
    #
    #   ⇒ 改成:**先按尺寸(容差 3mm)在驱动纸型里认一张,认不到才自建**,再用
    #     `HardMarginX/Y`(单位 1/100 英寸)反推**可打印区**,绘制坐标换算到可打印区原点。
    #     这样做的好处:① 引擎分页高度 = 驱动纸型高度 = 我们画的框,不会"差一点";② 打印机物理
    #     不可打印边(热敏机常见 2~3mm)不会把右边框和右下角二维码裁掉。
    $script:semiPageW = [double]($LabelW * 100.0 / 25.4)   # 1/100 英寸
    $script:semiPageH = [double]($LabelH * 100.0 / 25.4)
    $script:semiOX = 0.0
    $script:semiOY = 0.0
    try {
        $tol = 300 / 25.4     # 3mm 容差(1/100 英寸)
        $ps = $doc.PrinterSettings.PaperSizes |
              Where-Object { ($_.Width -gt 0) -and ($_.Height -gt 0) -and
                             ([Math]::Abs($_.Width  - $script:semiPageW) -le $tol) -and
                             ([Math]::Abs($_.Height - $script:semiPageH) -le $tol) } |
              Select-Object -First 1
        if (-not $ps) {
            # 先按名字找(既有 `100x120mm` 也认「100 x 120 mm」「100×120」)
            $wantName = ("{0}x{1}mm" -f [int]$LabelW, [int]$LabelH)
            $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.PaperName -eq $wantName } | Select-Object -First 1
        }
        if ($ps) {
            $doc.DefaultPageSettings.PaperSize = $ps
            $script:semiPageW = [double]$ps.Width
            $script:semiPageH = [double]$ps.Height
            Say ("[标识卡] 用驱动纸型「{0}」({1}×{2} / 1-100in)" -f $ps.PaperName, $ps.Width, $ps.Height) 'DarkGray'
        } else {
            $raw = New-Object System.Drawing.Printing.PaperSize($wantName, [int]$script:semiPageW, [int]$script:semiPageH)
            $doc.DefaultPageSettings.PaperSize = $raw
            Say ("[标识卡] 驱动里没有 {0}×{1}mm 的纸型,按自建纸型打印(驱动若不认,会出现每张后面多一页白纸 ⇒ 请先在驱动里新建这张标签纸)" -f [int]$LabelW, [int]$LabelH) 'Yellow'
        }
        $doc.DefaultPageSettings.Landscape = $false
        $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
        # 可打印区原点(1/100 英寸)。取不到(老驱动返回负数/0)就按 0 —— 与改动前一致。
        $hmx = 0.0; $hmy = 0.0
        try { $hmx = [double]$doc.DefaultPageSettings.HardMarginX } catch { }
        try { $hmy = [double]$doc.DefaultPageSettings.HardMarginY } catch { }
        if ($hmx -gt 0 -and $hmx -lt ($script:semiPageW / 2)) { $script:semiOX = $hmx }
        if ($hmy -gt 0 -and $hmy -lt ($script:semiPageH / 2)) { $script:semiOY = $hmy }
    } catch {
        Say ("[WARN] 标签纸型设置失败,按默认纸输出: {0}" -f $_.Exception.Message) 'Yellow'
    }
'''


def patch(path: str) -> None:
    with io.open(path, 'rb') as fh:
        raw = fh.read()
    assert raw.startswith(BOM), path + ' 不是 UTF-8 BOM 文件'
    text = raw[len(BOM):].decode('utf-8')

    # ① 纸型设置段:从 DocumentName 那行开始,到 `$script:semiLabels = @($Labels)` 之前
    marker_start = "    $doc.DocumentName = 'YINJIA-MES 半成品标识卡'\r\n"
    marker_end = "    $script:semiLabels = @($Labels)\r\n"
    i = text.index(marker_start)
    j = text.index(marker_end, i)
    old_paper = text[i:j]
    assert 'StandardPrintController' in old_paper, '纸型段没对上'
    text = text[:i] + NEW_PAPER + '\r\n' + text[j:]

    # ② 绘制回调
    rep = [
        # 单位/画布:改成读本页实际尺寸 + 可打印区原点
        (
            "            # 1mm = 100/25.4 hundredths-inch(PrintPage 里 Graphics 的单位就是 hundredths-inch)\r\n"
            "            $u = 100.0 / 25.4\r\n"
            "            $W = $LabelW * $u\r\n"
            "            $H = $LabelH * $u\r\n"
            "            $idx = [int]$script:semiPage\r\n"
            "            $all = @($script:semiLabels)\r\n"
            "            if ($idx -ge $all.Count) { return }\r\n",
            "            # 🔴 绘制坐标一律用**本页实际尺寸**(`$e.PageSettings.PaperSize`),不再假定 100×120mm:\r\n"
            "            #   引擎按驱动纸型分页,若我们照名义尺寸画、纸又比名义大/小一点,就会\"多出半页\"或裁掉右边。\r\n"
            "            #   1/100 英寸 → 本页单位;原点 = 可打印区左上角(`HardMarginX/Y`,见上面纸型那段的注释)。\r\n"
            "            $pw = 0.0; $ph = 0.0\r\n"
            "            try { $pw = [double]$e.PageSettings.PaperSize.Width } catch { }\r\n"
            "            try { $ph = [double]$e.PageSettings.PaperSize.Height } catch { }\r\n"
            "            if ($pw -le 0) { $pw = [double]$script:semiPageW }\r\n"
            "            if ($ph -le 0) { $ph = [double]$script:semiPageH }\r\n"
            "            if ($e.PageSettings.Landscape) { $tmp = $pw; $pw = $ph; $ph = $tmp }\r\n"
            "            $ox = [double]$script:semiOX\r\n"
            "            $oy = [double]$script:semiOY\r\n"
            "            $W = $pw - 2 * $ox\r\n"
            "            $H = $ph - 2 * $oy\r\n"
            "            if ($W -le 0) { $W = $pw; $ox = 0 }\r\n"
            "            if ($H -le 0) { $H = $ph; $oy = 0 }\r\n"
            "            $idx = [int]$script:semiPage\r\n"
            "            $all = @($script:semiLabels)\r\n"
            "            # ⚠ 越界必须**显式关掉**续页:只写 `return` 的话 `HasMorePages` 保持上一轮设的 $true,\r\n"
            "            #   引擎会无限续页(现场表现就是打不完 / 末尾一堆空白页)。\r\n"
            "            if ($idx -ge $all.Count) { $e.HasMorePages = $false; return }\r\n",
        ),
        # 边框
        (
            "            $g.DrawRectangle($pen, 1, 1, ($W - 2), ($H - 2))\r\n",
            "            $g.DrawRectangle($pen, ($ox + 1), ($oy + 1), ($W - 2), ($H - 2))\r\n",
        ),
        # 行定义前插比例说明 + 几何量改成毫米占比
        (
            "            $rows = @(\r\n",
            "            # 版式比例:一律按**毫米占比**折算,换标签纸不用改数字\r\n"
            "            $u = 100.0 / 25.4                       # 1mm = 100/25.4(1/100 英寸)\r\n"
            "            $top = $H * (4 / 120)                   # 上边距 4mm(按 120mm 高占比)\r\n"
            "            $bot = $H * (30 / 120)                  # 底部留给二维码 30mm\r\n"
            "            $padX = $W * (3 / 100)                  # 左右 3mm\r\n"
            "            $rows = @(\r\n",
        ),
        (
            "            $padX = 3 * $u\r\n"
            "            $top = 4 * $u\r\n"
            "            $rowH = [Math]::Floor(($H - $top - (30 * $u)) / $rows.Count)\r\n",
            "            $rowH = [Math]::Floor(($H - $top - $bot) / $rows.Count)\r\n"
            "            if ($rowH -lt 1) { $rowH = 1 }\r\n",
        ),
        (
            "            $kW = 24 * $u\r\n"
            "            $y = $top\r\n",
            "            $kW = $W * (24 / 100)                   # 标签列宽 24mm(按 100mm 宽占比)\r\n"
            "            $y = $oy + $top\r\n",
        ),
        (
            "                $g.DrawString($r.k + ':', $kFont, $black, ($padX + 1), ($y + 2))\r\n"
            "                $vx = $padX + $kW\r\n"
            "                $vw = $W - $vx - $padX - 2\r\n",
            "                $g.DrawString($r.k + ':', $kFont, $black, ($ox + $padX + 1), ($y + 2))\r\n"
            "                $vx = $ox + $padX + $kW\r\n"
            "                $vw = $W - $padX - $kW - $padX - 2\r\n",
        ),
        # 二维码位置
        (
            "                    $qr = 24 * $u\r\n"
            "                    $g.DrawImage($img, ($W - $qr - (3 * $u)), ($H - $qr - (3 * $u)), $qr, $qr)\r\n",
            "                    $qr = $W * (24 / 100)           # 24mm(按 100mm 宽占比)\r\n"
            "                    $g.DrawImage($img, ($ox + $W - $qr - ($W * 3 / 100)), ($oy + $H - $qr - ($H * 3 / 120)), $qr, $qr)\r\n",
        ),
        # 续页
        (
            "            if (($idx + 1) -lt $all.Count) { $e.HasMorePages = $true }\r\n",
            "            $e.HasMorePages = (($idx + 1) -lt $all.Count)\r\n",
        ),
        # 删掉没用的 $mm 定义
        (
            "    $script:semiPage = 0\r\n"
            "    $mm = { param($v) [double]$v }   # 1mm = Graphics 的 1 单位?不 —— 统一用 hundredths-inch 折算\r\n",
            "    $script:semiPage = 0\r\n",
        ),
    ]
    for old, new in rep:
        cnt = text.count(old)
        assert cnt == 1, '替换锚点命中 %d 次(应为 1):%r' % (cnt, old[:70])
        text = text.replace(old, new)

    out = BOM + text.encode('utf-8')
    with io.open(path, 'wb') as fh:
        fh.write(out)
    print('OK  ' + path)


for p in sys.argv[1:]:
    patch(p)
