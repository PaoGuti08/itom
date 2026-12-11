-- Reglas de integridad que Prisma no expresa en schema.prisma (Tabla 19 del documento).
-- Vienen del primer incremento y se ajustaron al modelo vigente (28 tablas).

-- 1. Serial e IMEI normalizados: mayúsculas y sin espacios, venga el dato de la API, de un despacho o de SQL directo.
CREATE OR REPLACE FUNCTION fn_activo_normalizar() RETURNS trigger AS $$
BEGIN
  NEW.serial := upper(regexp_replace(NEW.serial, '\s', '', 'g'));
  IF NEW.imei IS NOT NULL THEN
    NEW.imei := regexp_replace(NEW.imei, '\s', '', 'g');
    IF NEW.imei = '' THEN NEW.imei := NULL; END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_activo_normalizar
  BEFORE INSERT OR UPDATE ON activo
  FOR EACH ROW EXECUTE FUNCTION fn_activo_normalizar();

ALTER TABLE activo ADD CONSTRAINT ck_activo_serial_no_vacio CHECK (length(serial) > 0);
ALTER TABLE activo ADD CONSTRAINT ck_activo_imei_15_digitos CHECK (imei IS NULL OR imei ~ '^[0-9]{15}$');
ALTER TABLE activo ADD CONSTRAINT ck_activo_garantia
  CHECK (fin_garantia IS NULL OR inicio_garantia IS NULL OR fin_garantia >= inicio_garantia);

-- 2. Todo movimiento que no sea la entrada exige una entrada previa del mismo activo.
CREATE OR REPLACE FUNCTION fn_movimiento_requiere_entrada() RETURNS trigger AS $$
BEGIN
  IF NEW.tipo <> 'entrada' AND NOT EXISTS (
       SELECT 1 FROM movimiento m
        WHERE m.activo_id = NEW.activo_id
          AND m.tipo = 'entrada'
          AND m.fecha <= NEW.fecha
          AND m.id IS DISTINCT FROM NEW.id) THEN
    RAISE EXCEPTION 'ITOM_SIN_ENTRADA: el activo % no tiene un movimiento de entrada previo; no se permite %',
      NEW.activo_id, NEW.tipo
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_movimiento_requiere_entrada
  BEFORE INSERT OR UPDATE ON movimiento
  FOR EACH ROW EXECUTE FUNCTION fn_movimiento_requiere_entrada();

-- 3. Otras restricciones CHECK
ALTER TABLE tienda ADD CONSTRAINT ck_tienda_puestos_pos CHECK (puestos_pos IS NULL OR puestos_pos >= 0);
ALTER TABLE tienda ADD CONSTRAINT ck_tienda_fechas
  CHECK (fecha_cierre IS NULL OR fecha_apertura IS NULL OR fecha_cierre >= fecha_apertura);
ALTER TABLE novedad_pos ADD CONSTRAINT ck_novedad_pos_numero CHECK (pos >= 1);

-- 4. Candidatos a renovación: garantía o leasing vencidos, o más de 5 años desde la compra.
CREATE OR REPLACE VIEW v_candidatos_renovacion AS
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
       a.fin_garantia,
       a.fin_leasing,
       (a.fin_garantia IS NOT NULL AND a.fin_garantia <= CURRENT_DATE)                      AS garantia_vencida,
       (a.fin_leasing IS NOT NULL AND a.fin_leasing <= CURRENT_DATE)                        AS leasing_vencido,
       (a.fecha_compra IS NOT NULL AND a.fecha_compra < CURRENT_DATE - INTERVAL '5 years')  AS mayor_5_anios
  FROM activo a
  JOIN modelo_equipo m ON m.id = a.modelo_id
  JOIN tipo_equipo te ON te.id = m.tipo_id
  LEFT JOIN regional r ON r.id = a.regional_id
  LEFT JOIN tienda t ON t.id = a.tienda_id
 WHERE a.estado <> 'retirado'
   AND (a.fin_garantia <= CURRENT_DATE
     OR a.fin_leasing <= CURRENT_DATE
     OR a.fecha_compra < CURRENT_DATE - INTERVAL '5 years');

-- 5. Un activo o un movimiento nunca pierde su tienda, sede o regional: no se puede borrar
--    una tienda, una sede o una regional que tenga activos o historial (antes quedaban en NULL).
ALTER TABLE "activo" DROP CONSTRAINT "activo_tienda_id_fkey";
ALTER TABLE "activo" ADD CONSTRAINT "activo_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "activo" DROP CONSTRAINT "activo_sede_id_fkey";
ALTER TABLE "activo" ADD CONSTRAINT "activo_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "activo" DROP CONSTRAINT "activo_regional_id_fkey";
ALTER TABLE "activo" ADD CONSTRAINT "activo_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento" DROP CONSTRAINT "movimiento_tienda_origen_id_fkey";
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_tienda_origen_id_fkey" FOREIGN KEY ("tienda_origen_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento" DROP CONSTRAINT "movimiento_tienda_destino_id_fkey";
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_tienda_destino_id_fkey" FOREIGN KEY ("tienda_destino_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento" DROP CONSTRAINT "movimiento_sede_origen_id_fkey";
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_sede_origen_id_fkey" FOREIGN KEY ("sede_origen_id") REFERENCES "sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento" DROP CONSTRAINT "movimiento_sede_destino_id_fkey";
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_sede_destino_id_fkey" FOREIGN KEY ("sede_destino_id") REFERENCES "sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento" DROP CONSTRAINT "movimiento_regional_origen_id_fkey";
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_regional_origen_id_fkey" FOREIGN KEY ("regional_origen_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento" DROP CONSTRAINT "movimiento_regional_destino_id_fkey";
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_regional_destino_id_fkey" FOREIGN KEY ("regional_destino_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
