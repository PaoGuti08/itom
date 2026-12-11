
-- CreateTable
CREATE TABLE "corte_backlog" (
    "id" SERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "archivo" VARCHAR(255) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corte_backlog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "caso_backlog" (
    "id" SERIAL NOT NULL,
    "corte_id" INTEGER NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "tipo" VARCHAR(30),
    "estado" VARCHAR(40) NOT NULL,
    "especialista" VARCHAR(120) NOT NULL,
    "coordinador" VARCHAR(120),
    "proveedor" VARCHAR(40),
    "servicio" VARCHAR(60),
    "fecha_registro" TIMESTAMP(3) NOT NULL,
    "fecha_solucion" TIMESTAMP(3),
    "cumple_sla" BOOLEAN,

    CONSTRAINT "caso_backlog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "corte_backlog_fecha_key" ON "corte_backlog"("fecha");

-- CreateIndex
CREATE UNIQUE INDEX "caso_backlog_corte_id_numero_key" ON "caso_backlog"("corte_id", "numero");

-- AddForeignKey
ALTER TABLE "corte_backlog" ADD CONSTRAINT "corte_backlog_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caso_backlog" ADD CONSTRAINT "caso_backlog_corte_id_fkey" FOREIGN KEY ("corte_id") REFERENCES "corte_backlog"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "caso_backlog" ADD CONSTRAINT "ck_caso_backlog_numero" CHECK (length(trim(numero)) > 0);
