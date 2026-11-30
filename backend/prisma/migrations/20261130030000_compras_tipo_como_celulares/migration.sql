-- La solicitud de compra se maneja igual que la de celulares: tipo (no motivo), deuda aparte y soportes del ticket.
CREATE TYPE "TipoSolicitud" AS ENUM ('ingreso', 'reemplazo', 'encargo_ascenso', 'hurto_perdida', 'cambio_jd', 'renovacion_obsolescencia');

ALTER TABLE "solicitud"
  ADD COLUMN "tipo" "TipoSolicitud",
  ADD COLUMN "deuda" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "soportes" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "solicitud" SET
  "deuda" = ("motivo" = 'deuda'),
  "tipo" = (CASE "motivo"::text
              WHEN 'deuda' THEN 'ingreso'
              WHEN 'cambio_herramientas' THEN 'cambio_jd'
              ELSE "motivo"::text END)::"TipoSolicitud";

ALTER TABLE "solicitud" ALTER COLUMN "tipo" SET NOT NULL;
ALTER TABLE "solicitud" DROP COLUMN "motivo";
DROP TYPE "MotivoSolicitud";
