import { regex } from "./regex";
import { isEmptyString } from "./validation.util";

interface IDNI {
  DNI: string;
}

interface IDNIValidation {
  normalizedDNI: string;
  isValidDNIFormat: boolean;
  isValidDNI: boolean;
}

/** Standarize  DNI from `  11.222.333-k  ` to `11222333-K`  */
const normalizeDNI = ({ DNI }: IDNI): string | undefined => {
  if (isEmptyString(DNI)) return undefined;

  const { allDots, allHyphen, continuousSpaces } = regex;
  const widthoutSpaces = DNI.replace(continuousSpaces, "");
  const withoutDots = widthoutSpaces.replace(allDots, "");
  const withoutHyphens = withoutDots.replace(allHyphen, "");
  const lastPosition: number = withoutHyphens.length;
  const dv: string = withoutHyphens.slice(lastPosition - 1, lastPosition);
  const dni = withoutHyphens.slice(0, withoutHyphens.length - 1);
  return `${dni}-${dv}`.toUpperCase();
};

/** Validate DNI format like `11222333-K` and returns a boolean */
const isValidDNIFormat = ({ DNI }: IDNI): boolean => {
  if (isEmptyString(DNI)) return false;
  const { DNIWithoutDots } = regex;
  return DNIWithoutDots.test(DNI);
};

/** Validate if DNI is a real value */
const isValidDNI = ({ DNI }: IDNI): boolean => {
  if (isEmptyString(DNI)) return false;
  const [_DNI, _DV] = DNI.split("-");
  const verifierDigit: string = calculateVerifierDigit({ DNI: _DNI });
  return _DV === verifierDigit;
};

/** Calculate verifier digit for a rut without dv like `11222333` */
const calculateVerifierDigit = ({ DNI }: IDNI): string => {
  let add: number = 0;
  let multi: number = 2;
  let DNILength: number = DNI.length;

  while (DNILength--) {
    add = add + parseInt(DNI.charAt(DNILength)) * multi;
    multi % 7 === 0 ? (multi = 2) : multi++;
  }

  const res: number = add % 11;

  if (res === 0) {
    return "0";
  } else if (res === 1) {
    return "K";
  }

  return `${11 - res}`;
};

/** Validates a DNI by normalizing it and checking both its format and authenticity */
export const validateDNI = ({ DNI }: IDNI): IDNIValidation => {
  if (typeof DNI !== "string" || DNI.trim() === "") {
    throw new Error("DNI is required");
  }

  const normalizedDNI: string = normalizeDNI({ DNI });

  return {
    normalizedDNI,
    isValidDNIFormat: isValidDNIFormat({ DNI: normalizedDNI }),
    isValidDNI: isValidDNI({ DNI: normalizedDNI }),
  };
};
