SELECT COUNT(*) AS n FROM yj_field WHERE panel_code=N'FINISH_IN';
SELECT '--- a' AS x;
SELECT label, col_name, place, seq, visible, hidden FROM yj_field WHERE panel_code=N'FINISH_IN' AND col_name=N'批号';
SELECT '--- b' AS x;
SELECT panel_code, label, col_name, place, seq FROM yj_field WHERE col_name=N'批号';
