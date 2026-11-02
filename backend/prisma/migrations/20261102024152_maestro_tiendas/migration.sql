-- AlterTable
ALTER TABLE "tienda" ADD COLUMN     "gerente_ventas" VARCHAR(80),
ADD COLUMN     "jefe_zona" VARCHAR(80),
ALTER COLUMN "centro_beneficio" DROP NOT NULL;

-- CreateTable
CREATE TABLE "carga_maestro" (
    "id" SERIAL NOT NULL,
    "tipo" VARCHAR(5) NOT NULL,
    "archivo" VARCHAR(120) NOT NULL,
    "resumen" JSONB NOT NULL,
    "autor_id" INTEGER NOT NULL,
    "cargada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carga_maestro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cambio_tienda" (
    "id" SERIAL NOT NULL,
    "tienda_id" INTEGER NOT NULL,
    "carga_id" INTEGER,
    "autor_id" INTEGER,
    "campo" VARCHAR(20) NOT NULL,
    "anterior" VARCHAR(150),
    "nuevo" VARCHAR(150),
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambio_tienda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ubicacion_por_confirmar" (
    "id" SERIAL NOT NULL,
    "tienda_id" INTEGER NOT NULL,
    "carga_id" INTEGER NOT NULL,
    "campo" VARCHAR(12) NOT NULL,
    "anterior" VARCHAR(120) NOT NULL,
    "propuesta" VARCHAR(120) NOT NULL,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'pendiente',
    "detectada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelta_por_id" INTEGER,
    "resuelta_en" TIMESTAMP(3),

    CONSTRAINT "ubicacion_por_confirmar_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "carga_maestro_tipo_cargada_en_idx" ON "carga_maestro"("tipo", "cargada_en");

-- CreateIndex
CREATE INDEX "cambio_tienda_tienda_id_fecha_idx" ON "cambio_tienda"("tienda_id", "fecha");

-- CreateIndex
CREATE INDEX "cambio_tienda_fecha_idx" ON "cambio_tienda"("fecha");

-- CreateIndex
CREATE INDEX "ubicacion_por_confirmar_estado_idx" ON "ubicacion_por_confirmar"("estado");

-- CreateIndex
CREATE INDEX "ubicacion_por_confirmar_tienda_id_campo_idx" ON "ubicacion_por_confirmar"("tienda_id", "campo");

-- AddForeignKey
ALTER TABLE "carga_maestro" ADD CONSTRAINT "carga_maestro_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_tienda" ADD CONSTRAINT "cambio_tienda_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_tienda" ADD CONSTRAINT "cambio_tienda_carga_id_fkey" FOREIGN KEY ("carga_id") REFERENCES "carga_maestro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_tienda" ADD CONSTRAINT "cambio_tienda_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ubicacion_por_confirmar" ADD CONSTRAINT "ubicacion_por_confirmar_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ubicacion_por_confirmar" ADD CONSTRAINT "ubicacion_por_confirmar_carga_id_fkey" FOREIGN KEY ("carga_id") REFERENCES "carga_maestro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ubicacion_por_confirmar" ADD CONSTRAINT "ubicacion_por_confirmar_resuelta_por_id_fkey" FOREIGN KEY ("resuelta_por_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
