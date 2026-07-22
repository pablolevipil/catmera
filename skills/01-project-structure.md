# SKILL 01 — Estructura de proyecto y Azure Functions

## Layout obligatorio

```
<root>/
├── host.json                  # Config del host de Azure Functions
├── local.settings.json        # Variables de entorno locales (NO se commitea)
├── package.json               # Scripts y deps
├── tsconfig.json              # TS → CommonJS, outDir = dist
├── ddl.sql                    # DDL completo de la BD
├── insert.sql                 # Seeds opcionales
├── CONTEXT_AI.md              # Contexto del proyecto para IA (generado y actualizado continuamente)
├── src/
│   ├── functions/             # 1 archivo por dominio HTTP (auth, application, form, ...)
│   └── shared/
│       ├── database/          # Cliente PG singleton
│       ├── enums/             # Enums de dominio (StatusCodes, Database, FormContextTypes)
│       ├── interfaces/        # Interfaces TS (I-prefixed)
│       ├── lib/               # Librerías reutilizables (QueryBuilder, Password)
│       ├── logic/             # Casos de uso (uno por endpoint)
│       │   ├── auth/
│       │   ├── application/
│       │   ├── catalogs/
│       │   ├── data/
│       │   └── form/
│       ├── repository/        # 1 carpeta por tabla: <entity>Repo/
│       │   └── <entity>Repo/
│       │       ├── <Entity>Repository.ts
│       │       └── <entity>Queries.ts
│       ├── services/          # Wrappers de servicios externos (Azure Blob, Queue)
│       ├── utils/             # Helpers puros (date, phone, dni, validation, etc.)
│       └── validation/        # Validadores de entrada por dominio
├── tests/
│   ├── functions/             # Tests de handlers
│   └── shared/                # Tests de utils y validation
├── requests/                  # Archivos .http por dominio (REST Client de VS Code)
│   └── <dominio>/
│       └── <operacion>.http
└── skills/                    # Estos documentos
```

**Regla:** todo lo que se reutiliza vive bajo `src/shared/`. Los handlers en `src/functions/` son delgados y solo ruteran a `src/shared/logic/`.

## tsconfig — configuración mínima

```json
{
  "compilerOptions": {
    "module": "commonjs",
    "target": "es6",
    "outDir": "dist",
    "rootDir": ".",
    "sourceMap": true,
    "strict": false,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmitOnError": true
  },
  "exclude": ["node_modules"]
}
```

Notas:
- `strict: false` está activo en este repo. Si se inicia un proyecto nuevo, considerar activarlo (los tipos de los handlers no lo asumen, pero la mayoría del código sí compila bajo strict).
- `noEmitOnError: true` evita publicar `dist/` corrupto si TS falla.
- `module: commonjs` porque Azure Functions v4 carga los archivos compilados con `require`.

## host.json

```json
{
  "version": "2.0",
  "logging": {
    "applicationInsights": {
      "samplingSettings": { "isEnabled": true, "excludedTypes": "Request" }
    }
  },
  "extensionBundle": {
    "id": "Microsoft.Azure.Functions.ExtensionBundle",
    "version": "[4.*, 5.0.0)"
  }
}
```

## package.json — campos críticos

```json
{
  "main": "dist/src/functions/*.js",
  "scripts": {
    "build": "tsc --removeComments",
    "watch": "tsc -w --removeComments",
    "start": "func start",
    "dev": "nodemon --watch \"./**/*\" --ext ts --exec \"pnpm run build && func start dist\"",
    "test": "node --test dist/src/**/*.test.js dist/tests/**/*.test.js",
    "test:coverage": "node --test --experimental-test-coverage dist/src/**/*.test.js dist/tests/**/*.test.js"
  }
}
```

**Reglas:**
- `main` apunta a `dist/src/functions/*.js` — Azure Functions v4 importa cada archivo de funciones automáticamente.
- Tests se ejecutan **siempre contra `dist/`** (TS compilado), no contra `.ts` directos. Esto evita la necesidad de un loader como `ts-node`/`tsx`.
- `--removeComments` reduce el tamaño del bundle final.

## Definición de un endpoint HTTP

Patrón fijo: un archivo por **dominio** en `src/functions/<dominio>.ts`. Dentro:

1. Función exportada con signatura `(request, context) => Promise<HttpResponseInit>`.
2. Verificación de autorización (API key o JWT) al inicio.
3. Diccionario `{ METHOD: { resource: () => logicHandler(req) } }` que actúa como **router interno**.
4. Registro vía `app.http(...)` con `route: "<dominio>/{resource}/{id?}"` y `authLevel: 'anonymous'` (la auth real la hace el código, no la plataforma).

Ejemplo completo (`src/functions/form.ts`):

```typescript
import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { jsonResponse } from "../shared/utils/json.util";
import { StatusCode } from "../shared/enums/StatusCodes";
import { isApiKeyOrTokenAuthorized } from "../shared/utils/auth.util";
// imports de cada logic handler ...

export async function form(request: HttpRequest, context: InvocationContext): Promise<HttpResponseInit> {
    const { method, params } = request;
    const { resource } = params;

    const isAuthorized = isApiKeyOrTokenAuthorized({
        apiKey: request.headers.get("x-api-key"),
        token: request.headers.get("Authorization"),
    });

    if (!isAuthorized) {
        return jsonResponse({ message: "Unauthorized" }, StatusCode.UNAUTHORIZED);
    }

    const resources: object = {
        GET: {
            "context": (req) => getFormContext(req),
            "config": (req) => getFormConfig(req),
        },
        POST: {
            "context": (req) => createContext(req),
            "config": (req) => createConfig(req),
            "list": (req) => getFormList(req),
            "status": (req) => updateContextStatus(req),
        }
    }

    if (typeof resources[method][resource] !== "function") {
        return jsonResponse({ message: "Resource not found" }, StatusCode.NOT_FOUND);
    }

    return await resources[method][resource](request);
}

app.http('form', {
    methods: ['GET', 'POST'],
    authLevel: 'anonymous',
    route: "form/{resource}/{id?}",
    handler: form
});
```

**No** registrar un handler por endpoint individual. El sub-routing por `{resource}` mantiene el modelo programático a un solo binding por dominio.

## Endpoint health + timer keep-alive

Hay un patrón fijo para mantener "caliente" el plan Flex Consumption:

```typescript
// src/functions/health.ts
export async function health(request?: HttpRequest, context?: InvocationContext): Promise<HttpResponseInit> {
    if (request) {
        // ... auth check
    }
    return jsonResponse({ status: "healthy", message: "ok", timestamp: new Date().toISOString() }, StatusCode.OK);
}

export async function healthKeepAlive(myTimer: Timer, context: InvocationContext): Promise<void> {
    const startedAt = Date.now();
    await health();
    context.log(`healthKeepAlive: keep-alive ping ejecutado (${Date.now() - startedAt}ms)`);
}

app.http("health", { methods: ["GET"], route: "health", authLevel: "anonymous", handler: health });
app.timer("healthKeepAlive", { schedule: "0 */5 * * * *", handler: healthKeepAlive });
```

## Variables de entorno

### Declaración — `local.settings.json`

Las variables de entorno locales se declaran en `local.settings.json` (nunca commiteado). Estructura mínima:

```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "AzureWebJobsFeatureFlags": "EnableWorkerIndexing",
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "ENV": "LOCAL",
    "VARIABLE_NOMBRE": "valor"
  },
  "Host": {
    "LocalHttpPort": 7072,
    "CORS": "*",
    "CORSCredentials": false
  },
  "ConnectionStrings": {}
}
```

En Azure (DEV/PROD) se configuran como **Application Settings** en el portal o mediante IaC — nunca en el repo.

### Uso en código

```typescript
process.env.NOMBRE_VARIABLE
```

Nunca importar un módulo de configuración propio — Azure Functions inyecta las `Values` directamente como variables de proceso.

### Convenciones de naming

- **Siempre `UPPER_SNAKE_CASE`.**
- Prefijo por feature o servicio cuando hay varias variables del mismo dominio:

| Patrón | Ejemplo |
|--------|---------|
| `PG*` | Variables de conexión Postgres (convención estándar de la lib `pg`) |
| `AZURE_*` | Credenciales Azure AD (tenant, client ID, secret) |
| `*_CONNECTION_STRING` | Cadenas de conexión a Storage, Queue, etc. |
| `*_CONTAINER` | Nombre de un blob container |
| `*_QUEUE` | Nombre de una cola de mensajes |
| `*_URL` | URL base de un servicio externo |
| `*_SCOPE` | Scope OAuth2 de un servicio externo |
| `*_KEY` | API keys y secrets |
| `*_ID` | IDs de recursos externos (tenant, client, etc.) |
| `*_MINUTES` / `*_SECONDS` | Duraciones — el sufijo indica la unidad |

### Catálogo de variables estándar

| Variable | Tipo | Descripción |
|----------|------|-------------|
| `ENV` | `LOCAL` \| `DEV` \| `PROD` | Entorno de ejecución. Controla SSL, logging y comportamientos condicionales |
| `TIMEZONE` | TZ IANA string | Timezone para `date.util.ts` — ej. `America/Santiago` |
| `PGHOST` | string | Host del servidor Postgres |
| `PGPORT` | string (número) | Puerto Postgres — se parsea con `parseInt` |
| `PGDATABASE` | string | Nombre de la base de datos |
| `PGUSER` | string | Usuario Postgres |
| `PGPASSWORD` | string | Contraseña Postgres |
| `SECRET_KEY` | string | Llave para firmar y verificar JWTs (`jsonwebtoken`) |
| `API_KEY` | string | API key para autenticación server-to-server |
| `TOKEN_EXPIRATION_MINUTES` | string (número) | Duración del JWT en minutos (default `"30"`) |
| `SYSTEM_USER` | UUID string | ID usado como `UsuarioCreacion` en operaciones sin usuario autenticado |
| `OTP_LENGTH` | string (número) | Largo del código OTP generado |
| `OTP_EXPIRY_TIME` | string (segundos) | Tiempo de vida del OTP |
| `OTP_RESEND_SECONDS` | string (segundos) | Cooldown mínimo entre reenvíos de OTP |
| `FRONTEND_URL` | URL | URL base del frontend — se usa al construir enlaces en emails/SMS |
| `AZURE_TENANT_ID` | UUID | Tenant ID de Azure AD para OAuth2 client credentials |
| `AZURE_CLIENT_ID` | UUID | Client ID de la app registrada en Azure AD |
| `AZURE_CLIENT_SECRET` | string | Secret de la app Azure AD |
| `*_CONNECTION_STRING` | Azure Storage connection string | Credenciales de un Storage Account — una variable por cuenta |
| `*_CONTAINER` | string | Nombre de un blob container dentro del Storage Account |
| `*_QUEUE` | string | Nombre de una cola en Azure Queue Storage |
| `*_BACKEND_URL` | URL | URL base de un servicio externo (legacy, microservicio, etc.) |
| `*_BACKEND_SCOPE` | string | Scope OAuth2 del servicio externo (formato `api://<clientId>/.default`) |

### Acceso seguro a variables opcionales

```typescript
// Variable requerida — lanzar si no existe
const secretKey = process.env.SECRET_KEY;
if (!secretKey) throw new Error("SECRET_KEY is not set");

// Variable con default
const expiresInMinutes = parseInt(process.env.TOKEN_EXPIRATION_MINUTES || "30", 10);

// Variable booleana implícita por valor
const isLocal = process.env.ENV === "LOCAL";  // desactiva SSL, habilita debug, etc.
```

**Nunca** hardcodear valores que deberían ser variables de entorno (URLs de producción, credenciales, timeouts, nombres de recursos cloud).

## Requests HTTP (REST Client de VS Code)

El directorio `requests/` contiene archivos `.http` compatibles con la extensión **REST Client** de VS Code. Permiten probar endpoints sin salir del editor.

### Cuándo crear un archivo `.http`

- **Solo cuando el usuario lo solicite explícitamente.**
- Como IA puedes sugerirle al usuario la creación de requests para un endpoint nuevo (especialmente tras implementar un handler), pero no generarlos sin su aprobación.

### Estructura de un archivo `.http`

```
requests/
└── <dominio>/          # un directorio por dominio (application, form, auth, ...)
    └── <operacion>.http  # un archivo por recurso o agrupación lógica
```

Cada archivo define variables al inicio con `@` y agrupa todas las variantes del mismo endpoint separadas por `###`:

```http
@baseUrl = http://localhost:7072/api
@userId = 68ff0e04-ccae-481e-a8cf-ed5ede5ac50f

### Descripción del caso — caso base o happy path
POST {{baseUrl}}/dominio/recurso?page=1&limit=10&userId={{userId}}
Content-Type: application/json

{
  "filters": {}
}

### Descripción del caso — con filtros
POST {{baseUrl}}/dominio/recurso?page=1&limit=10&userId={{userId}}
Content-Type: application/json

{
  "filters": {
    "campo": ["valor1", "valor2"]
  }
}

### Descripción del caso — valores inválidos (para verificar que se ignoran)
POST {{baseUrl}}/dominio/recurso?page=1&limit=10&userId={{userId}}
Content-Type: application/json

{
  "filters": {
    "campo": ["valor", 123, true, null]
  }
}
```

### Reglas de formato

| Elemento | Convención |
|----------|-----------|
| Variables globales del archivo | `@nombre = valor` al inicio, antes del primer `###` |
| Interpolación | `{{nombre}}` dentro de la URL, headers o body |
| Separador entre requests | `###` seguido de una descripción del caso en español |
| URL base | Siempre `http://localhost:7072/api` para local |
| `Content-Type` | Siempre explícito (`application/json`, `multipart/form-data`) |
| Casos a cubrir | Happy path + variantes de filtros/estados + inputs inválidos |

### Multipart (uploads)

```http
### Upload de documento
POST {{baseUrl}}/application/documents
Content-Type: multipart/form-data; boundary=DocumentBoundary

--DocumentBoundary
Content-Disposition: form-data; name="documentType"

CEDULA_FRONTAL
--DocumentBoundary
Content-Disposition: form-data; name="file"; filename="documento.pdf"
Content-Type: application/pdf

< ./documento.pdf
--DocumentBoundary--
```

El archivo referenciado con `< ./ruta` debe existir en la misma carpeta que el `.http`.

## CONTEXT_AI.md — Contexto para IA

El archivo `CONTEXT_AI.md` en la raíz del proyecto documenta el estado actual del sistema de forma que la IA pueda entender el proyecto sin leer todo el código.

**Reglas:**
- Se genera al inicio del proyecto y se **actualiza progresivamente** a medida que se agregan entidades, endpoints o decisiones de arquitectura relevantes.
- Incluye como mínimo: schemas de BD con sus tablas y columnas clave, endpoints registrados, y variables de entorno críticas.
- Su contenido es descriptivo del estado real del proyecto, no prescriptivo (las reglas de implementación viven en los skills).

## Despliegue

Para Azure Functions Flex Consumption en Windows, **el `node_modules` del artefacto debe instalarse con `npm install --omit=dev --no-package-lock`**, no con pnpm. Ver `AZURE_DEPLOYMENT.md` para el detalle del problema (pnpm crea `.pnpm/` con junctions que el worker de Windows no resuelve). El artefacto incluye solo: `dist/`, `package.json`, `host.json`.
