import { verify, sign } from "jsonwebtoken";
import { randomUUID } from "crypto";
import { removeUndefinedFromObject } from "./functions.util";
import { getString } from "./validation.util";

interface IToken {
  token: string;
  createdAt: number;
  expiresAt: number;
  sessionId: string;
}

export interface IJWT {
  sid: string;
  uid?: string;
  email?: string;
  exp: number;
  iat: number;
}

export const getTokenMaxAgeSeconds = (params: { expiresAt: number }): number => {
  const { expiresAt } = params;
  const nowInSeconds: number = Math.floor(Date.now() / 1000);
  const expiresAtInSeconds: number = expiresAt > 1_000_000_000_000 ? Math.floor(expiresAt / 1000) : expiresAt;

  return Math.max(expiresAtInSeconds - nowInSeconds, 0);
};

export const generateJWT = (params: {
  sessionId?: string;
  userId?: string;
  email?: string;
}): IToken => {
  const sessionId: string = params.sessionId || randomUUID();
  const secretKey: string = process.env.SECRET_KEY || "";

  const createdAt: number = new Date().getTime();
  const expiresInMinutes: number = parseInt(process.env.TOKEN_EXPIRATION_MINUTES || "30", 10);
  const expiresAt: number = Math.floor(Date.now() / 1000) + expiresInMinutes * 60;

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

  return {
    token,
    createdAt,
    expiresAt,
    sessionId,
  };
};

export const verifyToken = (params: { token: string }): IJWT | undefined => {
  try {
    const { token } = params;

    if (!token) {
      return undefined;
    }

    const secretKey: string = process.env.SECRET_KEY || "";
    return verify(token.replace(/^Bearer\s+/i, ""), secretKey) as IJWT;
  } catch (error) {
    console.log("ERROR DECODING TOKEN", error);
    return undefined;
  }
}

export const isApiKeyValid = (params: { apiKey?: string | null }): boolean => {
  const { apiKey } = params;
  const expectedApiKey: string | undefined = process.env.API_KEY;

  return Boolean(expectedApiKey) && apiKey === expectedApiKey;
};

export const isApiKeyOrTokenAuthorized = (params: {
  apiKey?: string | null;
  token?: string | null;
}): boolean => {
  const { apiKey, token } = params;

  if (isApiKeyValid({ apiKey })) {
    return true;
  }

  return Boolean(verifyToken({ token: token || "" }));
};
