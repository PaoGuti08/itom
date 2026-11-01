-- AlterTable
ALTER TABLE "novedad_pos" ADD COLUMN     "formato" VARCHAR(80),
ADD COLUMN     "host" VARCHAR(120),
ADD COLUMN     "numero" VARCHAR(20);

-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "inactivo_definitivo_en" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "envio_informe_pos" (
    "id" SERIAL NOT NULL,
    "corte_id" INTEGER NOT NULL,
    "tipo" VARCHAR(10) NOT NULL,
    "asunto" VARCHAR(120) NOT NULL,
    "saludo" VARCHAR(300) NOT NULL,
    "destinatarios" INTEGER NOT NULL,
    "message_id" VARCHAR(255),
    "enviado_por_id" INTEGER NOT NULL,
    "enviado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "envio_informe_pos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "envio_informe_pos_corte_id_key" ON "envio_informe_pos"("corte_id");

-- AddForeignKey
ALTER TABLE "envio_informe_pos" ADD CONSTRAINT "envio_informe_pos_corte_id_fkey" FOREIGN KEY ("corte_id") REFERENCES "corte_pos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_informe_pos" ADD CONSTRAINT "envio_informe_pos_enviado_por_id_fkey" FOREIGN KEY ("enviado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
