SET NOCOUNT ON;
SELECT locale, COUNT(*) n FROM yj_translation GROUP BY locale ORDER BY locale;
GO
