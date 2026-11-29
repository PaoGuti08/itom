-- CreateEnum
CREATE TYPE "TipoEnlace" AS ENUM ('principal', 'respaldo', 'satelital');

-- CreateEnum
CREATE TYPE "EstadoServicio" AS ENUM ('en_instalacion', 'activo', 'suspendido', 'cancelado');

-- CreateEnum
CREATE TYPE "MotivoServicio" AS ENUM ('apertura', 'migracion', 'traslado', 'remodelacion');

-- CreateEnum
CREATE TYPE "TipoCaso" AS ENUM ('conectividad', 'mantenimiento');

-- CreateEnum
CREATE TYPE "EstadoCaso" AS ENUM ('abierto', 'en_validacion_operador', 'escalado', 'visita_programada', 'pendiente_tienda', 'solucionado_por_validar', 'cerrado');

-- CreateTable
CREATE TABLE "operador" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,

    CONSTRAINT "operador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_conectividad" (
    "id" SERIAL NOT NULL,
    "operador_id" INTEGER NOT NULL,
    "id_operador" VARCHAR(40) NOT NULL,
    "tienda_id" INTEGER NOT NULL,
    "tipo_enlace" "TipoEnlace" NOT NULL DEFAULT 'principal',
    "estado" "EstadoServicio" NOT NULL DEFAULT 'en_instalacion',
    "motivo" "MotivoServicio",
    "contrato" VARCHAR(40),
    "fecha_solicitud" DATE,
    "fecha_instalacion" DATE,
    "fin_permanencia" DATE,
    "fecha_cancelacion" DATE,
    "observaciones" VARCHAR(500),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "servicio_conectividad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "caso" (
    "id" SERIAL NOT NULL,
    "ticket" VARCHAR(20) NOT NULL,
    "tipo" "TipoCaso" NOT NULL DEFAULT 'conectividad',
    "tienda_id" INTEGER NOT NULL,
    "servicio_id" INTEGER,
    "tipo_falla" VARCHAR(60),
    "fecha_apertura" TIMESTAMP(3) NOT NULL,
    "fecha_reporte" TIMESTAMP(3),
    "fecha_cierre" TIMESTAMP(3),
    "conmutacion" BOOLEAN,
    "id_caso_operador" VARCHAR(30),
    "estado" "EstadoCaso" NOT NULL DEFAULT 'abierto',
    "causa_raiz" VARCHAR(60),
    "validado_tienda" BOOLEAN NOT NULL DEFAULT false,
    "ultimo_avance" VARCHAR(500),
    "fecha_ultimo_avance" TIMESTAMP(3),
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "caso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "operador_nombre_key" ON "operador"("nombre");

-- CreateIndex
CREATE INDEX "servicio_conectividad_tienda_id_idx" ON "servicio_conectividad"("tienda_id");

-- CreateIndex
CREATE UNIQUE INDEX "servicio_conectividad_operador_id_id_operador_key" ON "servicio_conectividad"("operador_id", "id_operador");

-- CreateIndex
CREATE UNIQUE INDEX "caso_ticket_key" ON "caso"("ticket");

-- CreateIndex
CREATE INDEX "caso_tienda_id_idx" ON "caso"("tienda_id");

-- CreateIndex
CREATE INDEX "caso_estado_idx" ON "caso"("estado");

-- AddForeignKey
ALTER TABLE "servicio_conectividad" ADD CONSTRAINT "servicio_conectividad_operador_id_fkey" FOREIGN KEY ("operador_id") REFERENCES "operador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_conectividad" ADD CONSTRAINT "servicio_conectividad_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caso" ADD CONSTRAINT "caso_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caso" ADD CONSTRAINT "caso_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicio_conectividad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caso" ADD CONSTRAINT "caso_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que Prisma no expresa: la fecha de restablecimiento no puede ser anterior al inicio,
-- y el ticket del caso no puede quedar vacío (RN03).
ALTER TABLE "caso" ADD CONSTRAINT ck_caso_fechas CHECK (fecha_cierre IS NULL OR fecha_cierre >= fecha_apertura);
ALTER TABLE "caso" ADD CONSTRAINT ck_caso_ticket CHECK (length(trim(ticket)) > 0);

-- Operadores ficticios (el entorno académico no usa nombres reales de proveedores, RNF05)
INSERT INTO "operador" (nombre) VALUES ('Operador A'), ('Operador B'), ('Operador C'), ('Operador D'), ('Operador E');
