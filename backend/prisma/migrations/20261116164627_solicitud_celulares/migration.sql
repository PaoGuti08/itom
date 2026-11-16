-- CreateEnum
CREATE TYPE "TipoSolicitudCelular" AS ENUM ('ingreso', 'reemplazo', 'renovacion', 'encargo_ascenso', 'hurto_perdida', 'cambio_jd');

-- CreateEnum
CREATE TYPE "TipoActivacionSim" AS ENUM ('nueva', 'reposicion');

-- CreateEnum
CREATE TYPE "EstadoSolicitudCelular" AS ENUM ('borrador', 'enviada', 'aprobada', 'denegada', 'en_lote', 'despachada');

-- CreateTable
CREATE TABLE "solicitud_celular" (
    "id" SERIAL NOT NULL,
    "estado" "EstadoSolicitudCelular" NOT NULL DEFAULT 'borrador',
    "regional_id" INTEGER,
    "usuario_correo" VARCHAR(120),
    "es_celular_area" BOOLEAN NOT NULL DEFAULT false,
    "area_nombre" VARCHAR(80),
    "cargo" VARCHAR(80),
    "ticket" VARCHAR(30),
    "tipo" "TipoSolicitudCelular",
    "deuda" BOOLEAN NOT NULL DEFAULT false,
    "activa_sim" BOOLEAN NOT NULL DEFAULT false,
    "tipo_activacion" "TipoActivacionSim",
    "cedula" VARCHAR(12),
    "iccid" VARCHAR(22),
    "garantia_vigente" BOOLEAN,
    "modelo_anterior" VARCHAR(60),
    "serial_anterior" VARCHAR(40),
    "imei_anterior" VARCHAR(15),
    "responsable_anterior" VARCHAR(120),
    "diagnostico" VARCHAR(80),
    "observaciones" VARCHAR(500),
    "soportes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "verificacion" JSONB NOT NULL DEFAULT '{}',
    "motivo_denegacion" VARCHAR(60),
    "comentario_denegacion" VARCHAR(300),
    "fecha_envio" TIMESTAMP(3),
    "revisada_por_id" INTEGER,
    "revisada_en" TIMESTAMP(3),
    "lote_id" INTEGER,
    "guia_despacho" VARCHAR(40),
    "despachada_en" TIMESTAMP(3),
    "creado_por_id" INTEGER NOT NULL,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "solicitud_celular_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lote_celulares" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "fecha" DATE NOT NULL,
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lote_celulares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "solicitud_celular_usuario_correo_idx" ON "solicitud_celular"("usuario_correo");

-- CreateIndex
CREATE INDEX "solicitud_celular_estado_idx" ON "solicitud_celular"("estado");

-- CreateIndex
CREATE INDEX "solicitud_celular_lote_id_idx" ON "solicitud_celular"("lote_id");

-- CreateIndex
CREATE UNIQUE INDEX "lote_celulares_nombre_key" ON "lote_celulares"("nombre");

-- AddForeignKey
ALTER TABLE "solicitud_celular" ADD CONSTRAINT "solicitud_celular_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud_celular" ADD CONSTRAINT "solicitud_celular_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud_celular" ADD CONSTRAINT "solicitud_celular_revisada_por_id_fkey" FOREIGN KEY ("revisada_por_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud_celular" ADD CONSTRAINT "solicitud_celular_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote_celulares"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_celulares" ADD CONSTRAINT "lote_celulares_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
