# skills/utils — Utilidades reutilizables

Este directorio contiene copias exactas de `src/shared/utils/` listas para ser copiadas a nuevos proyectos.

## Uso

Cuando el usuario necesite alguno de estos helpers (ya sea que lo pida explícitamente o la IA detecte que aplica), copiar el/los archivo(s) correspondiente(s) a `src/shared/utils/` del proyecto de destino.

**Nunca modificar los archivos de este directorio directamente.** Son la fuente de verdad para nuevos proyectos. Si se detecta una mejora, proponer el cambio al usuario antes de aplicarlo.

## Catálogo de archivos

| Archivo | Exporta | Cuándo usar |
|---------|---------|-------------|
| `validation.util.ts` | `isEmptyString`, `getString`, `getNumber`, `getBoolean`, `isArrayWithItems`, `isObjectWithKeys`, `getNormalizedString`, `isBooleanTrue`, `normalizeString` | **Siempre.** Todo input externo pasa por `getString`/`getNumber`/`getBoolean` antes de ir a un repo |
| `functions.util.ts` | `removeUndefinedFromObject`, `removeUndefinedFromObjectList`, `getPaginationFilter`, `getPaginationSummary`, `getPaginationParams`, `mapArrayToObject`, `extractNestedPropertyValues`, `normalizeText`, `normalizeAndRemoveAccents`, `generateUUID`, `stringToBoolean`, `extractFromJSON`, `addPositionToElementsInObjectLists` | **Siempre.** Helpers transversales que no dependen de dominio |
| `json.util.ts` | `jsonResponse` | **Siempre.** Toda respuesta HTTP sale por `jsonResponse(payload, StatusCode.X)` |
| `regex.ts` | `regex` | Base de todos los validadores de formato (email, DNI, teléfono, fechas ISO) |
| `date.util.ts` | `getCurrentISODate`, `checkISODateTime`, `calculateElapsedTime`, `calculateElapsedDays`, `isFirstDateLater`, `addSecondsToISODate`, `calculateNextAllowedDate`, `formatToDDMMYYYY`, `TimeUnits` | Todo manejo de fechas y tiempos. Usa Luxon + `process.env.TIMEZONE` |
| `auth.util.ts` | `generateJWT`, `verifyToken`, `isApiKeyValid`, `isApiKeyOrTokenAuthorized`, `getTokenMaxAgeSeconds` | Flujos de autenticación con JWT y API key |
| `DNIUtil.ts` | `validateDNI` | Validación y normalización de RUT chileno (formato + dígito verificador) |
| `email.util.ts` | `validateEmail`, `normalizeEmail`, `isValidEmail`, `isCorporateEmail` | Validación y normalización de email |
| `phone.util.ts` | `validatePhone`, `formatPhoneNumber`, `maskIdentifier` | Teléfonos chilenos: normaliza a `569XXXXXXXX` y enmascara identificadores |
| `name.util.ts` | `splitName` | Divide nombre completo en primer nombre y resto |
| `description.util.ts` | `sanitizeFormDescription`, `sanitizeJobOfferDescription` | Sanitización de campos de texto plano y HTML rico (whitelist de tags, drop de scripts/event handlers) |

## Dependencias requeridas

```json
{
  "luxon": "^3.x",
  "@types/luxon": "^3.x",
  "jsonwebtoken": "^9.x",
  "@types/jsonwebtoken": "^9.x",
  "@azure/functions": "^4.x"
}
```

## Notas de uso

- `regex.ts` es una dependencia interna de `DNIUtil.ts`, `email.util.ts`, `phone.util.ts`, `date.util.ts` y `functions.util.ts`. Siempre copiarla junto a los utils que la usan.
- `functions.util.ts` depende de `validation.util.ts` y `regex.ts`. Copiar las tres juntas.
- `auth.util.ts` depende de `functions.util.ts` y `validation.util.ts`.
- `date.util.ts` depende de `validation.util.ts`, `functions.util.ts` y `regex.ts`.
