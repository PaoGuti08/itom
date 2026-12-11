-- CreateEnum
CREATE TYPE "MotivoSolicitud" AS ENUM ('ingreso', 'deuda', 'renovacion_obsolescencia', 'cambio_herramientas', 'encargo_ascenso', 'hurto_perdida', 'reemplazo');

-- CreateEnum
CREATE TYPE "EstadoSolicitud" AS ENUM ('abierta', 'en_compra', 'recibida', 'cerrada', 'anulada');

-- CreateTable
CREATE TABLE "solicitud" (
    "id" SERIAL NOT NULL,
    "ticket" VARCHAR(20) NOT NULL,
    "regional_id" INTEGER NOT NULL,
    "tienda_id" INTEGER,
    "tipo_equipo_id" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "motivo" "MotivoSolicitud" NOT NULL,
    "usuario_destino" VARCHAR(120),
    "cargo" VARCHAR(80),
    "activo_actual_id" INTEGER,
    "diagnostico" VARCHAR(200),
    "estado" "EstadoSolicitud" NOT NULL DEFAULT 'abierta',
    "fecha" DATE NOT NULL,
    "orden_compra_id" INTEGER,
    "observaciones" VARCHAR(500),
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitud_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orden_compra" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "proveedor" VARCHAR(120) NOT NULL,
    "fecha" DATE NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orden_compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entrega_solicitud" (
    "id" SERIAL NOT NULL,
    "solicitud_id" INTEGER NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "fecha_recepcion" DATE NOT NULL,
    "fecha_entrega" DATE,
    "acta_firmada" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "entrega_solicitud_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "solicitud_regional_id_idx" ON "solicitud"("regional_id");

-- CreateIndex
CREATE INDEX "solicitud_estado_idx" ON "solicitud"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "solicitud_ticket_tipo_equipo_id_key" ON "solicitud"("ticket", "tipo_equipo_id");

-- CreateIndex
CREATE UNIQUE INDEX "orden_compra_numero_key" ON "orden_compra"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "entrega_solicitud_activo_id_key" ON "entrega_solicitud"("activo_id");

-- CreateIndex
CREATE INDEX "entrega_solicitud_solicitud_id_idx" ON "entrega_solicitud"("solicitud_id");

-- AddForeignKey
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_tipo_equipo_id_fkey" FOREIGN KEY ("tipo_equipo_id") REFERENCES "tipo_equipo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_activo_actual_id_fkey" FOREIGN KEY ("activo_actual_id") REFERENCES "activo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_orden_compra_id_fkey" FOREIGN KEY ("orden_compra_id") REFERENCES "orden_compra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud" ADD CONSTRAINT "solicitud_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entrega_solicitud" ADD CONSTRAINT "entrega_solicitud_solicitud_id_fkey" FOREIGN KEY ("solicitud_id") REFERENCES "solicitud"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entrega_solicitud" ADD CONSTRAINT "entrega_solicitud_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas del diseño (RN03 e integridad general)
ALTER TABLE "solicitud" ADD CONSTRAINT "ck_solicitud_cantidad" CHECK (cantidad > 0);
ALTER TABLE "solicitud" ADD CONSTRAINT "ck_solicitud_ticket" CHECK (length(trim(ticket)) > 0);
ALTER TABLE "entrega_solicitud" ADD CONSTRAINT "ck_entrega_fechas" CHECK (fecha_entrega IS NULL OR fecha_entrega >= fecha_recepcion);
