-- CreateEnum
CREATE TYPE "ClasificacionPos" AS ENUM ('nuevo', 'persistente', 'recuperado');

-- CreateTable
CREATE TABLE "corte_pos" (
    "id" SERIAL NOT NULL,
    "fecha_hora" TIMESTAMP(3) NOT NULL,
    "archivo" VARCHAR(255) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corte_pos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "novedad_pos" (
    "id" SERIAL NOT NULL,
    "tienda_id" INTEGER NOT NULL,
    "pos" INTEGER NOT NULL,
    "estado_monitoreo" VARCHAR(20) NOT NULL,
    "abierta" BOOLEAN NOT NULL DEFAULT true,
    "primer_corte_id" INTEGER NOT NULL,
    "ultimo_corte_id" INTEGER NOT NULL,
    "recuperada_corte_id" INTEGER,
    "causa" VARCHAR(120),
    "ticket" VARCHAR(20),
    "responsable" VARCHAR(120),
    "observaciones" VARCHAR(300),
    "editado_por_id" INTEGER,
    "editado_en" TIMESTAMP(3),

    CONSTRAINT "novedad_pos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_corte" (
    "corte_id" INTEGER NOT NULL,
    "novedad_id" INTEGER NOT NULL,
    "clasificacion" "ClasificacionPos" NOT NULL,

    CONSTRAINT "detalle_corte_pkey" PRIMARY KEY ("corte_id","novedad_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "corte_pos_fecha_hora_key" ON "corte_pos"("fecha_hora");

-- CreateIndex
CREATE INDEX "novedad_pos_abierta_tienda_id_pos_idx" ON "novedad_pos"("abierta", "tienda_id", "pos");

-- AddForeignKey
ALTER TABLE "corte_pos" ADD CONSTRAINT "corte_pos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedad_pos" ADD CONSTRAINT "novedad_pos_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedad_pos" ADD CONSTRAINT "novedad_pos_primer_corte_id_fkey" FOREIGN KEY ("primer_corte_id") REFERENCES "corte_pos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedad_pos" ADD CONSTRAINT "novedad_pos_ultimo_corte_id_fkey" FOREIGN KEY ("ultimo_corte_id") REFERENCES "corte_pos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedad_pos" ADD CONSTRAINT "novedad_pos_recuperada_corte_id_fkey" FOREIGN KEY ("recuperada_corte_id") REFERENCES "corte_pos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "novedad_pos" ADD CONSTRAINT "novedad_pos_editado_por_id_fkey" FOREIGN KEY ("editado_por_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_corte" ADD CONSTRAINT "detalle_corte_corte_id_fkey" FOREIGN KEY ("corte_id") REFERENCES "corte_pos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_corte" ADD CONSTRAINT "detalle_corte_novedad_id_fkey" FOREIGN KEY ("novedad_id") REFERENCES "novedad_pos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
