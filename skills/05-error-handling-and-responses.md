# SKILL 05 — Manejo de errores y formato de respuestas

## Envelope de respuesta

`src/shared/utils/json.util.ts` define la **única** forma de responder HTTP:

```typescript
export const jsonResponse = (
  bodyResponse: object | object[],
  statusCode: number,
  headers: Record<string, string> = {},
): HttpResponseInit => ({
  jsonBody: bodyResponse,
  status: statusCode,
  headers: {
    "content-type": "application/json; charset=utf-8",
    ...headers,
  },
});
```

**Regla:** nunca construir `HttpResponseInit` a mano. Siempre pasar por `jsonResponse(body, status)`. Esto garantiza el `content-type` correcto y permite cambiar el envelope en un solo lugar.

## Códigos de estado

`src/shared/enums/StatusCodes.ts` — enum con todos los códigos HTTP usados:

```typescript
export enum StatusCode {
  OK = 200,
  CREATED = 201,
  ACCEPTED = 202,
  NO_CONTENT = 204,
  BAD_REQUEST = 400,
  UNAUTHORIZED = 401,
  FORBIDDEN = 403,
  NOT_FOUND = 404,
  METHOD_NOT_ALLOWED = 405,
  CONFLICT = 409,
  UNPROCESSABLE_ENTITY = 422,
  TOO_MANY_REQUESTS = 429,
  INTERNAL_SERVER_ERROR = 500,
  // ...
}
```

**Regla:** **siempre** usar el enum en `jsonResponse(body, StatusCode.X)`. Nunca números mágicos.

## Convenciones de payload por status

| Status                  | Payload típico                                                         |
|-------------------------|-------------------------------------------------------------------------|
| `OK` / `CREATED`        | Datos directos o `{ success: true, data: ... }`                         |
| `ACCEPTED`              | Acciones diferidas (OTP encolado): `{ message, sessionId, expiryTime }` |
| `BAD_REQUEST`           | `{ message: "<X> is required" }` / `{ message: "Invalid <X>" }`        |
| `UNAUTHORIZED`          | `{ message: "Unauthorized" }`                                            |
| `NOT_FOUND`             | `{ message: "<Entity> not found" }` / `{ message: "Resource not found" }` |
| `CONFLICT`              | `{ message: "<X> already exists for ..." }` (a veces con `contextId`, `link`) |
| `TOO_MANY_REQUESTS`     | `{ message: "<...>", timeRemaining: <seconds> }`                       |
| `UNPROCESSABLE_ENTITY`  | Errores semánticos no atrapables por validación previa                  |
| `INTERNAL_SERVER_ERROR` | `{ message: "An unexpected error occurred. Please try again later." }`  |

**No** incluir stacktraces ni detalles técnicos en respuestas — siempre mensaje genérico al exterior, detalle por `console.log`/`console.error` en el servidor.

## Patrón try/catch en logic/

Toda función en `src/shared/logic/` sigue esta plantilla:

```typescript
export async function <op>(req: HttpRequest): Promise<HttpResponseInit> {
    const body = await req.json() as ...;

    try {
        // ... validaciones tempranas
        if (<condicion>) {
            return jsonResponse({ message: "<...>" }, StatusCode.BAD_REQUEST);
        }

        // ... operación principal
        const result = await new Repo().method(...);

        if (!result) {
            return jsonResponse(
                { message: "Error trying to ..., try again later" },
                StatusCode.INTERNAL_SERVER_ERROR,
            );
        }

        return jsonResponse({ <resultado> }, StatusCode.OK);
    } catch (error) {
        console.log("ERROR <DESCRIPTIVO>", error);
        return jsonResponse(
            { message: "An unexpected error occurred. Please try again later." },
            StatusCode.INTERNAL_SERVER_ERROR,
        );
    }
}
```

**Reglas:**
1. **El parse del body queda fuera del try** cuando se hace inline (`await req.json()`). Si se necesita atrapar errores de JSON malformado, envolver: `await req.json().catch(() => ({}))`.
2. Validaciones de presencia/formato → `BAD_REQUEST`.
3. Recurso no encontrado en BD → `NOT_FOUND`.
4. Conflicto de negocio (ej. ya existe formulario) → `CONFLICT` (a veces se mapea a `OK` con `contextId` para que el front reutilice — caso particular de `createContext`).
5. Repo retornó sentinela (`undefined`/`false`) por error inesperado en BD → `INTERNAL_SERVER_ERROR`.
6. Excepción no atrapada → catch general → `INTERNAL_SERVER_ERROR` + log con prefijo `"ERROR <OPERACION>"`.

## Patrón try/catch en repository/

```typescript
async <method>({ ... }): Promise<T | undefined> {
    try {
        const database: Pool = await Postgres.getInstance();
        const query = ...;
        const result: QueryResult = await database.query(query);
        return result.rows.length > 0 ? result.rows[0] : undefined;
    } catch (error) {
        console.log("ERROR <DESCRIPTIVO>", { error });
        return undefined;
    }
}
```

**Reglas:**
1. **El repo nunca lanza al logic.** Atrapa todo y devuelve sentinela.
2. Sentinelas estándar:
   - `undefined` para lectura/escritura que devuelve entidad o ID.
   - `[]` para listados.
   - `false` para operaciones boolean (ej. `update`).
3. Log con prefijo `"ERROR <DESCRIPTIVO>"` y objeto `{ error }` (Application Insights captura el structured log).

## Patrón try/catch en validation/

```typescript
export const validate<X> = async (...): Promise<IValidation & { ... }> => {
    try {
        // ... checks con returns tempranos
        return { success: true, ... };
    } catch (error) {
        console.error("ERROR VALIDATING <X>", error);
        return {
            success: false,
            status: StatusCode.INTERNAL_SERVER_ERROR,
            message: "An unexpected error occurred validating ...",
        };
    }
};
```

**Reglas:**
1. Igual que en logic: nunca lanzar.
2. Cada check retorna `validation` con `success: false`, `message` específico y `status` apropiado.
3. Si el catch se dispara, propagar como `INTERNAL_SERVER_ERROR`.

## Errores tipados (lib internas)

Para librerías reutilizables que vivan bajo `src/shared/lib/<lib>/`, usar **error classes** específicas:

```
src/shared/lib/queryBuilder/errors/
├── InvalidSqlIdentifierError.ts
├── NoColumnsToUpdateError.ts
├── NoConflictColumnsProvidedError.ts
├── NoDataToInsertError.ts
├── NoWhereInDeleteQueryError.ts
└── NoWhereInUpdateQueryError.ts
```

Cada una es una `class XError extends Error { constructor(...) { super(`...`); } }`. Estas **sí** lanzan — porque indican un bug en el código que las invoca, no un input inválido del usuario. Los tests las verifican con `assert.throws(..., XError)`.

Misma convención en `src/shared/lib/Password/errors/`: `EmptyCharacterPoolError`, `NoCharacterTypeEnabledError`, `PasswordTooShortError`.

## Logging

Estandar:
- Información de depuración o trazas: `console.log("MSG", { context })`.
- Errores: `console.log("ERROR <OP>", error)` o `console.error("ERROR <OP>", error)`.
- Application Insights está activo (configurado en `host.json` con sampling) — recoge tanto stdout como exceptions del worker.

**No** usar librerías de logging adicionales (winston, pino). Mantener `console` simple y dejar que el sampling de App Insights filtre.

## Resumen — ciclo completo de error

```
[Repo]  catch → console.log("ERROR XXX", { error }) → return undefined
   │
   ▼
[Logic] if (!result) → return jsonResponse({ message: "..." }, INTERNAL_SERVER_ERROR)
   │
   ▼
[Handler] return await resources[method][resource](request)
   │
   ▼
Azure Functions → HTTP 500 con JSON `{ "message": "An unexpected error..." }`
```

Y si algo escapa al try del logic:

```
[Repo throws]   (raro — solo si Postgres.getInstance() falla)
   │
   ▼
[Logic catch]   console.log("ERROR XXX", error) → return INTERNAL_SERVER_ERROR
```

El handler nunca debería ver un throw — su responsabilidad es solo enrutar.
