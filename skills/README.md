# Skills — Guía de entrada

Este directorio es la **fuente de verdad** para implementar y revisar código en proyectos con el stack Azure Functions + Node + TypeScript + PostgreSQL.

Leer este archivo primero. Luego ir al skill que corresponda según la tarea.

---

## Qué son los skills

Cada archivo `.md` numerado es una **skill auto-contenida**: reglas concretas + ejemplos extraídos del código real. No son tutoriales generales — son contratos de implementación.

**Las skills documentan patrones reutilizables entre proyectos, no el estado de un proyecto específico.** Cuando un skill muestra un ejemplo concreto (nombres de tabla, dominios de `logic/`, variables de entorno específicas), es ilustrativo. Las reglas y convenciones son lo prescriptivo.

---

## Stack base

| Capa                | Tecnología                                   |
|---------------------|----------------------------------------------|
| Runtime             | Node 22 + TypeScript 5 (CommonJS, ES2016 target) |
| Hosting             | Azure Functions v4 (modelo programático)     |
| Base de datos       | PostgreSQL (`pg` 8.x) con pool singleton     |
| Storage             | Azure Blob + Azure Queue (`@azure/storage-*`) |
| Auth                | API key + JWT (`jsonwebtoken`) + OTP por SMS |
| Hash                | `bcryptjs`                                   |
| Fechas              | `luxon` con timezone configurable            |
| IDs                 | `crypto.randomUUID` + `nanoid` para códigos cortos |
| Tests               | `node:test` + `node:assert/strict` (sin Jest) |
| Package manager     | `pnpm` (local/CI) — npm flat install para deploy en Azure Flex |

---

## Índice de skills

| #  | Archivo | Tema |
|----|---------|------|
| 01 | [01-project-structure.md](01-project-structure.md) | Layout de directorios, scripts, variables de entorno, requests HTTP |
| 02 | [02-layered-architecture.md](02-layered-architecture.md) | Capas: handler → logic → validation → repository → DB |
| 03 | [03-database-and-querybuilder.md](03-database-and-querybuilder.md) | Pool de Postgres, QueryBuilder, patrón Repository, DDL |
| 04 | [04-validation-and-input.md](04-validation-and-input.md) | Validación, normalización, `IValidation`, cuándo crear un validador |
| 05 | [05-error-handling-and-responses.md](05-error-handling-and-responses.md) | `jsonResponse`, `StatusCode`, try/catch defensivo |
| 06 | [06-authentication-and-sessions.md](06-authentication-and-sessions.md) | API key, JWT, sesiones OTP, `Password` lib |
| 07 | [07-services-and-async.md](07-services-and-async.md) | Tipos de servicios, cuándo crearlos, concurrencia con `Promise.all` |
| 08 | [08-naming-and-conventions.md](08-naming-and-conventions.md) | Naming, variables descriptivas, enums, idioma de columnas vs API |
| 09 | [09-testing.md](09-testing.md) | `node:test`, ejecución desde `dist/`, mocks ad-hoc |
| 10 | [10-logic-layer.md](10-logic-layer.md) | Estructura de `logic/`, convenciones del handler de caso de uso, algoritmos eficientes |

---

## Directorios de código reutilizable (`lib/` y `utils/`)

Dentro de `skills/` existen dos directorios que **no son documentación** sino código fuente listo para copiar:

| Directorio | Contenido | Cuándo usar |
|-----------|-----------|-------------|
| [`lib/`](lib/README.md) | `QueryBuilder` (INSERT/UPDATE/DELETE/UPSERT parametrizados) + `Password` (hash, verificación, generación CSPRNG) | Al iniciar un proyecto nuevo o cuando el usuario necesite esas funcionalidades |
| [`utils/`](utils/README.md) | Todos los helpers: `validation.util`, `functions.util`, `date.util`, `auth.util`, `DNIUtil`, `phone.util`, `email.util`, `regex`, `json.util`, `name.util`, `description.util` | Al iniciar un proyecto nuevo o cuando se necesite un helper específico |

### Reglas de uso

- **No leer el código de `lib/` ni `utils/` directamente** salvo que sea estrictamente necesario para entender la implementación de un helper específico. Su contenido ya está documentado en los skills 03, 04, 06 y 07.
- Cuando el usuario pida una funcionalidad cubierta por estos archivos, o cuando la IA detecte que aplica, **copiar el/los archivo(s) correspondiente(s) a `src/shared/lib/` o `src/shared/utils/`** del proyecto destino — no reescribirlos desde cero.
- Consultar [`lib/README.md`](lib/README.md) y [`utils/README.md`](utils/README.md) para saber qué archivo copiar y qué dependencias trae.

---

## Cómo usar estos skills al iniciar un nuevo proyecto

1. Leer `01-project-structure.md` y replicar el layout de directorios y scripts del `package.json`.
2. Copiar `skills/lib/queryBuilder/` → `src/shared/lib/queryBuilder/` y `skills/utils/` → `src/shared/utils/`.
3. Crear `src/shared/database/postgres.ts` siguiendo el patrón singleton de skill 03.
4. Usar `02-layered-architecture.md` como contrato: cada endpoint replica el flujo `functions/ → logic/ → validation/ → repository/`.
5. Seguir `05-error-handling-and-responses.md` para que toda respuesta HTTP sea consistente.
6. Configurar auth siguiendo `06-authentication-and-sessions.md`.
7. Definir variables de entorno en `local.settings.json` siguiendo las convenciones de skill 01.
