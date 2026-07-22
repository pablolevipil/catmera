# skills/lib — Librerías reutilizables

Este directorio contiene copias exactas de `src/shared/lib/` listas para ser copiadas a nuevos proyectos.

## Uso

Cuando el usuario necesite alguna de estas librerías (ya sea que lo pida explícitamente o la IA detecte que aplica), copiar el directorio correspondiente a `src/shared/lib/` del proyecto de destino.

**Nunca modificar los archivos de este directorio directamente.** Son la fuente de verdad para nuevos proyectos. Si se detecta una mejora, proponer el cambio al usuario antes de aplicarlo.

## Contenido

### `queryBuilder/` — Constructor de queries SQL parametrizadas

Librería interna para **escrituras** (INSERT, UPDATE, DELETE, UPSERT) contra PostgreSQL. Genera objetos `{ text, values }` listos para `pool.query(...)`.

| Archivo | Descripción |
|---------|-------------|
| `QueryBuilder.ts` | Clase estática con 4 métodos: `insert`, `update`, `delete`, `upsert` |
| `IQueryBuilder.ts` | Interfaces de los parámetros de cada método |
| `errors/` | Errores tipados lanzados cuando faltan datos requeridos o identificadores son inválidos |

**Cuándo usar:** toda escritura a BD en los repos. Ver skill 03 para ejemplos de uso.

**Seguridad:** todos los identificadores (schema/tabla/columna) se validan contra `/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/`. Los valores siempre van por placeholders `$n`.

### `Password/` — Hash, verificación y generación de contraseñas

Clase estática con métodos para operaciones criptográficas sobre contraseñas usando `bcryptjs` y `crypto.randomInt` (CSPRNG).

| Archivo | Descripción |
|---------|-------------|
| `Password.ts` | Clase con `hashPassword`, `verifyPassword`, `generate`, `evaluateComplexity` |
| `IPassword.ts` | Interfaces y enum `PasswordCheckCode` |
| `errors/` | Errores tipados: pool vacío, tipo no habilitado, longitud insuficiente |

**Cuándo usar:** cualquier flujo que maneje contraseñas de usuario. No usar `bcrypt` directamente — esta clase centraliza la configuración de salt rounds y el CSPRNG.

**Métodos clave:**
- `Password.hashPassword({ password, saltRounds? })` — bcrypt hash
- `Password.verifyPassword({ password, hashedPassword })` — comparación segura
- `Password.generate(config)` — genera contraseña aleatoria con Fisher-Yates shuffle (CSPRNG)
- `Password.evaluateComplexity(password, config)` — evalúa fortaleza en un solo O(n) pass

## Dependencias requeridas

```json
{
  "bcryptjs": "^2.x",
  "@types/bcryptjs": "^2.x"
}
```
