SELECT id, label, col_name, place, seq, visible, hidden FROM yj_field WHERE panel_code=N'FINISH_IN' AND label LIKE N'%批%' ORDER BY id;
SELECT '--- panel fields order' AS x;
