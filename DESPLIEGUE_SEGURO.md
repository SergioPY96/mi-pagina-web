# Despliegue seguro y migraciones

La base PostgreSQL es persistente y se administra separadamente del código.
Actualizar el repositorio nunca requiere recrear la base, eliminar el volumen
de PostgreSQL ni volver a ejecutar `001_initial_schema.sql`.

## Adopción inicial en una base existente

Este paso se realiza una sola vez en cada base que ya contiene las migraciones
001 a 009. Primero confirme que la aplicación funciona y que las tablas
actuales están presentes. Después, desde `backend`:

```powershell
$env:CONFIRMAR_BASELINE_MIGRACIONES = "SI"
npm run db:baseline -- 009_areas_oficina_central.sql
Remove-Item Env:\CONFIRMAR_BASELINE_MIGRACIONES
npm run db:migrate:status
npm run db:verify
```

El baseline no ejecuta nuevamente los archivos SQL: solamente registra que ya
forman parte del esquema existente. No debe usarse en despliegues posteriores.

## Actualización habitual

1. Conservar el `.env` de producción; no reemplazarlo por el del ZIP.
2. Actualizar el código con `git pull` o mediante el mecanismo de Infraestructura.
3. Instalar dependencias con `npm ci` dentro de `backend`.
4. Ejecutar el flujo protegido:

```powershell
npm run db:release
```

El comando registra el total previo de usuarios y administradores, crea un
respaldo, aplica únicamente migraciones pendientes y vuelve a comprobar los
totales. Si la cantidad disminuyó o cualquiera de los pasos falla, el despliegue
se detiene y el respaldo queda disponible para restauración.

5. Reiniciar el servicio Node.js solamente después de una verificación exitosa.
6. Probar el inicio de sesión y la creación/consulta de un ticket.

## Configuración de respaldos

Configure en el `.env` de producción:

```dotenv
PG_DUMP_PATH=C:\Program Files\PostgreSQL\18\bin\pg_dump.exe
BACKUP_DIR=C:\Backups\LaPlataSoporte
```

En Linux, `PG_DUMP_PATH=pg_dump` suele ser suficiente. `BACKUP_DIR` debe estar
fuera de la carpeta que se reemplaza al desplegar y contar con espacio libre.
Los archivos generados usan el formato personalizado de PostgreSQL (`.dump`).

## Protecciones incorporadas

- Cada migración aplicada queda registrada con su checksum SHA-256.
- Una migración ya aplicada no puede modificarse silenciosamente.
- Un bloqueo de PostgreSQL evita dos ejecuciones simultáneas.
- Cada migración pendiente se ejecuta dentro de una transacción.
- Se bloquean `DROP DATABASE`, `DROP SCHEMA`, `TRUNCATE` y eliminación masiva de
  la tabla `usuarios`.
- La verificación falla si desaparecen todos los usuarios o administradores.

No debe utilizarse `PERMITIR_MIGRACION_DESTRUCTIVA=SI` durante una actualización
normal. Una operación destructiva excepcional requiere respaldo verificado y
aprobación expresa.

Si PostgreSQL está en Docker, el volumen debe ser persistente. Nunca usar
`docker compose down -v` en producción, porque `-v` elimina los volúmenes.
