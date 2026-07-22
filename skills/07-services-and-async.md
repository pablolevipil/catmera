# SKILL 07 — Servicios externos y asincronía

## Cuándo crear un archivo en `src/shared/services/`

Los servicios encapsulan **interacción con sistemas externos**. Crear un servicio cuando:

| Condición | Tipo de servicio |
|-----------|-----------------|
| Wrapper de SDK de Azure u otro proveedor cloud (Blob, Queue, SendGrid, etc.) | SDK wrapper |
| Cliente HTTP a una API externa (autenticación + llamadas HTTP) | HTTP client service |
| Flujo que orquesta múltiples llamadas externas como una unidad lógica (migración, sincronización) | Orchestration service |

**No** crear un servicio para:
- Lógica de negocio pura que solo usa repos — eso va en `logic/`.
- Acceso a BD — eso es un `Repository`, no un service.

## Tipos de servicios en el proyecto

### Tipo 1 — SDK wrapper (AzureBlobService, AzureQueueService)

Solo dos hoy, pero el patrón aplica para cualquier wrapper de SDK externo.

### `AzureBlobService`

Wrapper de `@azure/storage-blob`. Una sola operación: subir archivos.

```typescript
const { url } = await new AzureBlobService().uploadDocument({
    containerName: DOCUMENTS_CONTAINER_NAME,
    blobName,
    data: document.buffer,
    contentType: document.mimeType,
    metadata: getBlobMetadata({
        documentId,
        documentType: document.documentType,
        originalFileNameBase64: Buffer.from(document.originalFileName).toString("base64"),
        applicationCode: body.applicationCode || "",
        applicantId: body.applicantId || "",
    }),
});
```

Reglas:
- `containerName` se crea con `createIfNotExists()` la primera vez (idempotente).
- `connectionString` se resuelve por orden: `config.connectionString` → `AZURE_STORAGE_CONNECTION_STRING` → `AzureWebJobsStorage`.
- Metadata: solo strings; valores binarios (filename original con acentos, etc.) se codifican en **base64** antes de adjuntar.
- Nombres de blob jerárquicos por slash: `<applicationCode-or-applicantId-or-unassigned>/<documentType>/<uuid>.<ext>`. Esto permite listar todos los documentos de una postulación con un prefix list.

### `AzureQueueService`

Wrapper de `@azure/storage-queue`. Una operación: enviar mensaje.

```typescript
await new AzureQueueService().sendMessage({
    queueName: process.env.APPLICATION_OTP_QUEUE,
    payload: { otpSessionId, otp },
    options: {
        messageTimeToLive: expiryTime - 30,
    },
});
```

Reglas:
- Payload se serializa con `JSON.stringify` y luego `Buffer.from(...).toString("base64")` — convención de Azure Queue para mensajes binarios/objeto.
- `QueueClient` se **cachea por `queueName`** dentro de la instancia del service (evita roundtrip de `createIfNotExists` repetido).
- `connectionString` se resuelve por orden: `config.connectionString` → `OTP_STORAGE_CONNECTION_STRING` → `AzureWebJobsStorage`.
- Opciones útiles:
  - `messageTimeToLive` — segundos antes de que Azure descarte el mensaje.
  - `visibilityTimeout` — delay antes de que el consumer lo vea.

### Tipo 2 — HTTP client con autenticación (`LegacyBackendService`)

Para integraciones con APIs externas que requieren autenticación y gestión de tokens. Patrón:

```typescript
export class LegacyBackendService {
    // depende de AzureTokenService para obtener un token válido
    async assignProcess({ vacancyId, recruiter, persons }: IAssignParams): Promise<IAssignResult | undefined> {
        try {
            const token = await AzureTokenService.getInstance().getToken(LEGACY_SCOPE);

            const response = await fetch(`${LEGACY_BASE_URL}/process/assign`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ vacancyId, recruiter, persons }),
            });

            // reintento automático en 401 — invalida el token en caché y reintenta una vez
            if (response.status === 401) {
                AzureTokenService.getInstance().invalidate(LEGACY_SCOPE);
                return this.assignProcess({ vacancyId, recruiter, persons });
            }

            if (!response.ok) return undefined;
            return (await response.json()) as IAssignResult;
        } catch (error) {
            console.log("ERROR ASSIGN PROCESS LEGACY", { error });
            return undefined;
        }
    }
}
```

Reglas:
- Usar `AzureTokenService.getInstance()` para obtener tokens — no hardcodear credenciales.
- Reintento **una sola vez** en 401, invalidando el caché antes de reintentar.
- Retornar `undefined` en error — nunca propagar la excepción al caller.
- Mapear la respuesta raw de la API a una interfaz tipada del dominio antes de retornar.

### Tipo 3 — Singleton con caché (`AzureTokenService`)

Para recursos caros de crear o que tienen TTL (tokens OAuth2, conexiones, sesiones). Patrón:

```typescript
export class AzureTokenService {
    private static instance: AzureTokenService;
    private cache: Map<string, { token: string; expiresAt: number }> = new Map();

    private constructor() {}

    public static getInstance(): AzureTokenService {
        if (!AzureTokenService.instance) {
            AzureTokenService.instance = new AzureTokenService();
        }
        return AzureTokenService.instance;
    }

    async getToken(scope: string): Promise<string> {
        const cached = this.cache.get(scope);
        // renovar 60 segundos antes de que expire
        if (cached && cached.expiresAt > Date.now() + 60_000) {
            return cached.token;
        }
        const { token, expiresIn } = await this.fetchToken(scope);
        this.cache.set(scope, { token, expiresAt: Date.now() + expiresIn * 1000 });
        return token;
    }

    invalidate(scope: string): void {
        this.cache.delete(scope);
    }
}
```

Reglas:
- Constructor `private` — forzar el uso de `getInstance()`.
- Caché con TTL, renovar **antes** de la expiración real (margen de 60s).
- Exponer `invalidate(scope)` para forzar renovación ante 401.
- Si el token se persiste en BD (como `TokenServicio`), la caché en memoria es la primera capa; la BD es la segunda.

### Tipo 4 — Orchestration service (`PersonLegacyMigrationService`)

Para flujos que coordinan múltiples llamadas a la API legacy o a repos como una unidad cohesiva. Diferencia con `logic/`: el orchestration service **no conoce `HttpRequest`** ni produce `HttpResponseInit` — es una clase reutilizable desde cualquier punto del backend.

```typescript
export class PersonLegacyMigrationService {
    async migrateByPersonId({ personId }: { personId: string }): Promise<boolean> {
        try {
            const person = await new PersonRepository().getById({ personId });
            if (!person) return false;
            return this.migrateFromRow(person);
        } catch (error) {
            console.log("ERROR MIGRATING PERSON BY ID", { error });
            return false;
        }
    }

    async migrateFromRow(person: IPerson): Promise<boolean> {
        // orquesta: dirección → contacto emergencia → contactos → EPP
        await Promise.all([
            this.migrateAddress(person),
            this.migrateEmergencyContact(person),
            this.migrateContacts(person),
            this.migrateEpp(person),
        ]);
        return true;
    }

    // métodos privados para cada sub-flujo
    private async migrateAddress(person: IPerson): Promise<void> { ... }
    private async migrateContacts(person: IPerson): Promise<void> { ... }
}
```

Reglas:
- Los métodos públicos son el punto de entrada; los privados son sub-flujos.
- Se instancia desde `logic/` como cualquier repo: `new PersonLegacyMigrationService().migrateByPersonId(...)`.
- Retorna `boolean` o un resultado simple — nunca `HttpResponseInit`.
- Errores se absorben con `console.log` + retorno de sentinela (`false`).

## Patrón para nuevos services

```typescript
export class <Service> {
  private readonly client: <SDK>Client;

  constructor(config?: { connectionString?: string }) {
    const connectionString =
      config?.connectionString
      || process.env.<SERVICE_SPECIFIC_ENV>
      || process.env.AzureWebJobsStorage;

    if (!connectionString) {
      throw new Error("<Service> connection string not found. ...");
    }

    this.client = <SDK>Client.fromConnectionString(connectionString);
  }

  async <operation>(params: { ... }): Promise<...> {
    // ...
  }
}
```

**Reglas:**
1. Constructor recibe `config?` opcional para permitir override en tests.
2. Resolución de credenciales en cascada (`config` → env var específica → env var por defecto).
3. Lanzar en constructor si no hay credenciales — fail-fast.
4. Cache de sub-clientes (containers, queues) dentro de la instancia.
5. Métodos public reciben objetos desestructurados, nunca posicional.

## Asincronía en logic/

### Llamadas independientes — `Promise.all`

Patrón estándar cuando varias operaciones no dependen entre sí:

```typescript
// validation/applicant.ts — resolver catálogos
const [gender, maritalStatus, country, locality, healthSystem, afp, bank, accountType, relationship, tshirtSize, pantSize, shoeSize] = await Promise.all([
    new GenderRepository().getGenderById({ id: applicant.gender }),
    new MaritalStatusRepository().getMaritalStatusById({ id: applicant.maritalStatus }),
    // ...
]);
```

```typescript
// logic/application/apply.ts — escritura de aplicación + emergency contact en paralelo
const [applicationCode, _] = await Promise.all([
    new ApplicationRepository().create({ ... }),
    new EmergencyContactRepository().upsert({ ... }),
]);
```

```typescript
// logic/catalogs/getComplementaryLists.ts — todos los catálogos a la vez
const [healthSystems, afps, banks, accountTypes] = await Promise.all([
    new HealthSystemRepository().getHealthSystems(),
    new AFPRepository().getAFPs(),
    new BankRepository().getBanks(),
    new AccountTypeRepository().getAccountTypes(),
]);
```

**Regla:** todo lo que se puede hacer en paralelo, **se hace en paralelo**. Tres queries seriales que tardan 50ms cada una toman 150ms; en paralelo, 50ms.

### Llamadas dependientes — `await` secuencial

```typescript
// logic/application/apply.ts
const personId: string | undefined = await personRepo.upsert(...);
if (!personId) return jsonResponse(...);

let contextForm: IContextForm | undefined;
if (!isEmptyString(applicant.contextFormId)) {
    contextForm = await new ContextFormRepository().getContextByFormId({ formId: applicant.contextFormId });
    if (!contextForm) return jsonResponse(...);
}

// ... después usa personId y contextForm
```

**Regla:** secuenciar solo cuando el siguiente paso necesita el resultado del anterior.

### `Promise.all` con `.map` (escrituras por elemento)

```typescript
// logic/form/createConfig.ts
await Promise.all(fields.map(async (field) => {
    // ... validación per-field
    const wasSaved: boolean = await new ConfigFormRepository().upsert({ ... });
    if (!wasSaved) error.push({ ... });
    if (step === FormStep.STEP_1) firstStep.push(currenField);
    else secondStep.push(currenField);
}));
```

**Cuidado:** este patrón **no respeta orden de finalización**, y todas las escrituras compiten por conexiones del pool (`max: 10`). Para arrays grandes, considerar `for await` secuencial o un limiter (no usado en este repo).

## Parsing de body

Hay dos formas de leer el body en handlers de Azure Functions v4:

### JSON

```typescript
const body = await req.json() as { DNI: string; phone: string };
```

Para tolerar JSON ausente o malformado:

```typescript
const body = await req.json().catch(() => ({})) as IFormListBody;
const filters = body?.filters && typeof body.filters === "object" ? body.filters : {};
```

### FormData (uploads de archivos)

```typescript
const formData: FormData = await req.formData();
const file: IFileLike | undefined = formData.get("file") as unknown as IFileLike;
const documentType = formData.get("documentType")?.toString();
```

`IFileLike` (definido en `validation/document.ts`) abstrae el `File`/`Blob` para que sea testeable:

```typescript
export interface IFileLike {
  name: string;
  type: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}
```

## Timers

```typescript
app.timer("healthKeepAlive", {
    schedule: "0 */5 * * * *",
    handler: healthKeepAlive,
});
```

Cron expression NCRONTAB (6 campos: seg min hora día mes dow). `"0 */5 * * * *"` = cada 5 minutos.

Patrón típico de keep-alive: llamar a la función HTTP `health()` desde el timer para mantener el worker caliente en planes Consumption/Flex.

## IDs y códigos

- **UUIDs** — siempre con `randomUUID()` de `crypto` (no `uuid` npm).
- **Códigos cortos legibles** — con `nanoid`:

```typescript
import { customAlphabet } from 'nanoid';

private generateCode(): string {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  // sin 0, 1, I, O para evitar ambigüedad
    return `TW-${customAlphabet(alphabet, 6)()}`;
}
```

Prefijo del código indica el tipo de entidad: `TW-XXXXXX` para `Postulacion`, `FP-XXXXX` para `ContextoFormulario`.

## Reglas finales

1. **Llamadas independientes → `Promise.all`.** Nunca seriar lo paralelizable.
2. **Servicios externos van en `src/shared/services/`** con el patrón constructor + métodos object-destructured.
3. **Cachear sub-clientes** (containers, queues) dentro de la instancia.
4. **Connection strings se resuelven en cascada** (config → env específica → env genérica).
5. **Para uploads/queue, usar Buffer.toString("base64")** cuando aplique (queue messages, metadata binaria).
6. **Timers solo para tareas idempotentes** (keep-alive, cleanups) — la red puede fallar y el timer se reintenta.
