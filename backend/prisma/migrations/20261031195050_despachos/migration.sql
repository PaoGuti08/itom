-- CreateEnum
CREATE TYPE "OrigenCompra" AS ENUM ('mayorista', 'compra_directa', 'caja_menor');

-- CreateEnum
CREATE TYPE "EstadoRecepcion" AS ENUM ('pendiente', 'recibido', 'danado', 'faltante');

-- AlterTable
ALTER TABLE "activo" ADD COLUMN     "origen" "OrigenCompra";

-- CreateTable
CREATE TABLE "despacho" (
    "id" SERIAL NOT NULL,
    "guia" VARCHAR(40) NOT NULL,
    "fecha_despacho" DATE NOT NULL,
    "origen" "OrigenCompra" NOT NULL,
    "regional_id" INTEGER NOT NULL,
    "sede_id" INTEGER NOT NULL,
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "despacho_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "despacho_item" (
    "id" SERIAL NOT NULL,
    "despacho_id" INTEGER NOT NULL,
    "modelo_id" INTEGER NOT NULL,
    "serial" VARCHAR(40) NOT NULL,
    "estado" "EstadoRecepcion" NOT NULL DEFAULT 'pendiente',
    "sin_danos" BOOLEAN,
    "funciona" BOOLEAN,
    "accesorios_completos" BOOLEAN,
    "observaciones" VARCHAR(500),
    "recibido_por_id" INTEGER,
    "fecha_recepcion" DATE,
    "activo_id" INTEGER,

    CONSTRAINT "despacho_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificacion" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "mensaje" VARCHAR(500) NOT NULL,
    "enlace" VARCHAR(200),
    "leida" BOOLEAN NOT NULL DEFAULT false,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingreso" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ingreso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "despacho_regional_id_guia_key" ON "despacho"("regional_id", "guia");

-- CreateIndex
CREATE UNIQUE INDEX "despacho_item_activo_id_key" ON "despacho_item"("activo_id");

-- CreateIndex
CREATE INDEX "despacho_item_despacho_id_idx" ON "despacho_item"("despacho_id");

-- CreateIndex
CREATE INDEX "despacho_item_serial_idx" ON "despacho_item"("serial");

-- CreateIndex
CREATE INDEX "notificacion_usuario_id_leida_idx" ON "notificacion"("usuario_id", "leida");

-- CreateIndex
CREATE INDEX "ingreso_fecha_idx" ON "ingreso"("fecha");

-- AddForeignKey
ALTER TABLE "despacho" ADD CONSTRAINT "despacho_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despacho" ADD CONSTRAINT "despacho_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despacho" ADD CONSTRAINT "despacho_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despacho_item" ADD CONSTRAINT "despacho_item_despacho_id_fkey" FOREIGN KEY ("despacho_id") REFERENCES "despacho"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despacho_item" ADD CONSTRAINT "despacho_item_modelo_id_fkey" FOREIGN KEY ("modelo_id") REFERENCES "modelo_equipo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despacho_item" ADD CONSTRAINT "despacho_item_recibido_por_id_fkey" FOREIGN KEY ("recibido_por_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despacho_item" ADD CONSTRAINT "despacho_item_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingreso" ADD CONSTRAINT "ingreso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
