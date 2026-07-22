# SKILL 03 — Base de datos, QueryBuilder y patrón Repository

## Pool de Postgres (singleton)

`src/shared/database/postgres.ts`:

```typescript
import { Pool } from "pg";

export enum Environments { DEV = "DEV", LOCAL = "LOCAL", PROD = "PROD" }

export interface IQuery {
  text: string;
  values?: string[] | string[][] | number[] | number[][];
}

export class Postgres {
  private static instance: Pool = undefined;

  public static async getInstance(): Promise<Pool> {
    if (!Postgres.instance) {
      this.instance = new Pool({
        user: process.env.PGUSER,
        host: process.env.PGHOST,
        database: process.env.PGDATABASE,
        password: process.env.PGPASSWORD,
        port: parseInt(process.env.PGPORT),
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        ssl: process.env.ENV !== Environments.LOCAL,
      });
    }
    return this.instance;
  }

  // explain() — para benchmarks/diagnóstico
}
```

**Reglas:**
- Una sola instancia de `Pool` por proceso (singleton).
- SSL **solo** se desactiva cuando `ENV=LOCAL`.
- `max: 10` conexiones — adecuado para Function App con concurrencia baja-media.
- Todo repo accede al pool con `await Postgres.getInstance()`.

## Esquema de base de datos

Tres schemas separan dominios:

| Schema | Contenido                                          |
|--------|----------------------------------------------------|
| `ops`  | Datos operacionales: `Persona`, `Vacante`, `Cliente`, `AreaNegocio`, catálogos (`Genero`, `AFP`, `Banco`, `Pais`, etc.) |
| `auth` | Autenticación: `Usuario`, `SesionOTP`                |
| `rys`  | Reclutamiento y selección: `Postulacion`, `ContextoFormulario`, `ConfiguracionFormulario` |

**Convención de columnas en BD** — usar PascalCase español entre comillas dobles:
- IDs: `"PersonaId"`, `"VacanteId"`, `"PostulacionId"`
- Campos auditoría: `"FechaCreacion"`, `"UsuarioCreacion"`, `"FechaActualizacion"`, `"UsuarioActualizacion"`
- Soft delete: `"Vigente" boolean NOT NULL DEFAULT true`
- Defaults: `now()` para timestamps, `true` para `Vigente`

**Tablas legacy** (en `public`) usan camelCase porque vienen de otro sistema:
- `cliente.clienteId`, `usuario.usuarioId`, `"areaNegocio"."areaNegocioId"`

Las queries cruzan ambos universos con `JOIN`.

## QueryBuilder

`src/shared/lib/queryBuilder/QueryBuilder.ts` — librería interna para **escrituras** parametrizadas. Cuatro métodos estáticos:

| Método              | Para                                                      |
|---------------------|-----------------------------------------------------------|
| `QueryBuilder.insert` | INSERT simple o múltiple, opcional `ON CONFLICT DO NOTHING` |
| `QueryBuilder.update` | UPDATE con cláusula `WHERE col IN (...)`                |
| `QueryBuilder.upsert` | INSERT ... ON CONFLICT (...) DO UPDATE SET ...           |
| `QueryBuilder.delete` | DELETE con WHERE (requiere opt-in explícito para borrado masivo) |

Todas devuelven `{ text: string, values: unknown[] }` listo para pasar a `pool.query(...)`.

### Seguridad

Todos los identificadores (schema/table/column) se validan contra `/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/` — cualquier identificador con caracteres fuera del set lanza `InvalidSqlIdentifierError`. Los **valores** siempre van por placeholders (`$1`, `$2`, ...). Esto cierra inyección SQL tanto por dato como por identificador.

### Patrón típico — upsert

Extraído de `PersonRepository.upsert`:

```typescript
const query = QueryBuilder.upsert({
    schema: Schemas.OPS,
    tableName: Tables.PERSON,
    data: removeUndefinedFromObject({
        PersonaId: randomUUID(),
        DNI: getString(person.DNI),
        PrimerNombre: getString(person.names?.split(" ")[0])?.toUpperCase(),
        // ... resto de columnas mapeadas desde el dominio
        FechaCreacion: getCurrentISODate(),
        UsuarioCreacion: person.userId,
        FechaActualizacion: getCurrentISODate(),
        UsuarioActualizacion: person.userId,
    }),
    conflictColumns: ["DNI"],
    excludeFromInsert: ["FechaActualizacion", "UsuarioActualizacion"],
    excludeFromUpdate: ["PersonaId", "FechaCreacion", "UsuarioCreacion"],
    returning: { PersonaId: "personId" },
});

const result: QueryResult = await database.query(query);
return result.rows[0].personId;
```

Reglas:
- `removeUndefinedFromObject(...)` antes de pasar al builder — evita escribir `null` accidentalmente.
- `excludeFromInsert: ["FechaActualizacion", "UsuarioActualizacion"]` — al **insertar** no se setea Fecha/Usuario actualización (se quedan en NULL para registros nuevos).
- `excludeFromUpdate: [<PK>, "FechaCreacion", "UsuarioCreacion"]` — al hacer `UPDATE` por conflicto, **nunca** se sobreescribe la PK ni los datos de creación.
- `returning: { ColBD: "aliasCamelCase" }` — usar el form objeto para renombrar al alias del dominio.

### Patrón típico — update con WHERE IN

```typescript
const query = QueryBuilder.update({
    schema: Schemas.AUTH,
    tableName: Tables.OTP_SESSION,
    data: removeUndefinedFromObject({
        Intentos: getNumber(otpSession.retries),
        Verificado: getBoolean(otpSession.verified),
        FechaActualizacion: getCurrentISODate(),
    }),
    whereIn: { SesionOTPId: [otpSession.otpSessionId] },
});
```

`whereIn` se serializa como `WHERE "Col" IN ($n, $n+1, ...)`. Para igualdad simple, se pasa un array de un solo elemento.

## Patrón Repository

**Cada carpeta `<entity>Repo/` contiene dos archivos:**

### 1. `<entity>Queries.ts` — SQL crudo para reads

Objeto con factories que devuelven `{ text, values }`:

```typescript
// src/shared/repository/personRepo/personQueries.ts
export const personQueries = {
    personById: ({ personId }: { personId: string }) => ({
        text: `
            select  p."PersonaId" as "personId",
                    p."DNI" as "DNI",
                    p."Telefono" as phone,
                    p."PrimerNombre" || ' ' || p."SegundoNombre" as names,
                    ...
            from ops."Persona" p
            where p."PersonaId" = $1
        `,
        values: [personId]
    }),
    idAndPhoneByDNI: ({ DNI }: { DNI: string }) => ({
        text: `select p."PersonaId" as "personId", p."Telefono" as phone from ops."Persona" p where p."DNI" = $1`,
        values: [DNI]
    }),
}
```

Reglas para queries:
- Alias en doble comilla cuando el alias contiene mayúsculas o caracteres especiales: `as "personId"`, `as "DNI"`.
- Identificadores BD entre dobles comillas porque son PascalCase: `p."Telefono"`.
- Concatenación SQL con `||` para campos derivados (`PrimerNombre || ' ' || SegundoNombre as names`).
- `count(1) over() as "totalRecords"` para devolver el total junto con la página (evita un segundo query).

### 2. `<Entity>Repository.ts` — clase con métodos async

```typescript
// src/shared/repository/personRepo/PersonRepository.ts
export class PersonRepository {
    async getById({ personId }: { personId: string }): Promise<IPerson | undefined> {
        try {
            const database: Pool = await Postgres.getInstance();
            const query = personQueries.personById({ personId });
            const result: QueryResult = await database.query(query);
            return result.rows.length > 0 ? result.rows[0] : undefined;
        } catch (error) {
            console.log("ERROR GETTING PERSON BY ID", { error });
            return undefined;
        }
    }

    async upsert(person: Partial<IPerson> & { userId: string }): Promise<string | undefined> {
        try {
            const database: Pool = await Postgres.getInstance();
            const query = QueryBuilder.upsert({ /* ... */ });
            const result: QueryResult = await database.query(query);
            return result.rows[0].personId;
        } catch (error) {
            console.log("ERROR UPSERTING PERSON", { error });
            return undefined;
        }
    }
}
```

**Reglas:**
- Cada método envuelto en `try/catch`.
- En error: `console.log("ERROR <DESCRIPTIVA>", { error })` + retornar un valor sentinela:
  - `undefined` para fetches/escrituras que devuelven entidad o ID.
  - `[]` para listados.
  - `false` para operaciones boolean.
- Métodos reciben **siempre un objeto** desestructurado (`{ personId }`), nunca posicional. Esto facilita llamadas con todos los campos opcionales.
- El tipo de retorno declara explícitamente `| undefined` cuando puede fallar.

## Reglas estrictas de la capa Repository

Aplican a cualquier archivo `<Entity>Repository.ts`. Las violaciones se rechazan en code review — son la diferencia entre un repo que se ve como los demás y uno que mete deuda técnica.

### R1. Cero comentarios en el repositorio

No JSDoc, no comentarios inline, no encabezados explicativos. El archivo se autodocumenta vía nombres de método, nombres de columna y el archivo de queries.

```typescript
// ❌ Mal — comentario describe el QUÉ que el nombre ya describe
/** Persiste un documento en la BD */
async create(document: IDocument): Promise<string | undefined> { ... }

// ❌ Mal — comentario que repite el código
// Paso 1: marcar versión anterior como no vigente
await database.query(query);

// ✅ Bien — sin comentarios
async create(document: IDocument): Promise<string | undefined> { ... }
```

Si necesitas explicar **por qué** algo se hace, ese "por qué" pertenece a la capa logic, no al repo. El repo solo traduce input de dominio → query → ejecutar → retornar.

### R2. Una query por método

Cada método del repositorio ejecuta **exactamente una** sentencia SQL. Si una operación de negocio necesita varias queries, las exponemos como métodos separados y se orquestan desde la capa **logic** (`<verb><Entity>.ts`).

```typescript
// ❌ Mal — un solo método con UPDATE + INSERT + INSERT y BEGIN/COMMIT
async save(input): Promise<...> {
    const client = await pool.connect();
    await client.query("BEGIN");
    await client.query(updateQuery);
    await client.query(insertDocQuery);
    await client.query(attachQuery);
    await client.query("COMMIT");
}

// ✅ Bien — tres métodos atómicos, orquestación en logic
class PersonaDocumentoRepository {
    async markPreviousAsNotCurrent({ ... }): Promise<boolean> { ... }
    async create(document): Promise<string | undefined> { ... }
    async attach({ ... }): Promise<boolean> { ... }
}

// Y en src/shared/logic/application/uploadDocument.ts:
await repo.markPreviousAsNotCurrent({ ... });
const docId = await repo.create({ ... });
await repo.attach({ applicationId, personaDocumentoId: docId, ... });
```

**Consecuencia:** no hay transacciones que envuelvan múltiples queries. Si una operación parcial falla, la capa logic decide qué hacer (compensar, abortar, ignorar). El repo nunca abre transacciones.

### R3. Variable de conexión `database`, no `pool` ni `client`

```typescript
// ❌ Mal
const pool: Pool = await Postgres.getInstance();
const client = await pool.connect();

// ✅ Bien
const database: Pool = await Postgres.getInstance();
```

Esto implica que no usamos `pool.connect()` ni `client.query()` — todas las queries se lanzan vía `database.query(query)` directamente sobre el pool.

### R4. Asignar la query a variable, después ejecutarla

```typescript
// ❌ Mal — query inline en la llamada a query()
const result: QueryResult = await database.query(
    QueryBuilder.insert({ schema: Schemas.OPS, ... }),
);

// ✅ Bien — query en variable, llamada limpia
const query = QueryBuilder.insert({ schema: Schemas.OPS, ... });
const result: QueryResult = await database.query(query);
```

El nombre estándar es `query`. Para reads que vienen del archivo `queries.ts` se tipa explícito: `const query: IQuery = personQueries.personById({ personId });`.

### R5. Parámetros de método en **inglés**

Los nombres de parámetro y propiedades de objetos destructurados van en inglés. El español aparece **solo** dentro del bloque `data: { ... }` cuando se mapea a columnas reales de la BD.

```typescript
// ❌ Mal — params en español
async getIdByCode({ codigo }: { codigo: string }) { ... }
async markAsNotCurrent({ codigoTipo }: { codigoTipo: string }) { ... }

// ✅ Bien — params en inglés; columnas en español al final
async getIdByCode({ code }: { code: string }) {
    const query = QueryBuilder.update({
        data: removeUndefinedFromObject({
            Vigente: false,                        // ← columna BD, español
            UsuarioActualizacion: getString(userId),
        }),
        whereIn: { TipoDocumentoCodigo: [code] },  // ← columna BD, español
    });
}
```

La frontera idiomática (skill 08) es **el objeto `data` del QueryBuilder y los identificadores SQL en el archivo `queries.ts`**. Todo lo demás habla inglés.

### R6. Estados y categorías pasan como enum, nunca hardcoded

```typescript
// ❌ Mal — string literal en el repo
data: removeUndefinedFromObject({
    Estado: "APROBADO",
    Tipo: "RECLUTADOR",
})

// ✅ Bien — el caller pasa el valor tipado vía enum
async create(document: IPersonaDocumento & { userId: string }) {
    const query = QueryBuilder.insert({
        data: removeUndefinedFromObject({
            Estado: document.status,        // DocumentStatus.APPROVED → "APROBADO"
            // ...
        }),
    });
}
```

El enum vive en `src/shared/enums/<Domain>.ts` (ej. `DocumentStatus.ts`, `FormContextTypes.ts`). El valor del miembro es exactamente el string que persiste la BD; el nombre del miembro es el alias inglés que usa el código (ver skill 08).

### R7. No persistir valores que ya son default en BD

Si la columna tiene `DEFAULT true` o `DEFAULT now()`, **no** la incluyas en el `data: {...}` de un INSERT. Deja que la BD aplique el default.

```typescript
// ❌ Mal — Vigente tiene DEFAULT true en la tabla
data: removeUndefinedFromObject({
    PersonaDocumentoId: randomUUID(),
    Vigente: true,                  // ← redundante, lo mete la BD
})

// ✅ Bien — solo incluir cuando se desvía del default
data: removeUndefinedFromObject({
    PersonaDocumentoId: randomUUID(),
    // Vigente queda como true por default
})
```

La excepción es el UPDATE: ahí sí seteamos `Vigente: false` porque estamos cambiando el valor explícitamente.

### R8. Un repositorio = una tabla

Cada `<Entity>Repository.ts` está acoplado a **una sola tabla** de la BD. Si una operación de negocio necesita escribir en varias tablas, cada tabla tiene su propio repositorio y la capa logic los orquesta.

```typescript
// ❌ Mal — un repo manejando dos tablas
class PersonDocumentRepository {
    async create(document)            // INSERT en ops."PersonaDocumento"
    async attach({ applicationId })   // INSERT en rys."PostulacionDocumento"  ← otra tabla
}

// ✅ Bien — un repo por tabla
class PersonDocumentRepository {
    async markPreviousAsNotCurrent({ ... })   // ops."PersonaDocumento"
    async create(document)                    // ops."PersonaDocumento"
}

class ApplicationDocumentRepository {
    async create({ applicationId, personDocumentId, userId })   // rys."PostulacionDocumento"
}
```

Pista para detectar el problema: si en el mismo repo aparecen dos valores distintos de `Tables.*` en los `QueryBuilder`, está violando R8.

### R9. Directorios, archivos, clases e interfaces en **inglés**

El idioma del código TS es inglés (skill 08). Esa regla se aplica también a la estructura del repo:

| Capa                              | Idioma   | Ejemplo                                                        |
|-----------------------------------|----------|----------------------------------------------------------------|
| Carpeta del repo                  | inglés   | `personDocumentRepo/`, `applicationDocumentRepo/`              |
| Archivo de la clase               | inglés   | `PersonDocumentRepository.ts`                                  |
| Nombre de la clase                | inglés   | `class PersonDocumentRepository`                               |
| Archivo de queries                | inglés   | `personDocumentQueries.ts`                                     |
| Interfaz de la entidad            | inglés   | `IPersonDocument`                                              |
| Métodos                           | inglés   | `getIdByCode`, `markPreviousAsNotCurrent`, `create`, `attach`  |
| Parámetros y propiedades del DTO  | inglés   | `{ personId, documentType, userId }`                           |
| Columnas SQL (en `data`/`whereIn`/queries.ts) | **español** | `PersonaId`, `TipoDocumentoCodigo`, `FechaCreacion`     |
| Valor del miembro de Tables enum  | **español** | `PERSON_DOCUMENT = "PersonaDocumento"`                       |

```typescript
// ❌ Mal — directorio y clase en español
src/shared/repository/personaDocumentoRepo/PersonaDocumentoRepository.ts
export class PersonaDocumentoRepository { ... }

// ✅ Bien
src/shared/repository/personDocumentRepo/PersonDocumentRepository.ts
export class PersonDocumentRepository { ... }
```

El español **solo** aparece donde toca BD: el string del enum `Tables`, los identificadores en las queries SQL (`"PersonaId"`, `"FechaCreacion"`), y las claves del objeto `data` del QueryBuilder.

### R10. El parámetro de entrada se llama como la entidad, no `input`

```typescript
// ❌ Mal
async create(input: IDocument & { userId: string }) { ... }
async save(params: { ... }) { ... }

// ✅ Bien — nombre de la entidad
async create(document: IDocument & { userId: string }) { ... }
async upsert(person: Partial<IPerson> & { userId: string }) { ... }

// O destructuring directo cuando son <= 3-4 campos
async getIdByCode({ code }: { code: string }) { ... }
async attach({ applicationId, personaDocumentoId, userId }) { ... }
```

`input`, `params`, `args` son nombres genéricos prohibidos en repos.

### Resumen del esqueleto canónico

```typescript
async <verb><Entity>(<entity|{ params }>): Promise<...> {
    try {
        const database: Pool = await Postgres.getInstance();
        const query = QueryBuilder.<insert|update|upsert>({ ... });  // o queries.xxx({ ... })
        const result: QueryResult = await database.query(query);
        return <result.rows[0].alias | result.rows.length > 0>;
    } catch (error) {
        console.log("ERROR <DESCRIPTIVA>", { error });
        return <undefined | false | []>;
    }
}
```

Si tu método no encaja en este esqueleto, probablemente está violando alguna de R1-R10.

### Reintentos automáticos (códigos únicos)

Cuando se genera un código tipo `TW-XXXXXX` con `nanoid` y la tabla tiene UNIQUE, el repo reintenta hasta `MAX_RETRIES` antes de rendirse. Patrón extraído de `ApplicationRepository.create`:

```typescript
async create({ attempt = 1, ...application }: IApplication & { attempt?: number }): Promise<string | undefined> {
    try {
        // ... build query con this.generateCode()
        const result = await database.query(query);
        return result.rows[0].code;
    } catch (error) {
        if (error instanceof Error && error.message.includes("duplicate key")
            || error.code === '23505' && attempt < this.MAX_RETRIES) {
            return this.create({ ...application, attempt: attempt + 1 });
        }
        console.log(`ERROR CREATING APPLICATION AFTER ${this.MAX_RETRIES} ATTEMPTS`, { error });
        return undefined;
    }
}
```

`MAX_RETRIES = 5` por convención. El método detecta colisión por mensaje (`duplicate key`) o `errno` Postgres (`23505`).

## Paginación

Helper en `src/shared/utils/functions.util.ts`:

```typescript
export const getPaginationFilter = (params: { page?: number, limit?: number }) => {
  const { page, limit } = params;
  return `${!limit ? "" : `LIMIT ${limit}`}
    ${!page || !limit ? "" : `OFFSET ${(page - 1) * limit}`}`;
}
```

Se intercala en el SQL del query:

```typescript
text: `
    select ... count(1) over() as "totalRecords"
    from ...
    where ...
    order by p."FechaCreacion" desc
    ${getPaginationFilter({ page, limit })}
`,
```

Y al armar la respuesta:

```typescript
const pagination: IPagination = getPaginationSummary({
    totalCurrentRecords: applications.length,
    totalRecords: applications.length > 0 ? applications[0].totalRecords : 0,
    page,
    limit,
});

return jsonResponse({ pagination, applications }, StatusCode.OK);
```

## Filtros dinámicos (ILIKE)

Patrón en `<entity>Filter.ts` (ej. `applicationFilter.ts`):

```typescript
export function getApplicationFilters({ filters }: { filters: IApplicationFilter }): string[] {
    const filterList: string[] = [];

    const getValues = (values?: unknown) => {
        if (!Array.isArray(values)) return "";
        return values
            .filter((v): v is string => typeof v === "string" && v.trim() !== "")
            .map((v) => v.trim())
            .map((v) => `'${v.replace(/'/g, "''")}%'`)   // Escapa quotes + sufijo ILIKE
            .join(", ");
    };

    const getIlikeAny = (field: string, values?: unknown) => {
        const filterValues = getValues(values);
        if (!filterValues) return;
        filterList.push(`${field} ilike any(array[${filterValues}])`);
    };

    getIlikeAny('p."Codigo"', filters.code);
    getIlikeAny('pe."DNI"', filters.DNI);
    // ...
    return filterList;
}
```

Los filtros se inyectan en el WHERE del SQL mediante `${filters.length > 0 ? \`and ${filters.join(" and ")}\` : ""}`.

**⚠️ Esto interpola SQL.** Solo funciona porque:
1. `getValues()` escapa comillas (`'`) duplicándolas.
2. El nombre del campo (`field`) es una **constante de código**, no input del usuario.

Para nuevos proyectos, es preferible portar este patrón también a `QueryBuilder` (no está hoy). Mientras tanto: nunca pasar `field` como input externo.

## Enums de schema y tabla

`src/shared/enums/Database.ts`:

```typescript
export enum Schemas {
    OPS = "ops",
    RYS = "rys",
    AUTH = "auth",
}

export enum Tables {
    PERSON = "Persona",
    APPLICATION = "Postulacion",
    EMERGENCY_CONTACT = "ContactoEmergencia",
    CONTEXT_FORM = "ContextoFormulario",
    OTP_SESSION = "SesionOTP",
    CONFIG_FORM = "ConfiguracionFormulario",
}
```

Usar siempre estos enums en `QueryBuilder` — nunca strings inline.

## Requisito previo: contexto de tabla

Antes de implementar cualquier funcionalidad que interactúe con la base de datos (repositorio, query, lógica de negocio con persistencia), el modelo **necesita conocer la estructura exacta de la tabla involucrada**.

Si el usuario no proporcionó ese contexto, preguntar:

> "Para implementar esto necesito conocer la tabla que va a soportar esta funcionalidad. ¿Me podés compartir su estructura (DDL o descripción de columnas)? Si todavía no existe, también puedo proponerte un modelo de datos que la soporte — ¿preferís eso?"

**Regla:** nunca asumir nombres de columnas, tipos de datos ni constraints. Solo escribir código de repositorio contra una estructura conocida y explícita.

---

## DDL — Reglas de generación

### Flujo de trabajo

- **Nunca generar DDL sin que el usuario lo solicite explícitamente** para un modelo concreto.
- El usuario **debe indicar el schema de destino**. Nunca usar `public`; siempre uno de los schemas declarados (`ops`, `auth`, `rys` u otro schema explícito del proyecto).

### Convenciones de escritura

- Todo identificador (tabla, columna, tipo enum, constraint, índice) en **PascalCase**, excepto el nombre del schema (siempre minúsculas).
- Nombre de tabla y columnas estrictamente en **PascalCase español** entre comillas dobles.
- Las llaves primarias son siempre **`VARCHAR(50)`**. Nunca usar `UUID`.

### Tipos enum

Los `TYPE ENUM` se crean en el mismo schema de la tabla que los usa:

```sql
create type rys."EstadoPostulacion" as enum ('ACTIVO', 'INACTIVO', 'FINALIZADO');
```

### Columnas de auditoría (obligatorias en toda tabla nueva)

| Columna | Tipo | Default |
|---------|------|---------|
| `"FechaCreacion"` | `TIMESTAMPTZ NOT NULL` | `DEFAULT now()` |
| `"UsuarioCreacion"` | `VARCHAR(50) NOT NULL` | — |
| `"FechaActualizacion"` | `TIMESTAMPTZ` | — |
| `"UsuarioActualizacion"` | `VARCHAR(50)` | — |

### Unique constraints

Nomenclatura: `"NombreTabla_NombreColumnaOColumnas_UQ"`

```sql
-- columna única
constraint "Persona_DNI_UQ" unique ("DNI")

-- clave única compuesta
constraint "Postulacion_PersonaId_VacanteId_UQ" unique ("PersonaId", "VacanteId")
```

### Formato de SQL (DDL y queries)

- Palabras clave SQL en **minúsculas** (`create`, `select`, `from`, `where`, `insert into`, etc.).
- Indentación con **un solo espacio**, nunca tabs.
- Cada cláusula principal en su propia línea.

Ejemplo canónico de DDL completo:

```sql
create type rys."EstadoPostulacion" as enum ('ACTIVO', 'INACTIVO', 'FINALIZADO');

create table rys."Postulacion" (
 "PostulacionId" varchar(50) not null,
 "PersonaId" varchar(50) not null,
 "VacanteId" varchar(50) not null,
 "Estado" rys."EstadoPostulacion" not null,
 "Vigente" boolean not null default true,
 "FechaCreacion" timestamptz not null default now(),
 "UsuarioCreacion" varchar(50) not null,
 "FechaActualizacion" timestamptz,
 "UsuarioActualizacion" varchar(50),
 constraint "Postulacion_pk" primary key ("PostulacionId"),
 constraint "Postulacion_PersonaId_VacanteId_UQ" unique ("PersonaId", "VacanteId")
);
```

### Optimización de consultas e índices

Mismo workflow que para algoritmos en código (skill 10, regla 0): cuando se detecta una query mejorable, **nunca implementar la mejora directamente**. Siempre presentar la propuesta y esperar aprobación explícita del usuario.

Formato para presentar la propuesta:

```
⚠️ Query mejorable detectada

**Qué está mal:** [descripción del problema — full-scan, subquery redundante, N+1, etc.]
**Impacto:** [qué mejora — índice, plan de ejecución, latencia estimada]

**Query actual:**
[query actual]

**Propuesta:**
[query mejorada]

¿Aplicamos esta mejora?
```

Casos típicos donde proponer mejora:
- Full-scan en tabla grande sin índice en la columna del `WHERE` o `JOIN`.
- Subquery correlacionada que puede reemplazarse con un `JOIN`.
- N queries en loop que pueden consolidarse en una sola con `IN (...)` o un `JOIN`.
- `SELECT *` cuando solo se usan algunas columnas.

Sugerir índices cuando una columna usada en `WHERE`, `JOIN` o `ORDER BY` no esté indexada y el volumen de datos lo justifique:

```sql
-- Sugerencia de índice: acelera búsquedas por PersonaId en Postulacion
create index "Postulacion_PersonaId_idx" on rys."Postulacion" ("PersonaId");
```

## Triggers en BD (sincronización de columnas duplicadas)

`ContextoFormulario` tiene un trigger que mantiene en sync `Tipo`/`TipoContextoId` y `AreaNegocioId`/`AreaTrabajoId` (transición de schema). Patrón para casos similares:

```sql
CREATE OR REPLACE FUNCTION rys.sync_contexto_formulario_columns()
RETURNS trigger AS $$
BEGIN
  NEW."Tipo" := COALESCE(NEW."Tipo", NEW."TipoContextoId");
  NEW."TipoContextoId" := COALESCE(NEW."TipoContextoId", NEW."Tipo");
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_sync_ContextoFormulario"
BEFORE INSERT OR UPDATE ON rys."ContextoFormulario"
FOR EACH ROW EXECUTE FUNCTION rys.sync_contexto_formulario_columns();
```
