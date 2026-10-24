-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('gestor', 'analista', 'coordinador', 'subgerencia', 'colaboracion_ti', 'invitado');

-- CreateEnum
CREATE TYPE "EstadoTienda" AS ENUM ('AC', 'CE', 'CT');

-- CreateTable
CREATE TABLE "regional" (
    "id" SERIAL NOT NULL,
    "centro" VARCHAR(4) NOT NULL,
    "nombre_centro" VARCHAR(60) NOT NULL,
    "division" VARCHAR(4) NOT NULL,
    "abreviacion" VARCHAR(5),

    CONSTRAINT "regional_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tienda" (
    "id" SERIAL NOT NULL,
    "cliente" VARCHAR(10) NOT NULL,
    "codigo_tienda" VARCHAR(8) NOT NULL,
    "centro_beneficio" VARCHAR(10) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "estado" "EstadoTienda" NOT NULL DEFAULT 'AC',
    "direccion" VARCHAR(120),
    "departamento" VARCHAR(40),
    "municipio" VARCHAR(60),
    "barrio" VARCHAR(60),
    "latitud" DECIMAL(9,6),
    "longitud" DECIMAL(9,6),
    "fecha_apertura" DATE,
    "fecha_cierre" DATE,
    "puestos_pos" INTEGER,
    "regional_id" INTEGER NOT NULL,

    CONSTRAINT "tienda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "traslado_tienda" (
    "id" SERIAL NOT NULL,
    "tienda_id" INTEGER NOT NULL,
    "codigo_anterior" VARCHAR(8) NOT NULL,
    "codigo_nuevo" VARCHAR(8) NOT NULL,
    "regional_origen_id" INTEGER NOT NULL,
    "regional_destino_id" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,

    CONSTRAINT "traslado_tienda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id" SERIAL NOT NULL,
    "correo" VARCHAR(120) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "cargo" VARCHAR(80) NOT NULL,
    "rol" "Rol" NOT NULL,
    "password_hash" VARCHAR(100) NOT NULL,
    "debe_cambiar_password" BOOLEAN NOT NULL DEFAULT true,
    "vencimiento_password" TIMESTAMP(3),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "regional_id" INTEGER,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "regional_centro_key" ON "regional"("centro");

-- CreateIndex
CREATE UNIQUE INDEX "regional_abreviacion_key" ON "regional"("abreviacion");

-- CreateIndex
CREATE UNIQUE INDEX "tienda_cliente_key" ON "tienda"("cliente");

-- CreateIndex
CREATE UNIQUE INDEX "tienda_codigo_tienda_key" ON "tienda"("codigo_tienda");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_correo_key" ON "usuario"("correo");

-- AddForeignKey
ALTER TABLE "tienda" ADD CONSTRAINT "tienda_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traslado_tienda" ADD CONSTRAINT "traslado_tienda_tienda_id_fkey" FOREIGN KEY ("tienda_id") REFERENCES "tienda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traslado_tienda" ADD CONSTRAINT "traslado_tienda_regional_origen_id_fkey" FOREIGN KEY ("regional_origen_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traslado_tienda" ADD CONSTRAINT "traslado_tienda_regional_destino_id_fkey" FOREIGN KEY ("regional_destino_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE SET NULL ON UPDATE CASCADE;
