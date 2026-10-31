-- AlterTable
ALTER TABLE "usuario" ALTER COLUMN "password_hash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "codigo_ingreso" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "codigo_hash" VARCHAR(100) NOT NULL,
    "expira" TIMESTAMP(3) NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "usado" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigo_ingreso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "codigo_ingreso_usuario_id_usado_idx" ON "codigo_ingreso"("usuario_id", "usado");

-- AddForeignKey
ALTER TABLE "codigo_ingreso" ADD CONSTRAINT "codigo_ingreso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
