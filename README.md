
# HSLV Monitor 2

## Descripción

HSLV Monitor 2 es una herramienta de monitoreo diseñada para supervisar y gestionar sistemas en tiempo real. Proporciona una interfaz intuitiva para rastrear métricas clave y mantener la salud del sistema.

## Características

- Monitoreo en tiempo real de métricas del sistema
- Panel de control interactivo
- Alertas configurables
- Historial de eventos
- Interfaz web responsive

## Reporte mensual masivo

El botón **Reporte de mes anterior** del inicio está disponible para todos los
usuarios autenticados. Permite buscar y filtrar sensores por ubicación y estado,
seleccionar sensores y exportar uno de los últimos 12 meses completos a PDF o
Excel. Las selecciones se conservan al cambiar los filtros.

El reporte incluye gráficas y tablas de humedad y temperatura por sensor,
con hasta dos lecturas por día: las más cercanas a las 9:00 y 16:00, en hora de Colombia
(`America/Bogota`), sin límite de distancia y sin reutilizar una lectura para
ambos horarios. Las tablas omiten las filas sin valor para la variable
correspondiente. Se muestra también la hora real de cada lectura. El nombre del
usuario autenticado y las observaciones se incluyen en el archivo y en el
historial de generación, con un solo registro por reporte masivo.
Para cada sensor se muestran primero las gráficas y después las tablas;
en estas, los mínimos aparecen en rojo y los máximos en verde, salvo cuando
ambos coinciden.

El botón **Informe masivo de mediciones fuera de rango** permite seleccionar
sensores y uno de los últimos 12 meses completos para descargar un único PDF.
Analiza todas las lecturas de temperatura y humedad del mes en hora de
Colombia y excluye los valores iguales a cero. Cada sensor incluye el mismo
resumen y detalle del informe individual; si no hay mediciones fuera de rango,
se indica mediante un mensaje. Los sensores sin umbrales se identifican en
el informe. Se registra una sola generación para el informe completo.

## Instalación

```bash
git clone https://github.com/jmcaicedog/hslv-monitor-2.git
cd hslv-monitor-2
npm install
```

## Uso

```bash
npm start
```

## Configuración de autenticación

La aplicación usa `Neon Auth` para el inicio de sesión.

1. Crea el archivo `.env.local` usando `.env.example` como base.
2. Configura `NEON_AUTH_BASE_URL` con la URL de Auth de tu proyecto Neon.
3. Configura `DATABASE_URL` con tu cadena PostgreSQL de Neon.

Importante (origenes permitidos en Neon Auth):
- En Neon Console > Auth, agrega en Trusted Origins las URLs desde las que abres la app.
- Ejemplos comunes en desarrollo: `http://localhost:3000` y `http://192.168.0.6:3000`.
- Si no estan permitidas, al iniciar sesion veras el error `Invalid origin`.

Notas:
- El endpoint local `/api/auth/[...path]` actúa como proxy hacia Neon Auth.
- Ya no se usa `NextAuth`, ni proveedores de Google en la app.

## Control de acceso por roles

La plataforma maneja dos roles:

- `admin`: puede crear, editar rol, autorizar/bloquear y eliminar usuarios.
- `user`: puede usar la plataforma, pero no administrar usuarios.

Cambios clave:

- El registro público (`/signup`) está deshabilitado.
- La creación de usuarios se hace desde el panel `/admin/users`.
- El usuario admin puede autorizar o bloquear cuentas (bloqueado = sin acceso).

Requisito importante:

- Debes tener al menos un usuario con rol `admin` en Neon Auth para acceder al panel de administración.

## Notificaciones por umbral

La app ahora integra internamente las alertas por correo que antes corrían en un script externo.

### Configuracion desde interfaz

- Ruta admin: `/admin/alerts`
- Solo usuarios con rol `admin` pueden editar:
	- `EMAIL_FROM`
	- `EMAIL_TO` (separados por `|`)
	- `TEMP_MIN`, `TEMP_MAX`
	- `HUM_MIN`, `HUM_MAX`
	- `VOLT_MIN`
	- `COOLDOWN (min)` para evitar reenvios repetidos por el mismo sensor/variable
	- Activacion/desactivacion de alertas

La configuracion queda persistida en la base de datos (tabla `alert_config`).

Adicionalmente, en la misma pantalla puedes configurar umbrales por sensor
(`TEMP_MIN`, `TEMP_MAX`, `HUM_MIN`, `HUM_MAX`, `VOLT_MIN`) y activar/desactivar
alertas sensor a sensor.

### Ejecucion por cron externo

Al igual que la sincronizacion, el envio de alertas se dispara desde un cron externo llamando:

- `GET /api/cron/alerts`

Autorizacion soportada:

- `Authorization: Bearer <CRON_SECRET>`
- `Authorization: <CRON_SECRET>`
- `x-cron-secret: <CRON_SECRET>`

Variables de entorno requeridas para esta funcionalidad:

- `RESEND_API_KEY`
- `CRON_SECRET`

Notas:

- Los umbrales y correos se leen desde DB, no desde variables de entorno en cada ejecucion.
- Las variables de entorno de umbral (`TEMP_MIN`, etc.) se usan como valores iniciales solo al crear la configuracion por primera vez.
- El cooldown se aplica por sensor y variable (`temperature`, `humidity`, `voltage`) y evita alertas repetidas hasta que se cumpla el tiempo configurado.

## Estrategia de datos (Neon)

La app ahora consulta sensores e historicos desde Neon. No consulta CSV ni API Ubibot desde la UI.

Arquitectura objetivo:
- Frontend: solo lee datos desde Neon (via endpoints internos `/api/sensors`).
- Ubibot: solo se consulta durante la sincronizacion.
- Sincronizacion: se ejecuta periodicamente por cron y persiste en Neon.

### Variables de entorno

1. `DATABASE_URL`: conexion a PostgreSQL en Neon.
2. `UBIBOT_ACCOUNT_KEY`: clave de Ubibot para sincronizacion periodica.
3. `CRON_SECRET`: secreto para proteger el endpoint `/api/cron/sync`.
4. `UBIBOT_FEEDS_RESULTS_LIMIT` (opcional): limite maximo de lecturas por sensor para procesar en una corrida (default: `2016`).
5. `UBIBOT_SYNC_CHECKPOINT_OVERLAP_MINUTES` (opcional): ventana de solape para procesar incrementalmente por sensor (default: `30`).
6. `UBIBOT_FEEDS_SAMPLE_MINUTES` (opcional): muestreo estimado por sensor para dimensionar ventana incremental (default: `5`).
7. `UBIBOT_SYNC_MIN_FEEDS_RESULTS` (opcional): minimo de lecturas por sensor por corrida incremental (default: `24`).

### Inicializacion de base de datos

```bash
npm run db:init
```

### Sincronizar datos recientes desde Ubibot

```bash
npm run db:sync:api
```

Este comando actualiza catalogo de sensores y agrega/actualiza lecturas recientes en Neon.

Notas de sincronizacion Ubibot:
- Si solo usas `UBIBOT_ACCOUNT_KEY`, algunos canales pueden devolver datos parciales en `/summary` (por ejemplo solo `field4`).
- La sincronizacion usa `summary` como fuente principal para todos los sensores.
- El procesamiento es incremental por sensor usando `sensor_sync_checkpoint` + ventana de solape.

### Cron externo (recomendado)

En Vercel Hobby usa un scheduler externo (por ejemplo cron-job.org) para invocar:

- `GET /api/cron/sync`
- Header recomendado: `Authorization: Bearer <CRON_SECRET>`
- Tambien valido: `Authorization: <CRON_SECRET>` o `x-cron-secret: <CRON_SECRET>`

Si recibes `401 Unauthorized`, revisa que el valor del header coincida exactamente con `CRON_SECRET` en Vercel.

Variables que debes configurar en Vercel:
- `DATABASE_URL`
- `UBIBOT_ACCOUNT_KEY`
- `CRON_SECRET`
- `CRON_MAX_CHANNELS_PER_RUN` (opcional, recomendado: `4` durante estabilizacion; luego subir gradualmente)
- `UBIBOT_FEEDS_RESULTS_LIMIT` (opcional, recomendado inicial: `2016`)
- `UBIBOT_SYNC_CHECKPOINT_OVERLAP_MINUTES` (opcional, recomendado: `30`)
- `UBIBOT_FEEDS_SAMPLE_MINUTES` (opcional, recomendado: `5`)
- `UBIBOT_SYNC_MIN_FEEDS_RESULTS` (opcional, recomendado: `24`)
- `CRON_SOFT_TIMEOUT_MS` (opcional, recomendado: `15000`)
- `UBIBOT_SYNC_REQUEST_TIMEOUT_MS` (opcional, recomendado: `3500`)
- `CRON_FEEDS_RESULTS_LIMIT` (opcional, recomendado: `144`)
- `CRON_PENDING_QUOTA_SHARE` (opcional, recomendado: `0.7`)
- `CRON_RATE_LIMIT_BREAK_THRESHOLD` (opcional, recomendado: `2`)
- `CRON_ENABLE_RETRY` (opcional, recomendado: `false` para cron HTTP)
- `CRON_HARD_RESPONSE_TIMEOUT_MS` (opcional, recomendado: `22000`)
- `DB_CONNECTION_TIMEOUT_MS` (opcional, recomendado: `5000`)
- `DB_QUERY_TIMEOUT_MS` (opcional, recomendado: `12000`)
- `DB_IDLE_TIMEOUT_MS` (opcional, recomendado: `30000`)
- `DB_POOL_MAX` (opcional, recomendado: `10`)
- `DB_CONNECT_RETRIES` (opcional, recomendado: `2`)
- `DB_CONNECT_RETRY_DELAY_MS` (opcional, recomendado: `250`)

Recomendacion operativa para evitar `429` y completar datos en iteraciones:
- Configura `CRON_MAX_CHANNELS_PER_RUN=4` inicialmente y sube a `6`/`8` solo si p95 se mantiene estable.
- Programa el cron cada 10 minutos.
- El sistema prioriza sensores pendientes de corrida anterior y los reintenta automaticamente.
- Con limite por corrida activo, los canales se procesan en rotacion entre ejecuciones para evitar que siempre se sincronicen los mismos primeros sensores.

Observabilidad y concurrencia del cron:
- La sincronizacion registra metricas por corrida en la tabla `sync_run_metrics`.
- Si una corrida detecta otra sincronizacion activa (lock advisory), responde `202` con `lockSkipped=true` para evitar solapamiento.
- Si Ubibot acumula respuestas `429` en una corrida, se activa circuit breaker y el resto de canales se difiere para el siguiente ciclo.
- Si el endpoint se acerca al timeout externo del scheduler, responde `202` anticipadamente para evitar `Failed (timeout)`.
- Si `summary` devuelve `401`, la corrida registra el fallo del sensor y lo agenda para reintento con backoff.

### Operacion sugerida

1. Ejecutar una vez `npm run db:init`.
2. Programar `npm run db:sync:api` cada cierto tiempo (cron) para mantener datos al dia.
3. Levantar la app con `npm run dev` o `npm start`.

## Requisitos

- Node.js 14+
- npm 6+

## Contribuir

Las contribuciones son bienvenidas. Por favor, abre un issue o envía un pull request.

## Licencia

MIT
