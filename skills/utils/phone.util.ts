import { regex } from "./regex";

/** Format chilean phone number adding `569` prefix if necessary */
export const formatPhoneNumber = (phoneNumber: unknown): string | undefined => {
  if (typeof phoneNumber !== "string" && typeof phoneNumber !== "number") {
    return undefined;
  }

  let phoneNumberStr: string;

  if (typeof phoneNumber === "number") {
    phoneNumberStr = phoneNumber.toString();
  } else {
    phoneNumberStr = phoneNumber;
  }

  let tempPhoneNumber: string = "";
  const { allSpaces, allHyphen, allPlus } = regex;
  tempPhoneNumber = phoneNumberStr.trim();
  tempPhoneNumber = tempPhoneNumber.replace(allSpaces, "");
  tempPhoneNumber = tempPhoneNumber.replace(allHyphen, "");
  tempPhoneNumber = tempPhoneNumber.replace(allPlus, "");
  const phoneLength: number = tempPhoneNumber.length;

  if (phoneLength >= 11) {
    return tempPhoneNumber.slice(0, 11);
  } else if (phoneLength === 10) {
    return `5${tempPhoneNumber}`;
  } else if (phoneLength === 9) {
    return `56${tempPhoneNumber}`;
  } else if (phoneLength === 8) {
    return `569${tempPhoneNumber}`;
  }

  return tempPhoneNumber;
}

export const validatePhone = (params: { phone: string }): {
  normalizedPhone: string | undefined;
  isValidPhoneFormat: boolean;
} => {
  const { phone } = params;
  const normalizedPhone = formatPhoneNumber(phone);

  if (!normalizedPhone) {
    return {
      normalizedPhone,
      isValidPhoneFormat: false,
    };
  }

  const { chileanPhone } = regex;
  const isValidPhoneFormat: boolean = chileanPhone.test(normalizedPhone);

  return {
    normalizedPhone,
    isValidPhoneFormat,
  }
}

export interface MaskOptions {
  /** Cantidad de caracteres visibles al inicio (Por defecto: 3) */
  visibleStart?: number;
  /** Cantidad de caracteres visibles al final (Por defecto: 2) */
  visibleEnd?: number;
  /** Carácter utilizado para ocultar (Por defecto: '*') */
  maskChar?: string;
  /** Si es true, ignora los espacios y símbolos al calcular la longitud (Por defecto: false) */
  ignoreFormatting?: boolean;
}

export const maskIdentifier = ({
  identifier,
  options
}: {
  identifier: string,
  options?: MaskOptions
}): string => {
  if (!identifier) return "";

  const {
    visibleStart = 3,
    visibleEnd = 2,
    maskChar = "*",
    ignoreFormatting = false
  } = options ?? {};

  const cleanIdentifier: string = ignoreFormatting ? identifier.replace(/\s+/g, '') : identifier;

  if (cleanIdentifier.length <= visibleStart + visibleEnd) {
    return identifier;
  }

  const start = cleanIdentifier.substring(0, visibleStart);
  const end = cleanIdentifier.substring(cleanIdentifier.length - visibleEnd);

  const maskLength = cleanIdentifier.length - visibleStart - visibleEnd;
  const mask = maskChar.repeat(maskLength);

  return `${start}${mask}${end}`;
}
