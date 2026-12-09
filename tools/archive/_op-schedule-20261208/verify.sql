SELECT 工序编码, 工序名称, 默认车间, 参与排产 FROM dbo.bs_op WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id;
SELECT panel_code, col_name, data_type, place, seq, visible FROM yj_field WHERE panel_code='OP' AND col_name=N'参与排产';
SELECT scope, ref_key, locale, text FROM yj_translation WHERE scope='field' AND ref_key=N'参与排产';
