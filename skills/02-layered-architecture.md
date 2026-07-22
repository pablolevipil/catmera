# SKILL 02 — Arquitectura en capas

## Las 4 capas (orden de invocación)

```
HTTP request
   │
   ▼
┌──────────────────────────────────┐
│ src/functions/<dominio>.ts       │  Handler: auth + sub-routing por {resource}
└────────────────┬─────────────────┘
                 │
                 ▼
┌──────────────────────────────────┐
│ src/shared/logic/<dominio>/<op>  │  Caso de uso: orquesta validación + repos + respuesta
└────────────────┬─────────────────┘
                 │
                 ▼
┌──────────────────────────────────┐
│ src/shared/validation/<entidad>  │  Validación de input + normalización
└────────────────┬─────────────────┘
                 │
                 ▼
┌──────────────────────────────────┐
│ src/shared/repository/<...>Repo  │  Acceso a datos (1 clase + 1 archivo de queries)
└──────────────────────────────────┘
```

## Reglas de oro

1. **Handler no toca BD.** Solo decide auth y enruta a una función de `logic/`.
2. **Logic no escribe SQL.** Solo instancia repos y compone respuesta con `jsonResponse`.
3. **Repository es la única capa que conoce nombres de tablas y columnas.** El resto del código trabaja con alias en `camelCase` (la conversión vive en el repo o en `queries.ts`).
4. **Validation devuelve `IValidation`** con `success`, `status`, `message` y los datos normalizados. Nunca lanza al handler.
5. **Cada capa atrapa sus errores** con `try/catch` y retorna un valor sentinela (`undefined`, `[]`, `false`) — nunca propaga al handler salvo error crítico.

## Capa 1 — Handler (`src/functions/`)

Responsabilidades:
- Validar API key o JWT (ver SKILL 06).
- Extraer `method` y `params.resource`.
- Despachar a la función de `logic/` correspondiente.
- Responder 404 si no existe el recurso.

**No** debe parsear el body, no debe leer query params (más allá del routing), no debe tocar la BD.

Ver el ejemplo completo en SKILL 01.

## Capa 2 — Logic (`src/shared/logic/<dominio>/<operacion>.ts`)

Un archivo por operación. Patrón:

```typescript
export async function <operation>(req: HttpRequest): Promise<HttpResponseInit> {
    // 1. Parsear input (body, query params, route params)
    const body = await req.json() as ...;

    try {
        // 2. Validaciones rápidas (campos obligatorios, tipos)
        if (isEmptyString(body.x)) {
            return jsonResponse({ message: "X is required" }, StatusCode.BAD_REQUEST);
        }

        // 3. Validación profunda (cuando aplica) — delega a src/shared/validation/
        const validation = await validate<Entity>({ ... });
        if (!validation.success) {
            return jsonResponse({ message: validation.message }, validation.status);
        }

        // 4. Llamadas a repos (lectura, escritura, en paralelo si son independientes)
        const result = await new <Entity>Repository().<operation>(...);

        // 5. Respuesta de éxito
        return jsonResponse({ ... }, StatusCode.OK);
    } catch (error) {
        console.log("ERROR <DESCRIPTION>", error);
        return jsonResponse(
            { message: "An unexpected error occurred. Please try again later." },
            StatusCode.INTERNAL_SERVER_ERROR,
        );
    }
}
```

Reglas adicionales:
- El nombre del archivo es **el verbo + sustantivo** del caso de uso: `apply.ts`, `requestOTP.ts`, `getFormConfig.ts`, `createContext.ts`, `updateContextStatus.ts`, `uploadDocument.ts`.
- El export es una `async function` con el mismo nombre, recibiendo `HttpRequest` y devolviendo `Promise<HttpResponseInit>`.
- Repos se instancian inline (`new SomeRepository()`) — no hay DI container.

## Capa 3 — Validation (`src/shared/validation/<entity>.ts`)

Devuelve siempre el contrato:

```typescript
interface IValidation {
    success: boolean;
    message?: string;
    status?: StatusCode;
}
```

Se extiende con los datos normalizados:

```typescript
return {
    success: true,
    applicant: newApplicant,   // datos normalizados, listos para persistir
};
```

Patrón completo (ver `validation/applicant.ts` y `validation/context.ts`):

```typescript
export const validate<Entity> = async ({ entity }: { entity: IEntity }): Promise<IValidation & { entity?: Partial<IEntity> }> => {
    try {
        const validation: IValidation = { success: false };

        // ... validaciones de presencia y formato (return temprano)

        // ... validaciones contra catálogos (Promise.all de repos)

        return { ...validation, success: true, entity: normalized };
    } catch (error) {
        console.error("ERROR VALIDATING <ENTITY>", error);
        return {
            success: false,
            status: StatusCode.INTERNAL_SERVER_ERROR,
            message: "An unexpected error occurred...",
        };
    }
};
```

Decisiones de diseño:
- **Una validación = una respuesta clara.** Cada check retorna su `message` y `status` específicos.
- **Validaciones que requieren BD** (existencia de IDs en catálogos) van aquí, no en el repo principal.
- **Validation devuelve datos normalizados** (`normalizedDNI`, `normalizedPhone`, `normalizedEmail`, IDs resueltos desde nombres de catálogo), no solo `success`.

## Capa 4 — Repository (`src/shared/repository/<entity>Repo/`)

Ver SKILL 03 (database) para el patrón completo. Resumen:

- Cada carpeta `<entity>Repo/` contiene **dos archivos**:
  - `<Entity>Repository.ts` — clase con métodos async, cada uno envuelto en try/catch que retorna sentinela en error.
  - `<entity>Queries.ts` — objeto literal con queries SQL parametrizadas (texto SQL crudo para reads).
- **Writes** usan `QueryBuilder.insert/update/upsert/delete` (no SQL crudo).
- **Reads** usan SQL crudo en `<entity>Queries.ts` con alias `AS "camelCase"` para mapear columnas BD → API.

## Flujo completo de ejemplo: `POST /application/apply`

1. **Handler** `src/functions/application.ts` valida API key/JWT y enruta `POST + apply` → `apply(req)`.
2. **Logic** `src/shared/logic/application/apply.ts`:
   - Parsea body como `IApplicant`.
   - Verifica `consent` literal.
   - Llama `validateApplicant({ applicant })`.
   - Si OK, upsert de persona (`PersonRepository.upsert`).
   - Si tiene `contextFormId`, fetch `ContextFormRepository.getContextByFormId`.
   - Crea postulación + emergency contact en paralelo (`Promise.all`).
   - Devuelve `{ success, code, message }` con `StatusCode.CREATED`.
3. **Validation** `src/shared/validation/applicant.ts`:
   - Valida DNI, email, phone, birthdate (con `validateDNI`, `validateEmail`, `validatePhone`, `checkISODateTime`).
   - Resuelve catálogos contra BD (gender, country, AFP, etc.) en paralelo.
   - Devuelve `applicant` normalizado.
4. **Repository** `src/shared/repository/personRepo/PersonRepository.ts`:
   - `upsert` con `QueryBuilder.upsert`, schema `ops`, tabla `Persona`, conflict en `DNI`.
   - Retorna `personId` o `undefined`.

## Anti-patrones (evitar)

- ❌ Lógica de negocio dentro del handler.
- ❌ Importar `pg` directamente desde un archivo de logic.
- ❌ SQL crudo en un archivo de logic.
- ❌ Validaciones esparcidas dentro del repo.
- ❌ Lanzar excepciones desde el repo hacia el logic (siempre retornar sentinela).
- ❌ Crear múltiples instancias del pool de Postgres (usar `Postgres.getInstance()`).
