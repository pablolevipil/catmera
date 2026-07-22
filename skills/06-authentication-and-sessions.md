# SKILL 06 — Autenticación, JWT y sesiones OTP

## Dos modos de autenticación

| Modo       | Header                         | Quién lo usa                                          |
|------------|--------------------------------|--------------------------------------------------------|
| API key    | `x-api-key: <API_KEY>`         | Backends del cliente, jobs internos, herramientas      |
| JWT bearer | `Authorization: Bearer <JWT>` | Frontend público, después de verificar OTP              |

`src/shared/utils/auth.util.ts` resuelve ambos en un solo checker:

```typescript
export const isApiKeyOrTokenAuthorized = (params: {
  apiKey?: string | null;
  token?: string | null;
}): boolean => {
  const { apiKey, token } = params;
  if (isApiKeyValid({ apiKey })) return true;
  return Boolean(verifyToken({ token: token || "" }));
};
```

### Reglas por endpoint

- **`/auth/*`** — solo API key (es el endpoint que **emite** JWTs, no puede aceptar JWT como auth).
- **El resto** — API key **o** JWT.
- **Timer functions** (ej. `healthKeepAlive`) — sin auth (no reciben HttpRequest).

Implementación al inicio de cada handler:

```typescript
const isAuthorized = isApiKeyOrTokenAuthorized({
    apiKey: request.headers.get("x-api-key"),
    token: request.headers.get("Authorization"),
});

if (!isAuthorized) {
    return jsonResponse({ message: "Unauthorized" }, StatusCode.UNAUTHORIZED);
}
```

Para `/auth/*`:

```typescript
if (request.headers.get("x-api-key") !== process.env.API_KEY) {
    return jsonResponse({ message: "Unauthorized" }, StatusCode.UNAUTHORIZED);
}
```

## API key

```typescript
export const isApiKeyValid = (params: { apiKey?: string | null }): boolean => {
  const { apiKey } = params;
  const expectedApiKey = process.env.API_KEY;
  return Boolean(expectedApiKey) && apiKey === expectedApiKey;
};
```

**Reglas:**
- Si `process.env.API_KEY` no está definido, ningún API key es válido (fail-safe).
- Comparación exacta de string. No usar `===` con `Boolean()` directamente.
- API key vive solo en `local.settings.json` (no commiteado) y App Settings en Azure.

## JWT

```typescript
export interface IJWT {
  sid: string;      // sessionId (OTP session)
  uid?: string;     // userId (opcional)
  email?: string;   // opcional
  exp: number;
  iat: number;
}
```

### Generación

```typescript
export const generateJWT = (params: {
  sessionId?: string;
  userId?: string;
  email?: string;
}): IToken => {
  const sessionId = params.sessionId || randomUUID();
  const secretKey = process.env.SECRET_KEY || "";
  const createdAt = new Date().getTime();
  const expiresInMinutes = parseInt(process.env.TOKEN_EXPIRATION_MINUTES || "30", 10);
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInMinutes * 60;

  const token = sign(
    removeUndefinedFromObject({
      sid: getString(params.sessionId),
      uid: getString(params.userId),
      email: getString(params.email),
      exp: expiresAt,
      iat: createdAt,
    }),
    secretKey,
  );

  return { token, createdAt, expiresAt, sessionId };
};
```

### Verificación

```typescript
export const verifyToken = (params: { token: string }): IJWT | undefined => {
  try {
    const { token } = params;
    if (!token) return undefined;
    const secretKey = process.env.SECRET_KEY || "";
    return verify(token.replace(/^Bearer\s+/i, ""), secretKey) as IJWT;
  } catch (error) {
    console.log("ERROR DECODING TOKEN", error);
    return undefined;
  }
};
```

**Reglas:**
- Acepta tanto `Bearer <token>` como `<token>` desnudo.
- Cualquier error de verificación → `undefined` (logging silencioso).
- El `SECRET_KEY` se lee en cada llamada (permite rotación caliente vía App Settings).

## Flujo OTP completo

### Paso 1 — `POST /auth/request-otp`

`src/shared/logic/auth/requestOTP.ts`:

1. Validar `{ DNI, phone }` (formato + dígito verificador chileno).
2. Buscar sesión OTP activa para ese `DNI + phone`.
3. Si existe:
   - Si han pasado **más de `OTP_RESEND_SECONDS`** desde su creación → invalidar la sesión (`active: false`) y generar una nueva.
   - Si no → `429 TOO_MANY_REQUESTS` con `timeRemaining`.
4. Si no existe → generar OTP nuevo:
   - `Password.generate({ length: OTP_LENGTH, includeNumbers: true, returnHashed: true })` — hash `bcrypt`.
   - Crear `SesionOTP` con `expiresAt = now + OTP_EXPIRY_TIME`.
   - Encolar mensaje en Azure Queue `APPLICATION_OTP_QUEUE` con `{ otpSessionId, otp }` (el consumer es otro servicio que envía SMS).
   - Responder `202 ACCEPTED` con `{ sessionId, maskedPhone, expiryTime, resendSeconds }`.

### Paso 2 — `POST /auth/verify-otp`

`src/shared/logic/auth/verifyOTP.ts`:

1. Validar `{ sessionId, DNI, otp }`.
2. Buscar sesión por `sessionId` (debe estar vigente, no expirada, no verificada).
3. Si `retries >= 3` → `429 TOO_MANY_REQUESTS`.
4. `Password.verifyPassword({ password: otp, hashedPassword: otpSession.otpHash })`.
5. Si NO coincide:
   - Si es el 3er intento (`retries + 1 === 3`) → marcar `active: false` + `retries++` → `429`.
   - Si no → solo `retries++` → `400 BAD_REQUEST`.
6. Si coincide:
   - Marcar sesión como `verified: true, verifiedAt: now`.
   - Generar JWT con `sid = sessionId`.
   - Determinar `flowType`: `RECURRENT` si el `DNI` ya está registrado con el mismo `phone`, `NEW` en caso contrario.
   - Responder `200 OK` con `{ token, flowType, createdAt, expiresAt, personId }`.

### Tabla `SesionOTP`

```sql
CREATE TABLE IF NOT EXISTS auth."SesionOTP" (
  "SesionOTPId" uuid PRIMARY KEY,
  "DNI" varchar(20) NOT NULL,
  "Telefono" varchar(30) NOT NULL,
  "OTPHash" varchar(255) NOT NULL,
  "FechaExpiracion" timestamp without time zone NOT NULL,
  "Intentos" integer NOT NULL DEFAULT 0,
  "Verificado" boolean NOT NULL DEFAULT false,
  "FechaVerificacion" timestamp without time zone,
  "FechaCreacion" timestamp without time zone NOT NULL DEFAULT now(),
  "FechaActualizacion" timestamp without time zone,
  "Vigente" boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS "idx_SesionOTP_dni_phone_active"
  ON auth."SesionOTP" ("DNI", "Telefono", "FechaExpiracion", "Verificado", "Vigente");
```

## La librería `Password`

`src/shared/lib/Password/Password.ts` — clase estática que provee:

| Método                      | Uso                                                              |
|-----------------------------|------------------------------------------------------------------|
| `hashPassword({ password, saltRounds? })` | bcrypt hash (saltRounds=10 default)                  |
| `verifyPassword({ password, hashedPassword })` | bcrypt compare                                  |
| `generate({ length, includeUppercase?, includeLowercase?, includeNumbers?, includeSymbols?, customSymbols?, excludeAmbiguous?, returnHashed?, saltRounds? })` | Genera password aleatorio con `crypto.randomInt`, garantiza ≥1 char de cada pool activo, Fisher-Yates shuffle |
| `evaluateComplexity(password, config)` | Evalúa contra `PasswordComplexityConfig` → `{ isValid, score (0-100), violations, passed }` |

Notas:
- Usa **CSPRNG** (`crypto.randomInt`) — no `Math.random`.
- `excludeAmbiguous: true` excluye `0`, `O`, `l`, `1`, `I`.
- Para OTP numérico: `{ length: 6, includeNumbers: true, returnHashed: true }`.
- Errors tipados: `EmptyCharacterPoolError`, `NoCharacterTypeEnabledError`, `PasswordTooShortError`.

## Reglas finales de auth

1. **Todo handler que no sea `/auth/*` usa `isApiKeyOrTokenAuthorized`** al inicio.
2. **`/auth/*` solo acepta API key** — no aceptar JWT en endpoints que emiten JWT.
3. **OTPs siempre se hashean con bcrypt** antes de persistir. Nunca guardar el OTP plano.
4. **El OTP plano se entrega solo a la queue de SMS**, nunca se persiste en BD.
5. **Sesión OTP tiene máximo 3 intentos**, después se invalida.
6. **El `phone` en `local.settings.json`** se enmascara con `maskIdentifier(...)` en la respuesta al cliente.
7. **`SECRET_KEY` y `API_KEY` viven en App Settings**, jamás commitea valores reales.
