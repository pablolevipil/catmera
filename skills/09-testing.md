# SKILL 09 — Testing

## Stack

- **Test runner**: `node --test` (built-in en Node 18+, sin Jest).
- **Aserciones**: `node:assert/strict`.
- **Sin transpiler runtime**: los tests se compilan con `tsc` y se ejecutan desde `dist/`.

## Scripts

```json
{
  "test": "node --test dist/src/**/*.test.js dist/tests/**/*.test.js",
  "test:coverage": "node --test --experimental-test-coverage dist/src/**/*.test.js dist/tests/**/*.test.js"
}
```

**Pipeline obligatorio antes de testear:**

```bash
pnpm run build && pnpm run test
```

(El comando `dev` ya lo hace en watch.)

## Layout de tests

Dos ubicaciones aceptadas:

| Ubicación                                       | Tipo                                          |
|-------------------------------------------------|-----------------------------------------------|
| `src/shared/lib/<lib>/<Lib>.test.ts`            | Tests **colocated** junto a la lib (preferido para libs reutilizables) |
| `tests/<mirror-of-src>/<file>.test.ts`          | Tests separados — mismo árbol que `src/`     |

Ejemplos:
- `src/shared/lib/queryBuilder/QueryBuilder.test.ts` (colocated)
- `src/shared/lib/Password/Password.test.ts` (colocated)
- `tests/shared/utils/auth.util.test.ts`
- `tests/shared/utils/functions.util.test.ts`
- `tests/shared/validation/document.test.ts`
- `tests/functions/security.test.ts`

## Estilo de tests

### Imports y describe/it

```typescript
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

describe("<ModuleName>", () => {
  beforeEach(() => {
    process.env.API_KEY = "test-api-key";
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("verifies <behavior>", () => {
    assert.equal(isApiKeyValid({ apiKey: "test-api-key" }), true);
  });
});
```

O alternativamente con `test` plano:

```typescript
import test from "node:test";
import assert from "node:assert/strict";

test("validateDocument accepts a PDF by binary signature", async () => {
  const result = await validateDocument({ ... });
  assert.equal(result.success, true);
});
```

Ambos estilos coexisten en el repo. Usar `describe`/`it` cuando hay setup compartido (`beforeEach`/`afterEach`), `test` plano cuando los casos son independientes.

### Aserciones — vocabulario

| Aserción                              | Cuándo                                       |
|---------------------------------------|----------------------------------------------|
| `assert.equal(a, b)`                  | Igualdad estricta (`===`)                    |
| `assert.deepEqual(a, b)`              | Estructura profunda                          |
| `assert.match(text, /regex/)`         | Match parcial sobre string                   |
| `assert.doesNotMatch(text, /regex/)`  | Negación de match                            |
| `assert.ok(value, "msg")`             | Truthy                                       |
| `assert.throws(() => fn(), ErrorClass)` | Función lanza el error tipado              |
| `assert.throws(() => fn(), (err) => { /* checks */ return true })` | Validación detallada del error |

### Suprimir logs en tests

```typescript
const originalLog = console.log;
console.log = () => undefined;
try {
  // ... aserción que dispararía un console.log("ERROR ...")
} finally {
  console.log = originalLog;
}
```

Usar **siempre** cuando el sujeto bajo prueba tiene un `console.log` esperado (errores deliberados). Restaurar en `finally`.

## Tests de handlers HTTP

`tests/functions/security.test.ts` muestra el patrón:

```typescript
const getHeaders = (headers: Record<string, string> = {}) => ({
  get: (name: string): string | null => {
    const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase());
    return found?.[1] ?? null;
  },
});

const getRequest = ({ method, resource, headers }: { method: string; resource?: string; headers?: Record<string, string> }) => ({
  method,
  params: { resource },
  headers: getHeaders(headers),
});

const importFunctionHandlers = async () => {
  // El import dispara app.http(...) registros; suprimir warn para tests silenciosos.
  const originalWarn = console.warn;
  console.warn = () => undefined;
  try {
    const [catalogs, application, ...] = await Promise.all([
      import("../../src/functions/catalogs"),
      import("../../src/functions/application"),
      // ...
    ]);
    return { catalogs: catalogs.catalogs, application: application.application, ... };
  } finally {
    console.warn = originalWarn;
  }
};

describe("HTTP endpoint security", () => {
  beforeEach(() => {
    process.env.API_KEY = "test-api-key";
    process.env.SECRET_KEY = "test-secret";
    process.env.TOKEN_EXPIRATION_MINUTES = "30";
  });

  it("rejects non-auth endpoints without API key or JWT", async () => {
    const handlers = await importFunctionHandlers();
    const response = await handlers.catalogs(
      getRequest({ method: "GET", resource: "identification" }) as any,
      {} as any
    );
    assert.equal(response.status, StatusCode.UNAUTHORIZED);
    assert.deepEqual(response.jsonBody, { message: "Unauthorized" });
  });
});
```

**Reglas:**
- Mockear el `HttpRequest` mínimo manualmente — no usar mocks pesados.
- `headers` es un `Headers`-like con `.get(name)` insensible a mayúsculas.
- Import dinámico (`import("...")`) permite que el `process.env` esté seteado **antes** de que se ejecute el módulo (importante para módulos que leen env vars en el top-level).

## Tests de validación

Patrón en `tests/shared/validation/document.test.ts`:

```typescript
const getFile = ({ name, type, bytes }: { name: string; type: string; bytes: number[] }): IFileLike => {
  const buffer = Buffer.from(bytes);
  return {
    name,
    type,
    size: buffer.length,
    arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  };
};

test("validateDocument accepts a PDF by binary signature", async () => {
  const result = await validateDocument({
    documentType: "cv",
    file: getFile({
      name: "cv.pdf",
      type: "application/pdf",
      bytes: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34],
    }),
  });
  assert.equal(result.success, true);
  assert.equal(result.document?.mimeType, "application/pdf");
});
```

**Reglas:**
- Construir **fixtures inline** con factories ad-hoc (`getFile`, `getRequest`, `getHeaders`). Sin libs de fixtures.
- Para archivos: pasar el array de bytes que representa los magic numbers del tipo a probar.
- Cubrir casos negativos: ejecutable renombrado, MIME mismatch, archivo vacío, demasiado grande.

## Tests de utilidades

Patrón en `tests/shared/utils/functions.util.test.ts` — un `describe` por área temática:

```typescript
describe("functions.util text and object helpers", () => {
  it("normalizes text by trimming, uppercasing, and collapsing spaces", () => {
    assert.equal(normalizeText("  hello   world  "), "HELLO WORLD");
    assert.equal(normalizeText("   "), undefined);
  });
  // ...
});

describe("functions.util pagination helpers", () => {
  // ...
});
```

## Tests de librerías internas

`src/shared/lib/queryBuilder/QueryBuilder.test.ts` (colocated) — cubre **todos** los métodos y todos los errores tipados:

```typescript
describe("QueryBuilder.insertQuery", () => {
  it("builds a basic INSERT with default schema", () => {
    const result = QueryBuilder.insert({ tableName: "users", data: { id: 1, name: "Alice" } });
    assert.equal(result.text, `INSERT INTO "public"."users" ("id", "name") VALUES ($1, $2)`);
    assert.deepEqual(result.values, [1, "Alice"]);
  });

  it("throws NoDataToInsertError when data is an empty array", () => {
    assert.throws(
      () => QueryBuilder.insert({ tableName: "users", data: [] }),
      (err: Error) => {
        assert.ok(err instanceof NoDataToInsertError);
        assert.match(err.message, /users/);
        return true;
      }
    );
  });
});
```

**Cobertura esperada para una lib reutilizable:**
1. Happy path para cada método público.
2. Cada error class tipada que la lib puede lanzar.
3. Variaciones de input opcional (defaults, whitelists, blacklists).
4. Casos límite (array vacío, identificadores con caracteres no permitidos, etc.).

## Qué NO testear

- **Repos contra Postgres real.** No hay BD de test en este repo. Los repos se ejercitan indirectamente vía tests de validation que los invocan, pero no hay tests de integración con BD real.
- **Casos auto-evidentes.** No probar getters triviales o pass-throughs de SDK.
- **El SDK de Azure**. Probar el contrato del wrapper, no el SDK subyacente.

## Cómo agregar un test nuevo

1. Decidir ubicación:
   - Si es para una lib reutilizable bajo `src/shared/lib/`: colocated (`<Lib>.test.ts`).
   - Si es para un util/validation/handler: bajo `tests/<mirror>/<file>.test.ts`.
2. Definir setup mínimo en `beforeEach` (env vars, mocks).
3. Cubrir happy + casos de borde + errores tipados.
4. `pnpm run build && pnpm run test` para validar.
5. Si el test depende del `process.env`, restaurarlo en `afterEach`.

## Pre-publicación en CI

Antes de mergear, los tests deben pasar contra `dist/` recién construido. Si se agrega un test colocated en `src/`, se incluye automáticamente en el glob (`dist/src/**/*.test.js`).
