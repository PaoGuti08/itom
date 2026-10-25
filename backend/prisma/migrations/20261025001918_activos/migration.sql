-- CreateEnum
CREATE TYPE "EstadoActivo" AS ENUM ('bodega', 'asignado', 'en_reparacion', 'retirado');

-- CreateEnum
CREATE TYPE "TipoSede" AS ENUM ('cedi', 'bodega_alterna');

-- CreateEnum
CREATE TYPE "TipoUbicacion" AS ENUM ('tienda', 'sede', 'rodamiento');

-- CreateEnum
CREATE TYPE "TipoMovimiento" AS ENUM ('entrada', 'asignacion', 'traslado', 'envio_reparacion', 'retorno_reparacion', 'retiro');

-- CreateTable
CREATE TABLE "tipo_equipo" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(40) NOT NULL,

    CONSTRAINT "tipo_equipo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelo_equipo" (
    "id" SERIAL NOT NULL,
    "tipo_id" INTEGER NOT NULL,
    "fabricante" VARCHAR(40),
    "modelo" VARCHAR(60) NOT NULL,
    "descripcion" VARCHAR(120),

    CONSTRAINT "modelo_equipo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sede" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "tipo" "TipoSede" NOT NULL,
    "direccion" VARCHAR(150),
    "regional_id" INTEGER NOT NULL,

    CONSTRAINT "sede_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activo" (
    "id" SERIAL NOT NULL,
    "serial" VARCHAR(40) NOT NULL,
    "imei" VARCHAR(15),
    "activo_fijo" VARCHAR(20),
    "modelo_id" INTEGER NOT NULL,
    "estado" "EstadoActivo" NOT NULL DEFAULT 'bodega',
    "tipo_ubicacion" "TipoUbicacion",
    "tienda_id" INTEGER,
    "sede_id" INTEGER,
    "responsable" VARCHAR(120),
    "cargo_responsable" VARCHAR(80),
    "centro_costo" VARCHAR(10),
    "fecha_compra" DATE,
    "inicio_garantia" DATE,
    "fin_garantia" DATE,
    "fin_leasing" DATE,
    "fecha_capitalizacion" DATE,
    "ultimo_login_usuario" VARCHAR(120),
    "ultimo_login_fecha" TIMESTAMP(3),
    "observaciones" VARCHAR(500),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimiento" (
    "id" SERIAL NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "tipo" "TipoMovimiento" NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tienda_origen_id" INTEGER,
    "tienda_destino_id" INTEGER,
    "sede_origen_id" INTEGER,
    "sede_destino_id" INTEGER,
    "responsable_anterior" VARCHAR(120),
    "responsable_nuevo" VARCHAR(120),
    "ticket" VARCHAR(20),
    "acta_pdf" VARCHAR(255),
    "observaciones" VARCHAR(500),
    "usuario_id" INTEGER NOT NULL,

    CONSTRAINT "movimiento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tipo_equipo_nombre_key" ON "tipo_equipo"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "modelo_equipo_tipo_id_modelo_key" ON "modelo_equipo"("tipo_id", "modelo");

-- CreateIndex
CREATE UNIQUE INDEX "sede_regional_id_nombre_key" ON "sede"("regional_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "activo_serial_key" ON "activo"("serial");

-- CreateIndex
CREATE UNIQUE INDEX "activo_imei_key" ON "activo"("imei");

-- CreateIndex
CREATE UNIQUE INDEX "activo_activo_fijo_key" ON "activo"("activo_fijo");

-- CreateIndex
CREATE INDEX "activo_tienda_id_idx" ON "activo"("tienda_id");

-- CreateIndex
CREATE INDEX "activo_sede_id_idx" ON "activo"("sede_id");

-- CreateIndex
CREATE INDEX "movimiento_activo_id_idx" ON "movimiento"("activo_id");

-- AddForeignKey
ALTER TABLE "modelo_equipo" ADD CONSTRAINT "modelo_equipo_tipo_id_fkey" FOREIGN KEY ("tipo_id") REFERENCES "tipo_equipo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sede" ADD CONSTRAINT "sede_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activo" ADD CONSTRAINT "activo_modelo_id_fkey" FOREIGN KEY ("modelo_id") REFERENCES "modelo_equipo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activo" ADD CONSTRAINT "activo_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activo" ADD CONSTRAINT "activo_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "sede"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_tienda_origen_id_fkey" FOREIGN KEY ("tienda_origen_id") REFERENCES "tienda"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_tienda_destino_id_fkey" FOREIGN KEY ("tienda_destino_id") REFERENCES "tienda"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_sede_origen_id_fkey" FOREIGN KEY ("sede_origen_id") REFERENCES "sede"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_sede_destino_id_fkey" FOREIGN KEY ("sede_destino_id") REFERENCES "sede"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
