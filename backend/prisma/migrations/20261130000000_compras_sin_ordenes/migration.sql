-- Compras sin órdenes de compra: la gestora revisa cada solicitud regional (aprobada o denegada),
-- igual que las de celulares, y las aprobadas entran en la compra del mes (corte el 15 a las 11:59 p. m.).
ALTER TYPE "EstadoSolicitud" RENAME VALUE 'en_compra' TO 'aprobada';
ALTER TYPE "EstadoSolicitud" ADD VALUE 'denegada' AFTER 'aprobada';

ALTER TABLE "solicitud" ADD COLUMN "motivo_denegacion" VARCHAR(300),
  ADD COLUMN "revisada_por_id" INTEGER,
  ADD COLUMN "revisada_en" TIMESTAMP(3);
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_revisada_por_id_fkey" FOREIGN KEY ("revisada_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Las que tenían orden quedan aprobadas (ya lo estaban: en_compra pasó a aprobada); se quita la orden
ALTER TABLE "solicitud" DROP CONSTRAINT IF EXISTS "solicitud_orden_compra_id_fkey";
ALTER TABLE "solicitud" DROP COLUMN "orden_compra_id";
DROP TABLE "orden_compra";
