# SKILL 08 — Naming y convenciones de código

## Idiomas (importante: dos idiomas conviven)

| Capa                        | Idioma                                       |
|-----------------------------|-----------------------------------------------|
| Tablas y columnas BD        | **PascalCase español** (`Persona`, `FechaCreacion`) — para tablas nuevas en schemas `ops/auth/rys`. |
| Tablas legacy (`public.*`)  | **camelCase inglés/español** (`cliente.clienteId`, `usuario.usuarioId`) |
| Schemas                     | minúsculas (`ops`, `auth`, `rys`)            |
| Código TS (variables, funciones, interfaces) | **camelCase inglés** (`personId`, `getApplicationList`) |
| Interfaces                  | **`I` + PascalCase** (`IPerson`, `IApplicant`, `IContextForm`) |
| Enums                       | **PascalCase** con miembros UPPER_SNAKE (`StatusCode.BAD_REQUEST`, `Schemas.OPS`) |
| Comentarios y mensajes      | Mezcla: comentarios suelen ser español, mensajes HTTP en inglés |
| Archivos                    | camelCase para módulos (`getFormConfig.ts`); PascalCase para clases (`PersonRepository.ts`) |

**Regla:** el código TS habla inglés. La BD habla español. La frontera (alias `as "personId"` en queries SQL) es donde se traduce.

## Naming por tipo de archivo

| Patrón                              | Tipo                                |
|-------------------------------------|--------------------------------------|
| `<Entity>Repository.ts`             | Clase de acceso a datos              |
| `<entity>Queries.ts`                | Objeto con queries SQL crudas        |
| `<entity>Filter.ts`                 | Constructor de filtros dinámicos    |
| `<verb><Entity>.ts`                 | Logic / caso de uso (`apply.ts`, `createContext.ts`, `getFormConfig.ts`) |
| `<entity>.ts` (en `validation/`)    | Validador (`applicant.ts`, `context.ts`, `document.ts`) |
| `I<Entity>.ts`                      | Interface (`IPerson.ts`, `IApplicants.ts`) |
| `<purpose>.util.ts`                 | Utilities sin estado (`date.util.ts`, `phone.util.ts`, `validation.util.ts`) |
| `<Lib>.ts` (bajo `lib/`)            | Librería reutilizable como clase     |
| `<Domain>.ts` (en `enums/`)         | Enum de dominio (`Database.ts`, `StatusCodes.ts`) |

## Convenciones de funciones

### Variables descriptivas

**Regla absoluta:** los nombres de variables deben describir el dato que guardan o la función que cumplen. Nunca usar nombres genéricos (`data`, `obj`, `temp`, `res`, `val`, `result` como nombre final), abreviaciones crípticas (`usr`, `cfg`, `pg`) ni letras sueltas fuera de iteradores cortos.

```typescript
// ✅ Bien
const applicationCode: string = result.rows[0].code;
const isSessionExpired: boolean = elapsedSeconds > OTP_EXPIRY_TIME;
const paginatedApplications = await new ApplicationRepository().getList({ page, limit, filters });

// ❌ Mal
const data = result.rows[0].code;
const flag = elapsedSeconds > OTP_EXPIRY_TIME;
const res = await new ApplicationRepository().getList({ page, limit, filters });
```

### Object-destructured params

**Regla absoluta:** todas las funciones con más de un argumento o un argumento que podría crecer reciben un **objeto desestructurado**:

```typescript
// ✅ Sí
async getById({ personId }: { personId: string }): Promise<IPerson | undefined>
async upsert(person: Partial<IPerson> & { userId: string }): Promise<string | undefined>
const validation = await validateApplicant({ applicant });

// ❌ No
async getById(personId: string): Promise<IPerson | undefined>
```

Beneficios: argumentos opcionales sin orden, refactor sin romper llamadas, autodescriptivo en el call site.

### Return type explícito en funciones públicas

```typescript
async getById({ personId }: { personId: string }): Promise<IPerson | undefined> { ... }

export async function apply(req: HttpRequest): Promise<HttpResponseInit> { ... }
```

### Naming de booleanos y predicados

| Prefijo  | Uso                                                  |
|----------|------------------------------------------------------|
| `is*`    | Predicado puro: `isEmptyString`, `isNumber`, `isApiKeyValid`, `isUserAdmin` |
| `has*`   | Posesión: `hasDisease`, `hasDisability`               |
| `was*`   | Acción pasada: `wasSaved`, `wasDisabled`              |
| `should*` | Decisión: (no usado actualmente, reservar para esto) |

### Naming de coerción

`get*` para coerción defensiva de `unknown`:
- `getString(prop) → string | undefined`
- `getNumber(prop) → number | undefined`
- `getBoolean(prop) → boolean | undefined`
- `getNormalizedString(prop) → string | undefined` (trim + uppercase)

## Convenciones de interfaces

```typescript
export interface IApplicant {
    DNI: string;
    names: string;
    lastnames: string;
    // ...
}

export interface IApplication {
    contextFormId?: string;     // opcional con ?
    personId: string;
    formType: FormContextType;  // tipos de enum cuando aplica
}

export interface IApplicationItem {  // *Item para variantes de listado
    code: string;
    formType: FormContextType;
    // ...
    totalRecords: number;       // siempre incluir totalRecords en listados paginados
}
```

**Reglas:**
- Prefijo `I`, PascalCase.
- Campos opcionales con `?` solo cuando realmente pueden faltar.
- Variantes con sufijo: `IApplication` (entidad de escritura) vs `IApplicationItem` (entidad de listado).
- Acrónimos como `DNI`, `AFP`, `URL` se escriben en mayúsculas en la prop (`DNI: string`).
- Tipos enum se usan tipados: `formType: FormContextType` (no `string`).

## Convenciones de enums

### Cuándo crear un nuevo archivo de enum

Crear un archivo en `src/shared/enums/` cuando el valor tipado:
- Se persiste en BD o se transmite en la API (estados, tipos, categorías).
- Es un ID o UUID de un sistema externo que no debe hardcodearse.
- Es un código HTTP reutilizado en todo el backend.

Un enum en lugar de un string literal evita errores de tipeo y centraliza los valores válidos.

### Tipos de enum en el proyecto

#### 1. Enum de dominio — valores en español (persisten en BD)

```typescript
export enum FormContextType {
    RECRUITER = "RECLUTADOR",
    CLIENT = "CLIENTE",
    BUSINESS_AREA = "CUENTA",
}

export enum DocumentStatus {
    UPLOADING = "SUBIENDO",
    PENDING_VALIDATION = "PENDIENTE_VALIDACION",
    APPROVED = "APROBADO",
    REJECTED = "RECHAZADO",
}
```

El nombre del miembro es inglés (lo usa el código TS); el valor es el string que se persiste en BD (español). Esta es la frontera idiomática del proyecto.

#### 2. Enum de estados computados — valores en inglés (no persisten en BD)

```typescript
export enum ApplicationComputedStatus {
    PROCESSED = "PROCESADO",
    DISABLED = "INHABILITADO",
    DISABLED_CLIENT = "INHABILITADO_CLIENTE",
    DISABLED_PROCESS = "INHABILITADO_PROCESO",
    INACTIVE_VACANCY = "VACANTE_INACTIVA",
    ASSIGNED = "ASIGNADO",
    ACTIVE_PROCESS = "PROCESO_ACTIVO",
    AVAILABLE = "DISPONIBLE",
}
```

Usar para estados que se **calculan en runtime** combinando múltiples columnas, no para un campo único de la BD. Centraliza la lógica de qué significa cada estado sin duplicar strings en el código.

#### 3. Enum de infraestructura BD (Schemas y Tables)

```typescript
export enum Schemas {
    OPS = "ops",
    RYS = "rys",
    AUTH = "auth",
    MONITOREO = "monitoreo",
}

export enum Tables {
    PERSON = "Persona",
    APPLICATION = "Postulacion",
    OTP_SESSION = "SesionOTP",
    // ...
}
```

Estos enums son los únicos que el `QueryBuilder` y los repos deben usar — nunca strings inline para schema o tabla.

#### 4. Enum de IDs externos (`LegacyCatalogs`)

Para IDs/UUIDs de sistemas externos que no cambian pero que no deben hardcodearse en el código:

```typescript
export enum LegacyContactType {
    EMAIL = "uuid-del-sistema-legacy-para-email",
    WSP = "uuid-del-sistema-legacy-para-whatsapp",
}

export enum LegacyEpp {
    SHOE = "uuid-shoe",
    PANTS = "uuid-pants",
    SHIRT = "uuid-shirt",
}
```

Ventaja: si el sistema externo cambia un ID, el cambio es en un solo lugar. Nunca esparcir estos UUIDs en el código.

#### 5. Enum de códigos HTTP (`StatusCode`)

```typescript
export enum StatusCode {
    OK = 200,
    CREATED = 201,
    BAD_REQUEST = 400,
    UNAUTHORIZED = 401,
    NOT_FOUND = 404,
    CONFLICT = 409,
    INTERNAL_SERVER_ERROR = 500,
    // ...
}
```

Usar siempre `StatusCode.X` — nunca números literales en `jsonResponse`.

### Regla de naming de enums

| Elemento | Convención | Ejemplo |
|----------|-----------|---------|
| Nombre del enum | PascalCase, singular | `DocumentStatus`, `FormContextType` |
| Miembro del enum | UPPER_SNAKE_CASE | `PENDING_VALIDATION`, `BUSINESS_AREA` |
| Valor del miembro (dominio BD) | español, UPPER_SNAKE_CASE | `"PENDIENTE_VALIDACION"`, `"CUENTA"` |
| Valor del miembro (infra/HTTP) | numérico o minúsculas | `200`, `"ops"`, `"rys"` |

**Regla:** los valores del enum son **el valor que se persiste o transmite** (string en BD/API), no necesariamente el mismo string que el nombre. Esto permite que el código use inglés mientras la BD usa español: `FormContextType.RECRUITER` se persiste como `"RECLUTADOR"`.

## Convenciones de imports

Orden (no es enforced por linter, pero es el de facto en el repo):
1. Imports de `@azure/functions`.
2. Otros imports externos (`pg`, `bcryptjs`, `nanoid`, `crypto`).
3. Imports relativos:
   - `enums/`
   - `interfaces/`
   - `utils/`
   - `database/`
   - `lib/`
   - `repository/`
   - `validation/`
   - `services/`

Path relativo, no path absoluto (`../../` es común).

## Funciones flecha vs `async function`

| Patrón                                   | Cuándo se usa                                  |
|------------------------------------------|------------------------------------------------|
| `export async function name(...) { ... }` | Handlers de HTTP, logic exports principales    |
| `export const name = async (...) => { ... }` | Utilities, validators, helpers              |

Sea cual sea, mantener consistencia dentro del mismo archivo.

## Logging

```typescript
// Información de depuración
console.log("A");  // checkpoints simples (común durante debugging)
console.log("REQUEST IN PARSE JSON BODY:", request);
console.log("QUERY", { query });

// Errores
console.log("ERROR GETTING PERSON BY ID", { error });
console.error("ERROR VALIDATING APPLICANT", error);
```

**Convención:**
- Prefijo `ERROR <DESCRIPCION_EN_MAYUSCULAS>` para mensajes de error.
- Adjuntar contexto como **objeto** (`{ error }`, `{ query }`) — Application Insights respeta structured logging.

## Comentarios

- **Cabeceras de función** usan JSDoc cuando agregan info no obvia (parámetros, lo que se devuelve, ejemplos):

```typescript
/**
 * Hashes a plain-text password using bcrypt.
 *
 * @param params.password   - Plain-text password to hash.
 * @param params.saltRounds - Number of bcrypt salt rounds (default: 10).
 * @returns The bcrypt hash string.
 */
static async hashPassword(params: { password: string; saltRounds?: number }): Promise<string> { ... }
```

- **Inline en español** para comentarios de flujo:

```typescript
// si existe otp verificar que haya pasado 3 minutos desde el ultimo envio
const elapsedSeconds = calculateElapsedTime(otpSession.createdAt, TimeUnits.SECONDS);

// ver si ya supero intentos fallidos
if (otpSession.retries >= 3) { ... }
```

- **No usar comentarios para describir QUÉ hace la línea siguiente** si el nombre lo dice. Comentarios para el **por qué** o invariantes no obvios.

## Convenciones específicas del repo

### `console.log("<LETRA>")` como checkpoints

Hay muchos `console.log("A")`, `console.log("B")`, etc. en logic functions. **No replicarlo en código nuevo** — son artefactos de debugging. Quitar antes de merge.

### Repos sin método explícito por filtros

Cuando hay múltiples lookups por una entidad, exponer un método por filtro común (no un genérico `find()` con args):

```typescript
class ContextFormRepository {
    async getContextByRecruiterAndVacancy({ recruiter, vacancy }) { ... }
    async getContextByClient({ client }) { ... }
    async getContextByBusinessArea({ businessArea }) { ... }
    async getContextByFormId({ formId }) { ... }
    async getContextByFormIdIncludingInactive({ formId }) { ... }
}
```

Más verboso pero deja el call site totalmente legible.

### `removeUndefinedFromObject` antes de cualquier write

Patrón obligatorio para que el QueryBuilder no escriba `null` donde el negocio quería "no tocar":

```typescript
data: removeUndefinedFromObject({
    Field1: getString(input.field1),
    Field2: getNumber(input.field2),
    // ...
}),
```

`getString` ya retorna `undefined` para strings vacíos. `removeUndefinedFromObject` los descarta. Lo que queda son solo los campos con valor real.
