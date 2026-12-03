SELECT 单据编号, 生产量, 不合格品数量, 不合格品比例 FROM qc_bhc WHERE 单据编号 = N'BHC-2026-12-0004';
SELECT 单据编号, 生产量, 不合格品数量, 不合格品比例 FROM qc_bhc_cp ORDER BY id DESC;
