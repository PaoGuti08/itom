-- AlterTable
ALTER TABLE "activo" ADD COLUMN     "regional_id" INTEGER;

-- AlterTable
ALTER TABLE "movimiento" ADD COLUMN     "regional_destino_id" INTEGER,
ADD COLUMN     "regional_origen_id" INTEGER;

-- CreateIndex
CREATE INDEX "activo_regional_id_idx" ON "activo"("regional_id");

-- AddForeignKey
ALTER TABLE "activo" ADD CONSTRAINT "activo_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_regional_origen_id_fkey" FOREIGN KEY ("regional_origen_id") REFERENCES "regional"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_regional_destino_id_fkey" FOREIGN KEY ("regional_destino_id") REFERENCES "regional"("id") ON DELETE SET NULL ON UPDATE CASCADE;
