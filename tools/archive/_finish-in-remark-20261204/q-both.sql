SELECT panel_code,
       MAX(CASE WHEN place LIKE '%header%' THEN 1 ELSE 0 END) AS 有表头,
       MAX(CASE WHEN place LIKE '%detail%' THEN 1 ELSE 0 END) AS 有明细,
       COUNT(*) AS 行数
FROM yj_field WHERE label=N'备注'
GROUP BY panel_code HAVING MAX(CASE WHEN place LIKE '%header%' THEN 1 ELSE 0 END)=1
      AND MAX(CASE WHEN place LIKE '%detail%' THEN 1 ELSE 0 END)=1;
