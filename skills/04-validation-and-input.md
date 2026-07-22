# SKILL 04 — Validación y normalización de input

## Contrato `IValidation`

Todo validador devuelve un objeto que extiende:

```typescript
// src/shared/interfaces/IValidation.ts
export interface IValidation {
    success: boolean;
    message?: string;
    status?: StatusCode;
}
```

Y se ensancha con los datos normalizados:

```typescript
return {
    success: true,
    applicant: newApplicant,  // datos listos para persistir
};
```

Esto evita lanzar excepciones hacia el handler y permite a `logic/*.ts` traducir uniformemente:

```typescript
const validation = await validateApplicant({ applicant });

if (!validation.success) {
    return jsonResponse({ message: validation.message }, validation.status);
}
const { applicant: newApplicant } = validation;
```

## Validadores de utilidad

`src/shared/utils/validation.util.ts` — un solo archivo con helpers ultra-cortos. Convención: dos familias:

| Familia    | Patrón                                              | Ejemplo                       |
|------------|------------------------------------------------------|-------------------------------|
| `is*`      | Predicado, devuelve `boolean`                       | `isEmptyString`, `isNumber`, `isString`, `isArrayWithItems`, `isObjectWithKeys`, `isBooleanTrue` |
| `get*`     | Coerción defensiva, devuelve `T | undefined`         | `getString`, `getNumber`, `getBoolean`, `getNormalizedString` |

```typescript
export const isEmptyString = (prop: unknown): boolean =>
    typeof prop === "string" && prop.trim() === "";

export const getString = (prop: unknown): string | undefined =>
    typeof prop === "string" && prop.trim() !== "" ? prop : undefined;

export const getNumber = (prop: unknown): number | undefined =>
    typeof prop === "number" ? prop : undefined;

export const getBoolean = (prop: unknown): boolean | undefined =>
    typeof prop === "boolean" ? prop : undefined;
```

**Por qué importan:** todo input externo (body JSON, query params, FormData) llega como `unknown`. Usar `getString`/`getNumber`/`getBoolean` antes de mandar a un repo evita escribir `"undefined"` literal o `0` accidental en columnas opcionales.

## Validadores específicos por dominio

| Archivo                                | Exporta                                                                 |
|----------------------------------------|--------------------------------------------------------------------------|
| `src/shared/utils/DNIUtil.ts`          | `validateDNI({ DNI })` → `{ normalizedDNI, isValidDNIFormat, isValidDNI }` (RUT chileno con DV) |
| `src/shared/utils/email.util.ts`       | `validateEmail({ email })`, `isCorporateEmail` (sufijo `@team-work.cl`) |
| `src/shared/utils/phone.util.ts`       | `validatePhone({ phone })` → normaliza a `569XXXXXXXX`; `maskIdentifier` |
| `src/shared/utils/date.util.ts`        | `checkISODateTime`, `calculateElapsedTime`, `getCurrentISODate`, `isFirstDateLater`, `addSecondsToISODate`, `calculateNextAllowedDate` |
| `src/shared/utils/regex.ts`            | Objeto `regex` con todas las RE compiladas (DNI, ISO date, phone chileno, etc.) |

**Patrón común:** la función `validateX` siempre normaliza **y** valida en una sola llamada, devolviendo el dato normalizado en el mismo objeto que los booleanos:

```typescript
const { isValidDNI, isValidDNIFormat, normalizedDNI } = validateDNI({ DNI });
const { isValidEmail, normalizedEmail } = validateEmail({ email });
const { isValidPhoneFormat, normalizedPhone } = validatePhone({ phone });
```

Si el validador retorna `normalized*`, esos son los valores que viajan al repo, no los originales.

## Fechas y timezone

`src/shared/utils/date.util.ts` usa **Luxon** con `process.env.TIMEZONE` (ej. `America/Santiago`):

```typescript
const convertToLocalTimeZone = (inputDate?: Date): DateTime => {
  const timeZone: string = process.env.TIMEZONE || "UTC";
  const validDate: Date = validateAndPrepareDate(inputDate);
  return DateTime.fromJSDate(validDate, { zone: timeZone });
};

export const getCurrentISODate = (): string => convertToLocalTimeZone().toISO();
```

**Regla:** todo timestamp persistido pasa por `getCurrentISODate()`. **No** usar `new Date().toISOString()` directamente — pierde la timezone configurada.

Para cálculo de edad: `checkISODateTime({ date }).age` (ya integra la validación de formato).

## Validador profundo (ejemplo: applicant)

`src/shared/validation/applicant.ts` es el patrón canónico — combina:

1. **Returns tempranos** en validaciones rápidas (campos obligatorios, formato):

```typescript
if (isEmptyString(applicant.DNI)) {
    validation.message = "DNI is required";
    validation.status = StatusCode.BAD_REQUEST;
    return validation;
}
```

2. **Resolución paralela contra catálogos** (cada repo retorna `undefined` si el ID no existe):

```typescript
const [gender, maritalStatus, country, locality, healthSystem, afp, bank, accountType, relationship, tshirtSize, pantSize, shoeSize] = await Promise.all([
    new GenderRepository().getGenderById({ id: applicant.gender }),
    new MaritalStatusRepository().getMaritalStatusById({ id: applicant.maritalStatus }),
    // ...
]);

newApplicant.gender = !gender ? undefined : gender.genderId;
newApplicant.maritalStatus = !maritalStatus ? undefined : maritalStatus.maritalStatusId;
// ...
```

Decisión: **un ID inválido se silencia** (queda `undefined`), no se rompe la validación. Esto permite enviar un payload parcial — el repo upsertea solo lo que llega. Si se requiere "fail-fast", agregar checks explícitos para cada catálogo.

3. **try/catch que devuelve INTERNAL_SERVER_ERROR** ante cualquier excepción inesperada:

```typescript
} catch (error) {
    console.error("ERROR VALIDATING APPLICANT", error);
    return {
        success: false,
        status: StatusCode.INTERNAL_SERVER_ERROR,
        message: "An unexpected error occurred validating the applicant, try again later.",
    };
}
```

## Validador de archivos (documents)

`src/shared/validation/document.ts` ejemplifica el patrón para subida de archivos:

- **Tamaño máximo** declarativo: `const MAX_DOCUMENT_SIZE = 8 * 1024 * 1024;`
- **Whitelist de tipos** por extensión: `{ jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" }`.
- **Detección de magic bytes** (firma binaria) para confirmar que el contenido coincide con la extensión declarada — un PDF con extensión `.pdf` debe empezar con `25 50 44 46 2d`.
- **Blacklist de ejecutables** (signatures MZ, ELF, Mach-O) que se rechazan antes de subir a Blob.
- **Sanitización del filename** — quita acentos y caracteres especiales con `normalize("NFD")` + reemplazo.

Patrón clave a replicar:

```typescript
const getMimeTypeFromSignature = (buffer: Buffer): string | undefined => {
  if (startsWithSignature(buffer, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWithSignature(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWithSignature(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  return undefined;
};
```

No confiar **ni** en `file.type` (MIME del cliente) **ni** en `file.name` (extensión). Solo en la firma del buffer.

## Helpers transversales en `functions.util.ts`

| Función                          | Uso                                                                |
|----------------------------------|--------------------------------------------------------------------|
| `parseJsonBody<T>(request)`     | Parsea el body JSON con tipado                                     |
| `getQueryParams(request)`        | Convierte `URLSearchParams` a `Record<string,string>`              |
| `generateUUID()`                 | Wrapper de `crypto.randomUUID()`                                   |
| `removeUndefinedFromObject(obj)` | Filtra props `undefined` (mantiene `null` y `false`)               |
| `removeUndefinedFromObjectList(arr)` | Filtra objetos cuyas props son todas `undefined`               |
| `mapArrayToObject({ array, identifier, outArray })` | Convierte array a `Record<id, item>` o `Record<id, item[]>` |
| `extractNestedPropertyValues({ obj, propertyName })` | Extrae valores de una prop nested              |
| `extractFromJSON({ json })`     | `JSON.parse` con try/catch que retorna `undefined`                 |
| `stringToBoolean(value)`         | Solo `"true"`/`"false"` literal — case-sensitive                   |
| `normalizeText(text)`            | Trim + UPPERCASE + colapsa espacios continuos                       |
| `normalizeAndRemoveAccents(value)` | Normaliza + quita marcas diacríticas                             |
| `getPaginationParams({ page, limit })` | String → integer absoluto                                    |
| `getPaginationFilter({ page, limit })` | Genera fragmento SQL `LIMIT N OFFSET M`                      |
| `getPaginationSummary(...)`     | Construye `IPagination` con `totalPages`, `hasNextPage`, etc.       |

## Cuándo crear un archivo en `src/shared/validation/`

Crear un validador en esta capa cuando la validación requiere **al menos uno** de estos:

| Condición | Ejemplo |
|-----------|---------|
| Consulta a BD para verificar existencia de referencias | Verificar que `genderId` existe en `Genero`, que `clientId` existe en `cliente` |
| Normalización de dato que viaja al repo | Normalizar DNI, email, teléfono a formato estándar |
| Varias validaciones encadenadas que retornan datos transformados | `validateApplicant` resuelve 12 catálogos y retorna el applicant normalizado |
| Lógica de unicidad o duplicados | Verificar que no existe ya un `ContextoFormulario` para un reclutador+vacante |

**No** crear un archivo en `validation/` para:
- Checks simples de presencia (`isEmptyString`, `typeof`). Esos van en la capa logic como early returns.
- Validaciones que no consultan BD ni normalizan — van directo en `logic/`.

## Patrones de validadores en `validation/`

### Patrón 1 — Validación de entidad con catálogos (`applicant.ts`)

El patrón más completo: normaliza, resuelve N catálogos en paralelo, retorna datos listos para persistir.

```typescript
export const validateApplicant = async ({ applicant }: { applicant: IApplicant })
    : Promise<IValidation & { applicant?: Partial<IApplicant> }> => {
    try {
        const validation: IValidation = { success: false };

        // 1. Validaciones de presencia y formato — returns tempranos
        if (isEmptyString(applicant.DNI)) {
            validation.message = "DNI is required";
            validation.status = StatusCode.BAD_REQUEST;
            return validation;
        }
        const { isValidDNI, normalizedDNI } = validateDNI({ DNI: applicant.DNI });
        if (!isValidDNI) {
            validation.message = "DNI is not valid";
            validation.status = StatusCode.BAD_REQUEST;
            return validation;
        }

        // 2. Resolución paralela de catálogos
        const [gender, country, /* ... */] = await Promise.all([
            new GenderRepository().getGenderById({ id: applicant.gender }),
            new CountryRepository().getCountryById({ id: applicant.country }),
            // ...
        ]);

        // 3. Mapear a entidad normalizada (IDs inválidos quedan undefined → no se persisten)
        const newApplicant: Partial<IApplicant> = {
            DNI: normalizedDNI,
            gender: gender?.genderId,
            country: country?.countryId,
            // ...
        };

        return { ...validation, success: true, applicant: newApplicant };
    } catch (error) {
        console.error("ERROR VALIDATING APPLICANT", error);
        return { success: false, status: StatusCode.INTERNAL_SERVER_ERROR, message: "..." };
    }
};
```

### Patrón 2 — Validación con chequeo de unicidad (`context.ts`)

Para operaciones donde se debe verificar que no existe un registro duplicado antes de crear uno nuevo. El validador puede retornar el recurso ya existente si corresponde.

```typescript
export const validateRecruiterForm = async ({ recruiter, vacancyId }: { recruiter: string, vacancyId: string })
    : Promise<IValidation & { contextId?: string; link?: string }> => {
    try {
        const validation: IValidation = { success: false };

        // 1. Verificar que la referencia existe
        const vacancy = await new VacancyRepository().getById({ vacancyId });
        if (!vacancy) {
            validation.message = "Vacancy not found";
            validation.status = StatusCode.NOT_FOUND;
            return validation;
        }

        // 2. Verificar unicidad
        const existing = await new ContextFormRepository().getContextByRecruiterAndVacancy({ recruiter, vacancyId });
        if (existing) {
            // Retorna el existente en lugar de fallar — el handler decide qué hacer
            return { ...validation, success: true, contextId: existing.contextId, link: existing.link };
        }

        return { ...validation, success: true };
    } catch (error) {
        console.error("ERROR VALIDATING RECRUITER FORM", error);
        return { success: false, status: StatusCode.INTERNAL_SERVER_ERROR, message: "..." };
    }
};
```

### Patrón 3 — Validación de archivo binario (`document.ts`)

Para uploads: valida tamaño, extensión, firma de archivo (magic bytes), y sanitiza el nombre.

```typescript
export const validateDocument = async (file: IFileLike)
    : Promise<IValidation & { document?: IValidatedDocument }> => {
    // 1. Tamaño
    if (file.size > MAX_DOCUMENT_SIZE) { ... }

    // 2. Extensión permitida (whitelist)
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED_TYPES[ext]) { ... }

    // 3. Leer buffer y verificar magic bytes (no confiar en file.type ni extensión)
    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = getMimeTypeFromSignature(buffer);
    if (!detectedMime || detectedMime !== ALLOWED_TYPES[ext]) { ... }

    // 4. Blacklist de ejecutables (MZ, ELF, Mach-O)
    if (isExecutable(buffer)) { ... }

    // 5. Retornar documento validado con buffer y metadatos sanitizados
    return { success: true, document: { buffer, mimeType: detectedMime, originalFileName: sanitizeFileName(file.name) } };
};
```

## Reglas finales

1. **Toda entrada externa pasa por `getString`/`getNumber`/`getBoolean`** antes de viajar a un repo.
2. **Toda fecha persistida usa `getCurrentISODate()`** — nunca `new Date().toISOString()`.
3. **Toda validación profunda devuelve `IValidation`** — nunca lanza al handler.
4. **Validaciones de catálogo se resuelven en paralelo** con `Promise.all`.
5. **Identifiers normalizados (`normalizedDNI`, `normalizedPhone`, ...) son los que se persisten**, no los originales.
6. **Un validador puede retornar datos adicionales** widening `IValidation` (`& { applicant?: ... }`). El caller los desestructura solo si `success === true`.
7. **Checks simples (presencia, tipo) van en `logic/`** como early returns — no crear un archivo `validation/` solo para eso.
