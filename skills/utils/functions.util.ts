import { randomUUID } from "crypto";
import { HttpRequest } from "@azure/functions";
import { regex } from "./regex";
import { isArrayWithItems, isEmptyString } from "./validation.util";

interface IQueryParams {
  [key: string]: string;
}

interface ILimit {
  limit?: number;
}

interface IBasePagination extends ILimit {
  page?: number;
}

interface IMapInput {
  array: object[];
  identifier: string;
  outArray?: boolean;
  useNormalizedName?: boolean;
  replaceSpacesBy?: string;
}

/** Extracts query parameters from an `HttpRequest` object and returns them as an `IQueryParams` object */
export const getQueryParams = (request: HttpRequest): IQueryParams => {
  const queryParams: URLSearchParams = request.query;
  let queryParamOut = {} as IQueryParams;

  for (const key of request.query.keys()) {
    queryParamOut[key] = queryParams.get(key);
  }

  return queryParamOut;
};

/** Parses the JSON body of an HTTP request and returns it as a specified type */
export const parseJsonBody = async <T = any>(
  request: HttpRequest
): Promise<T> => {
  console.log("REQUEST IN PARSE JSON BODY:", request);
  return (await request.json()) as T;
};

/** Generates a universally unique identifier (UUID) */
export const generateUUID = (): string => {
  return randomUUID();
};

/** Normalizes text by trimming, converting to upper case, and replacing continuous spaces with a single space */
export const normalizeText = (text: string): string | undefined => {
  if (isEmptyString(text)) return undefined;
  const { continuousSpaces } = regex;
  return text.trim().toUpperCase().replace(continuousSpaces, " ");
};

/** Removes properties with undefined values from an object */
export const removeUndefinedFromObject = (obj: object): object => {
  return Object.entries(obj)
    .filter(([_, value]) => value !== undefined)
    .reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {});
};

/** Filters out objects in an array that have all properties undefined */
export const removeUndefinedFromObjectList = (
  arrayObject: object[]
): object[] => {
  return arrayObject.filter((obj) => {
    return !Object.values(obj).every((value) => value === undefined);
  });
};

/** Converts an array of objects into a mapped object using a specified identifier.
 * Optionally, it can store multiple items under the same identifier in an array */
export const mapArrayToObject = <T>(params: IMapInput): T => {
  const {
    array,
    identifier,
    outArray = false,
    useNormalizedName = false,
    replaceSpacesBy,
  } = params;

  if (!isArrayWithItems(array)) return {} as T;

  const indexedResult: object = array.reduce((acc, element) => {
    if (!element[identifier]) return acc;

    const key: string =
      typeof useNormalizedName === "boolean" && useNormalizedName
        ? normalizeAndRemoveAccents(element[identifier])
        : element[identifier];

    if (replaceSpacesBy) {
      key.replace(/\s/g, replaceSpacesBy);
    }

    if (!outArray) {
      acc[key] = element;
    } else {
      if (acc[key]) {
        acc[key].push(element);
      } else {
        acc[key] = [element];
      }
    }

    return acc;
  }, {});

  return indexedResult as T;
};

/**
 * Extracts the values of a nested property from an object
 * @returns {Array<T>} - An array of the extracted nested property values */
export const extractNestedPropertyValues = <T extends object>(params: {
  obj: { [key: string]: T };
  propertyName: keyof T;
}): T[keyof T][] => {
  const { obj, propertyName } = params;

  return Object.values(obj).reduce((acc, item) => {
    if (propertyName in item) {
      acc.push(item[propertyName]);
    }
    return acc;
  }, [] as T[keyof T][]);
};

/**
 * Extracts data from a JSON string
 * @param json - The JSON string to extract data from
 * @returns The extracted data as an object, an array of objects, or undefined if there was an error parsing the JSON */
export const extractFromJSON = (params: {
  json: string;
}): object | object[] | undefined => {
  const { json } = params;

  try {
    return JSON.parse(json);
  } catch (error) {
    console.log("ERROR PARSING JSON", { error });
    return undefined;
  }
};

/**
 * Converts a string value to a boolean
 * @returns The converted boolean value or undefined if the string value is not "true" or "false" */
export const stringToBoolean = (value: string): boolean | undefined => {
  if (value === "true") {
    return true;
  } else if (value === "false") {
    return false;
  } else {
    return undefined;
  }
};

/** Remove accents marks from a text like `acción` to `accion` */
export const removeAccentsMarks = (value: string): string => {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "");
};

/**
 * Normalizes a string by removing accents and returns the normalized string
 * @returns The normalized string or undefined */
export const normalizeAndRemoveAccents = (
  value: string
): string | undefined => {
  if (isEmptyString(value)) {
    return undefined;
  }

  return removeAccentsMarks(normalizeText(value));
};

export const addPositionToElementsInObjectLists = <T>(params: {
  objectList: T;
}): T => {
  const { objectList } = params;
  const keys: string[] = Object.keys(objectList);
  const newObj = {} as T;

  keys.forEach((key: string) => {
    const newList: T = objectList[key].map((element: T, index: number) => ({
      ...element,
      position: index + 1,
    }));

    newObj[key] = newList;
  });

  return newObj;
};

/** Get pagination filter for all queries */
export const getPaginationFilter = (params: IBasePagination) => {
  const { page, limit } = params;
  return `${!limit ? "" : `LIMIT ${limit}`}
    ${!page || !limit ? "" : `OFFSET ${(page - 1) * limit}`}`;
}

/** Convert input string pagination params to number properties */
export function getPaginationParams(params: {
  page: string;
  limit: string;
}): IBasePagination {
  const { page, limit } = params;

  return {
    page: convertUnknownToAbsInteger(page) ?? null,
    limit: convertUnknownToAbsInteger(limit) ?? null,
  };
}

export const convertUnknownToAbsInteger = (
  unknownInput: unknown
): number | undefined => {
  if (typeof unknownInput === "number" && !Number.isNaN(unknownInput)) {
    return Math.abs(Math.ceil(unknownInput));
  }

  if (typeof unknownInput === "string" && unknownInput.trim() !== "") {
    const parsedNumber = parseInt(unknownInput, 10);
    if (!Number.isNaN(parsedNumber)) {
      return Math.abs(parsedNumber);
    }
  }

  return undefined;
}

export interface IPagination {
  totalRecords: number;
  currentRecords: number;
  currentLimit: number;
  currentPage: number;
  totalPages: number;
  previousPage: number;
  nextPage: number;
  startIndex: number;
  endIndex: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
}

/** Get pagination information */
export function getPaginationSummary(params: {
  totalCurrentRecords: number;
  totalRecords: number;
  page: number;
  limit: number;
}): IPagination {
  const totalRecords: number = Math.max(0, params.totalRecords);
  const currentRecords: number = Math.max(0, params.totalCurrentRecords);
  const currentLimit: number = Math.max(1, params.limit);
  const totalPages: number = Math.ceil(totalRecords / currentLimit);

  const currentPage: number = Math.min(
    Math.max(1, params.page ?? 1),
    Math.max(1, totalPages)
  );

  const hasRecords: boolean = totalRecords > 0;
  const hasPrevPage: boolean = currentPage > 1;
  const hasNextPage: boolean = currentPage < totalPages;

  const startIndex: number = hasRecords
    ? (currentPage - 1) * currentLimit + 1
    : 0;

  const endIndex: number = hasRecords
    ? Math.min(currentPage * currentLimit, totalRecords)
    : 0;

  return {
    totalRecords,
    currentRecords,
    currentLimit,
    currentPage,
    totalPages,
    startIndex,
    endIndex,
    previousPage: hasPrevPage ? currentPage - 1 : null,
    nextPage: hasNextPage ? currentPage + 1 : null,
    hasPrevPage,
    hasNextPage,
  };
}
