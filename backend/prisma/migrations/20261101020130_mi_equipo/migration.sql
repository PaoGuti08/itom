-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "suspendido_hasta" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "historial_usuario" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "autor_id" INTEGER NOT NULL,
    "accion" VARCHAR(30) NOT NULL,
    "detalle" VARCHAR(200),
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_usuario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "historial_usuario_usuario_id_fecha_idx" ON "historial_usuario"("usuario_id", "fecha");

-- AddForeignKey
ALTER TABLE "historial_usuario" ADD CONSTRAINT "historial_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historial_usuario" ADD CONSTRAINT "historial_usuario_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
