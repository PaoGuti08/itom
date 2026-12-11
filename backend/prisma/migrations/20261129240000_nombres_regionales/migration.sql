-- Nombres de las regionales que se crearon solo con la abreviatura (CER, IBA, SIB, URA).
-- Solo cambia las que existen y no tienen un nombre propio; no crea regionales.
UPDATE "regional" SET "nombre" = 'Cereté' WHERE "abreviacion" = 'CER' AND ("nombre" IS NULL OR "nombre" = 'CER');
UPDATE "regional" SET "nombre" = 'Ibagué' WHERE "abreviacion" = 'IBA' AND ("nombre" IS NULL OR "nombre" = 'IBA');
UPDATE "regional" SET "nombre" = 'Sibaté' WHERE "abreviacion" = 'SIB' AND ("nombre" IS NULL OR "nombre" = 'SIB');
UPDATE "regional" SET "nombre" = 'Urabá' WHERE "abreviacion" = 'URA' AND ("nombre" IS NULL OR "nombre" = 'URA');
