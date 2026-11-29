-- Renovación por obsolescencia: solo los equipos fuera de garantía (confirmado con la gestora).
-- Ya no cuentan el leasing vencido ni los más de 5 años desde la compra.
DROP VIEW IF EXISTS v_candidatos_renovacion;
CREATE VIEW v_candidatos_renovacion AS
SELECT a.id,
       a.serial,
       a.activo_fijo,
       a.estado,
       te.nombre AS tipo_equipo,
       m.fabricante,
       m.modelo,
       r.abreviacion AS regional,
       t.codigo_tienda,
       a.responsable,
       a.fecha_compra,
       a.fin_garantia
  FROM activo a
  JOIN modelo_equipo m ON m.id = a.modelo_id
  JOIN tipo_equipo te ON te.id = m.tipo_id
  LEFT JOIN regional r ON r.id = a.regional_id
  LEFT JOIN tienda t ON t.id = a.tienda_id
 WHERE a.estado <> 'retirado'
   AND a.fin_garantia IS NOT NULL
   AND a.fin_garantia <= CURRENT_DATE;
