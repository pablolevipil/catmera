# SKILL 10 — Capa Logic: convenciones del handler de caso de uso

Esta skill detalla cómo se escribe **cada archivo bajo `src/shared/logic/<dominio>/`**: la capa que recibe el `HttpRequest`, orquesta validación y repos, y devuelve un `HttpResponseInit`. Las skills 02 y 05 cubren la arquitectura en general; ésta fija el contrato del archivo concreto y su forma canónica.

## Estructura del directorio `logic/`

`logic/` se organiza en **subdirectorios por dominio de negocio**. Cada dominio agrupa los casos de uso de un contexto cohesivo. La estructura exacta varía por proyecto — lo que es invariante es el patrón:

```
src/shared/logic/
└── <dominio>/            # un directorio por dominio de negocio
    ├── <verbo><Entidad>.ts   # un archivo por caso de uso
    └── ...
```

**Ejemplo** (proyecto job-application-service, no replicar en otros proyectos):

```
src/shared/logic/
├── application/   → apply.ts, getApplicationList.ts, uploadDocument.ts ...
├── auth/          → requestOTP.ts, verifyOTP.ts
├── catalogs/      → getComplementaryLists.ts, getBusinessAreasByClient.ts ...
├── data/          → getPersonData.ts
├── form/          → createContext.ts, getFormConfig.ts, updateContextStatus.ts ...
└── tracking/      → createSession.ts, logEvent.ts, getMetrics.ts ...
```

## Cuándo crear un nuevo dominio en `logic/`

Crear un subdirectorio nuevo cuando:
- Las operaciones corresponden a un **contexto de negocio claramente separado** del resto.
- El dominio tiene **2 o más casos de uso** que justifiquen agruparlos.
- Hay un handler HTTP en `src/functions/` que los consume (o se va a crear).

**No** crear un dominio por tener un solo endpoint — si el endpoint pertenece a un dominio existente, el archivo va en ese dominio.

## Quién consume `logic/`

La capa `logic/` es consumida **exclusivamente** por los handlers en `src/functions/<dominio>.ts` a través del diccionario de sub-routing:

```typescript
// src/functions/form.ts
const resources: object = {
    GET: {
        "context": (req) => getFormContext(req),   // → logic/form/getFormContext.ts
        "config":  (req) => getFormConfig(req),    // → logic/form/getFormConfig.ts
    },
    POST: {
        "context": (req) => createContext(req),    // → logic/form/createContext.ts
        "list":    (req) => getFormList(req),      // → logic/form/getFormList.ts
        "status":  (req) => updateContextStatus(req), // → logic/form/updateContextStatus.ts
    }
}
```

**Nadie más importa desde `logic/`.** Ni otros archivos de `logic/`, ni `services/`, ni `validation/`, ni `repository/`. La dependencia siempre fluye hacia abajo: `functions/ → logic/ → validation/ → repository/`.

## Reglas de oro

0. **Implementar siempre el algoritmo más eficiente disponible.** Antes de escribir un loop, una búsqueda o una transformación, evaluar si existe una estructura de datos u operación más óptima (`Map` sobre array linear search, `Set` sobre `includes`, `Promise.all` sobre awaits secuenciales).

   **Workflow obligatorio cuando se detecta un algoritmo mejorable** (ya sea en código existente o en código que el usuario entregó):

   1. **Mostrar qué está mal:** identificar el problema concreto (complejidad, redundancia, operaciones innecesarias).
   2. **Mostrar qué se puede mejorar:** explicar el impacto real (O(n²) → O(n), N queries → 1 query, etc.).
   3. **Mostrar cómo mejorarlo:** presentar el código alternativo completo.
   4. **Esperar aprobación:** nunca aplicar la mejora directamente. El usuario decide si adoptarla o no.

   Formato sugerido para presentar la propuesta:

   ```
   ⚠️ Algoritmo mejorable detectado

   **Qué está mal:** [descripción del problema]
   **Impacto:** [complejidad actual] → [complejidad propuesta]

   **Código actual:**
   [fragmento actual]

   **Propuesta:**
   [fragmento mejorado]

   ¿Aplicamos esta mejora?
   ```

1. **Un archivo = un endpoint = un export.** Nombre del archivo = nombre del export = `<verbo><Entidad>` en camelCase (`apply.ts`, `createContext.ts`, `getApplicationList.ts`, `assignApplicants.ts`, `requestOTP.ts`).
2. **Firma fija:**
   ```typescript
   export async function <verb><Entity>(req: HttpRequest): Promise<HttpResponseInit> { ... }
   ```
3. **El handler no toca BD ni SQL.** Solo instancia repos y compone la respuesta.
4. **Toda respuesta sale por `jsonResponse(payload, StatusCode.X)`.** Nunca construir `HttpResponseInit` a mano (la excepción es `exportApplications.ts` que devuelve un buffer binario — caso justificado).
5. **Un solo `try/catch` general por handler.** Validaciones, repos y orquestación viven dentro del mismo try. El catch al final mapea cualquier excepción no controlada a `INTERNAL_SERVER_ERROR`.

## Esqueleto canónico

```typescript
import { HttpRequest, HttpResponseInit } from "@azure/functions";
import { StatusCode } from "../../enums/StatusCodes";
import { jsonResponse } from "../../utils/json.util";
import { getString, isEmptyString } from "../../utils/validation.util";
// ... repos, servicios, interfaces ...

// Interfaces locales — NUNCA exportadas (ver L10)
interface I<Verb><Entity>Body {
    fieldA?: string;
    fieldB?: number;
}

interface I<Concepto>Local {
    // estructuras intermedias del handler (agrupaciones, mapas, etc.)
}

export async function <verb><Entity>(req: HttpRequest): Promise<HttpResponseInit> {
    // 1. Extraccion sincrona de route/query params (FUERA del try)
    const { id } = req.params as { id: string };
    const userId: string | undefined = getString(req.query.get("userId"));

    try {
        // 2. Parse del body (DENTRO del try) con o sin .catch fallback
        const body: I<Verb><Entity>Body = await req.json().catch(() => ({})) as I<Verb><Entity>Body;

        // 3. Validaciones rapidas - early returns
        if (isEmptyString(id)) {
            return jsonResponse({ message: "Id is required" }, StatusCode.BAD_REQUEST);
        }

        // 4. Validaciones profundas (delega a validation/)
        const validation = await validate<X>({ ... });
        if (!validation.success) {
            return jsonResponse({ message: validation.message }, validation.status);
        }

        // 5. Orquestacion de repos (helpers definidos abajo)
        const normalized = sanitizeInput(body);
        const result = await new <X>Repository().method({ ... });
        if (!result) {
            return jsonResponse({ message: "..." }, StatusCode.INTERNAL_SERVER_ERROR);
        }

        // 6. Respuesta de exito
        return jsonResponse({ ... }, StatusCode.OK);
    } catch (error) {
        console.log("ERROR <VERBO_EN_MAYUSCULAS>", { error });
        return jsonResponse(
            { message: "An unexpected error occurred. Please try again later." },
            StatusCode.INTERNAL_SERVER_ERROR,
        );
    }
}

// Helpers privados a nivel módulo — DESPUÉS de la función principal (ver L5)
function sanitizeInput(body: I<Verb><Entity>Body) { ... }
function buildKey(x: string): string { ... }
```

## L1. Naming de archivo, función y body

| Concepto                  | Convención                                    | Ejemplos                                                    |
|---------------------------|------------------------------------------------|-------------------------------------------------------------|
| Archivo                   | `<verbo><Entidad>.ts`                          | `getFormConfig.ts`, `updateContextStatus.ts`, `assignApplicants.ts` |
| Export                    | `async function <verbo><Entidad>`              | `getFormConfig`, `assignApplicants`                         |
| Interfaz del body         | `I<Verb><Entity>Body`                          | `IUpdateContextStatusBody`, `IExportBody`, `IAssignApplicantsBody` |
| Sub-interfaces locales    | `I<Concepto>`                                  | `IAssignmentInput`, `IAssignmentResult`                     |

Verbos comunes: `get`, `create`, `update`, `delete`, `apply`, `request`, `verify`, `export`, `download`, `upload`, `attach`, `assign`. Si tu verbo no aparece en `logic/`, probablemente estás partiendo en dos lo que es un solo caso de uso.

## L2. Extracción de inputs

**Reglas estrictas de ubicación:**

| Tipo de input             | Dónde se extrae                                                                                                                          |
|---------------------------|------------------------------------------------------------------------------------------------------------------------------------------|
| `req.params`              | **Fuera del try**, una sola línea al inicio. Ejemplo: `const { id: code } = req.params as { id: string };`                               |
| `req.query.get(...)`      | **Fuera del try**, al inicio. Usar `getString(req.query.get("x"))` o `?? ""` según se quiera `undefined` o string vacío.                  |
| `req.json()`              | **Dentro del try**, primera línea. Body tipado con la interfaz local. Usar `.catch(() => ({}))` cuando se quiera tolerar JSON malformado.|
| `req.formData()`          | Dentro del try. Lectura de campos uno a uno y construcción del objeto local. Ver `uploadDocument.ts`.                                    |

```typescript
// ✅ Bien
export async function getApplicationDetail(req: HttpRequest): Promise<HttpResponseInit> {
    const { id: code } = req.params as { id: string };

    try {
        if (isEmptyString(code)) { ... }
        ...
    } catch (error) { ... }
}

// ❌ Mal — params dentro del try, sin razón
export async function getApplicationDetail(req: HttpRequest): Promise<HttpResponseInit> {
    try {
        const { id: code } = req.params as { id: string };
        ...
    } catch (error) { ... }
}
```

### Variantes del body parse

```typescript
// Variante 1 - body opcional/tolerante (preferido cuando empty body es valido)
const body: IListBody = await req.json().catch(() => ({})) as IListBody;

// Variante 2 - body obligatorio, JSON malformado cae al catch general (500)
const body: ICreateBody = await req.json() as ICreateBody;
```

`getApplicationList`, `exportApplications`, `updateContextStatus`, `assignApplicants` usan variante 1. `apply`, `createContext`, `verifyOTP`, `requestOTP` usan variante 2 (body siempre obligatorio).

## L3. Validaciones — orden y forma

Las validaciones siguen un orden de costo creciente:

1. **Presencia de campos** (`isEmptyString`, `typeof === "boolean"`, `Array.isArray && length`).
2. **Formato** (regex, enums, normalización rápida).
3. **Catálogo / BD** — delegado a `validation/<entity>.ts` (skill 04).
4. **Negocio** — chequeos cruzados que requieren múltiples repos.

Cada una retorna **temprano** con el `StatusCode` apropiado:

```typescript
if (isEmptyString(personId)) {
    return jsonResponse({ message: "ID is required" }, StatusCode.BAD_REQUEST);
}

const validation = await validateApplicant({ applicant });
if (!validation.success) {
    return jsonResponse({ message: validation.message }, validation.status);
}
```

**Mapeo de `StatusCode` por tipo de fallo:**

| Fallo                                              | StatusCode               |
|----------------------------------------------------|--------------------------|
| Campo requerido faltante / inválido                | `BAD_REQUEST`            |
| Token / sesión inválida                            | `UNAUTHORIZED`           |
| Recurso no existe en BD                            | `NOT_FOUND`              |
| Conflicto de negocio (ya existe, ya procesado)     | `CONFLICT` o `BAD_REQUEST` según contexto |
| Acción encolada / aceptada                         | `ACCEPTED`               |
| Demasiados intentos / cooldown                     | `TOO_MANY_REQUESTS`      |
| Entidad semánticamente inválida (post-parse)       | `UNPROCESSABLE_ENTITY`   |
| Repo retornó sentinela (`undefined`/`false`)       | `INTERNAL_SERVER_ERROR`  |

Ver skill 05 para los payload por status.

## L4. Repositorios — instanciación y orquestación

### Una vez → inline

```typescript
const businessAreas = await new BusinessAreaRepository().getByClientId({ clientId });
```

### Varias veces → hoist a const

```typescript
const otpSessionsRepo: OTPSessionRepository = new OTPSessionRepository();
const session = await otpSessionsRepo.getByDNIAndPhone({ DNI, phone });
// ... mas adelante
const otpSessionId = await otpSessionsRepo.create({ ... });
```

### Lecturas independientes → `Promise.all`

```typescript
const [emergencyContact, documents] = await Promise.all([
    new EmergencyContactRepository().getByPersonId({ personId }),
    new PersonDocumentRepository().getCurrentByPersonId({ personId }),
]);
```

### Repo retornó sentinela → mapear a error

Los repos atrapan errores internamente y devuelven `undefined`/`false`/`[]` (skill 03 R-sentinela). El handler debe **validar el centinela** y mapear a respuesta HTTP:

```typescript
const personId: string | undefined = await new PersonRepository().upsert({ ... });
if (!personId) {
    return jsonResponse(
        { message: "Error trying to process your application, try again later" },
        StatusCode.INTERNAL_SERVER_ERROR,
    );
}
```

**No** envolver llamadas a repos en try/catch internos — el repo ya hace eso.

## L5. Helpers privados — definición y ubicación

Para handlers complejos, los helpers viven **fuera del export**, en el mismo archivo, sin `export`, **definidos DESPUÉS de la función principal exportada**:

```typescript
// orden correcto: imports → interfaces locales → función principal → helpers

interface IEligibleAssignment extends ISanitizedAssignment {
    person: IMigrationPersonRow;
}

export async function assignApplicants(req: HttpRequest): Promise<HttpResponseInit> {
    // ... usa sanitizeAssignments() y buildPersonFullName() ...
}

function buildPersonFullName(person: IMigrationPersonRow): string {
    return [person.firstName, person.lastName1].filter(Boolean).join(" ").trim() || person.DNI;
}

function sanitizeAssignments(inputs: IAssignmentInput[]): ISanitizedAssignment[] {
    // ...
}
```

**Reglas:**
- **Definición DESPUÉS de la función principal.** El lector que abre el archivo encuentra primero el caso de uso completo (qué hace el endpoint, en qué orden) y luego baja a los detalles. Las declaraciones `function` son hoisted, así que JS no se molesta por el orden — es 100% una convención de legibilidad.
- Tanto `function` declaration como `const = (...) =>` arrow funcionan. **Mantén una sola convención dentro del archivo** (skill 08). `const arrow` no es hoisted, así que si usas esa forma, la definición debe estar antes del uso — preferir `function` declaration en este patrón.
- Helpers **no exportados**; si lo necesita otro logic, **muévelo a `src/shared/utils/`** y déjalo que cada consumidor lo importe desde ahí.
- Helpers async para sub-flujos son válidos (ver `generateAndEnqueueOTP` en `requestOTP.ts`). Si el helper devuelve `HttpResponseInit`, también atrapa con su propio try, pero solo si tiene lógica que pueda fallar de forma específica — en general, dejar que el catch global del handler atrape.

## L6. Comentarios — guía operativa

Los handlers reales del repo usan **comentarios de flujo en español, en minúscula, una línea por sección**:

```typescript
// validar entrada de parametros
if (isEmptyString(sessionId) || ...) { ... }

// obtener sesion otp
const otpSession = await new OTPSessionRepository().getBySessionId({ sessionId });

// ver si ya supero intentos fallidos
if (otpSession.retries >= 3) { ... }

// agrupar elegibles por (vacancyId, recruiterId) para un solo PUT al legacy por grupo
const groups: Map<string, IAssignmentGroup> = new Map();
```

**Reglas:**
- Una línea, minúscula, sin punto final.
- Describen la **intención de la sección**, no la línea de código de abajo.
- Marcan secciones lógicas de un handler largo (1 comentario cada ~10-15 líneas).
- **No** describir lo que el nombre del método ya dice.
- **No** dejar `console.log("A")`, `console.log("B")` (artefactos de debug — skill 08).

## L7. Respuestas de éxito

```typescript
// Lectura simple
return jsonResponse({ businessAreas }, StatusCode.OK);

// Lectura con campos derivados
return jsonResponse(
    { configType, fields },
    StatusCode.OK,
);

// Creación
return jsonResponse(
    { success: true, code: applicationCode, personId, message: "..." },
    StatusCode.CREATED,
);

// Acción encolada (no sincrónica)
return jsonResponse(
    { message: "OTP sent successfully", sessionId, expiryTime },
    StatusCode.ACCEPTED,
);

// Listado paginado
return jsonResponse(
    { pagination, applications },
    StatusCode.OK,
);
```

**Reglas:**
- El payload de respuesta es un objeto plano. No envolver en `{ data: ... }` por defecto.
- Para listados paginados, incluir `pagination` calculado vía `getPaginationSummary(...)`.
- En creaciones, devolver el ID/código del recurso creado.
- En acciones encoladas, devolver el `sessionId`/job id y tiempos relevantes.

## L8. Catch general

```typescript
} catch (error) {
    console.log("ERROR <VERBO_EN_MAYUSCULAS>", { error });
    return jsonResponse(
        { message: "An unexpected error occurred. Please try again later." },
        StatusCode.INTERNAL_SERVER_ERROR,
    );
}
```

**Reglas:**
- Prefijo `ERROR ` + descripción corta del endpoint en mayúsculas.
- Contexto en objeto: `{ error }` (Application Insights respeta structured logging).
- Mensaje al cliente: **siempre genérico**, nunca filtrar detalle técnico.
- `StatusCode.INTERNAL_SERVER_ERROR` (500).

## L9. Interfaces locales vs. compartidas

Las interfaces declaradas **dentro de un archivo de la capa logic** siguen dos reglas:

1. **Nunca se exportan.** Son detalle interno del handler (estructuras intermedias del flujo: agrupaciones, mapas, eligibles, etc.).
2. **Si una interfaz necesita ser consumida desde otro archivo** (otro handler, una validation, un repo, el frontend), no la marques como `export` y la dejes ahí — **muévela a `src/shared/interfaces/<IDominio>.ts`** y deja que cada consumidor la importe desde ahí.

La frontera es exactamente la misma que aplica a helpers (L5):

| Reuso                  | Dónde vive                                                                   |
|------------------------|------------------------------------------------------------------------------|
| Único — solo este logic | Local en el archivo, sin `export`                                            |
| Compartido — múltiples archivos | `src/shared/interfaces/<IDominio>.ts` con `export`                  |

### Qué va a `src/shared/interfaces/`

Lo que cruza capas (handler ↔ validation ↔ repo) o atraviesa el contrato HTTP (request body, response payload):

- Interfaz del request body (`IAssignApplicantsBody`)
- Forma de cada input crudo (`IAssignmentInput`)
- Forma normalizada post-sanitize (`ISanitizedAssignment`)
- Forma del resultado retornado al cliente (`IAssignmentResult`)
- Entidades del dominio (`IPerson`, `IApplicant`, `IContextForm`)

### Qué se queda local

Tipos auxiliares que solo el handler ve y que no significan nada fuera de él:

```typescript
// ✅ Bien — interfaces locales para estructuras intermedias del handler
interface IEligibleAssignment extends ISanitizedAssignment {
    person: IMigrationPersonRow;
}

interface IAssignmentGroup {
    vacancyId: string;
    recruiterId: string;
    persons: { code: string; personId: string; person: IMigrationPersonRow }[];
}
```

```typescript
// ❌ Mal — interfaz exportada desde la capa logic
export interface IAssignmentGroup { ... }
```

```typescript
// ❌ Mal — interfaz local copiada idéntica en otro handler
// (señal de que pertenece a src/shared/interfaces/)
interface IUploadedDocument { ... }   // ya existe en interfaces/IDocument.ts
```

## L10. Handlers complejos — particionar en secciones

Cuando un handler orquesta múltiples fases (validar → llamar servicio externo → marcar en BD), particionar visualmente con comentarios y mantener una sola función exportada:

```typescript
// validar usuario solicitante
if (!userId) { ... }

// parsear body y normalizar asignaciones
const body = await req.json().catch(() => ({})) as IAssignApplicantsBody;
const sanitized = ...;

// obtener en paralelo datos de migracion y triples ya procesados
const [migrationRows, processedTriples] = await Promise.all([ ... ]);

// primera pasada: filtrar persona invalida, ya procesada, no disponible o sin migracion
for (const a of sanitized) { ... }

// agrupar elegibles por (vacancyId, recruiterId) para un solo PUT al legacy por grupo
const groups: Map<string, IAssignmentGroup> = new Map();

// segunda pasada: invocar legacy y marcar como procesada
for (const group of groups.values()) { ... }
```

Cada sección hace **una sola cosa** y tiene su comentario al inicio. Si una sección crece a más de ~30 líneas, considera extraerla a un helper privado del módulo (siempre dentro del mismo archivo) o, si es genuinamente reutilizable, a `src/shared/utils/`.

## Anti-patrones

- ❌ `Postgres.getInstance()` o SQL crudo desde el handler. Es responsabilidad del repo (skill 03).
- ❌ Múltiples `try/catch` anidados dentro del handler. Solo uno general al final.
- ❌ Lanzar excepciones desde el handler. Toda salida es vía `jsonResponse`.
- ❌ Construir `HttpResponseInit` a mano (excepto para binarios — ver `exportApplications.ts`).
- ❌ Detalles técnicos del error en la respuesta al cliente.
- ❌ Validaciones duplicadas en handler y validation/. La fuente de verdad es validation/.
- ❌ Comentarios que repiten el código (`// obtener persona\nconst person = await ...getPersonById(...)`). Comentar la sección, no la línea.
- ❌ Repos instanciados condicionalmente dentro de cada rama del if cuando se usan en varias. Hoist a const al inicio.
- ❌ Mezclar `function` y `const arrow` para helpers en el mismo archivo (skill 08).
- ❌ Status literal en string (`person.status === "DISPONIBLE"`). Usar el enum del dominio (`ApplicationComputedStatus.AVAILABLE`).
- ❌ Helpers privados **antes** de la función principal. Van al final del archivo (L5).
- ❌ `export interface` desde un archivo de logic. Si necesita reuso, mover a `src/shared/interfaces/` (L9).
- ❌ Copiar la misma interfaz local en dos handlers distintos. Es la señal de que pertenece a `src/shared/interfaces/` (L9).

## Checklist antes de dar merge a un handler nuevo

- [ ] Nombre de archivo = nombre del export = `<verbo><Entidad>`.
- [ ] Body tipado con `I<Verb><Entity>Body` declarado en el mismo archivo (o importado desde `interfaces/` si se reutiliza).
- [ ] Params/query extraídos fuera del try; body parseado adentro.
- [ ] Validaciones con early return + `BAD_REQUEST` / `NOT_FOUND` / `CONFLICT` según corresponde.
- [ ] Validación profunda delegada a `validation/<entity>.ts` cuando aplica.
- [ ] Repos instanciados inline (1 uso) o como const al inicio (varios usos).
- [ ] Centinela del repo (`undefined`/`false`) mapeado a respuesta HTTP.
- [ ] Lecturas independientes en `Promise.all`.
- [ ] Enums usados en lugar de string literals para estados/tipos.
- [ ] Comentarios de flujo en español marcando las secciones.
- [ ] Un solo `try/catch` general al final con log `ERROR <VERBO>` + respuesta 500 genérica.
- [ ] **Helpers privados definidos DESPUÉS de la función principal exportada** (L5).
- [ ] **Ninguna interfaz local con `export`.** Si se reutiliza, vive en `src/shared/interfaces/` (L9).
- [ ] Sin `console.log("A")`/checkpoints de debug.
- [ ] Sin SQL ni `pg` importado.
