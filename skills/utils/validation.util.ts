/** Checks if the given property is a non-empty string */
export const isEmptyString = (prop: unknown): boolean => {
  return typeof prop === "string" && prop.trim() === "";
};

/** Checks if the given property is a number  */
export const isNumber = (prop: unknown): boolean => {
  return typeof prop === "number";
};

/** Checks if the given property is a string */
export const isString = (prop: unknown): boolean => {
  return typeof prop === "string";
};

/** Checks if the given property is a function */
export const isFunction = (prop: unknown): boolean => {
  return typeof prop === "function";
};

/** Checks if the given property is an array with at least one item */
export const isArrayWithItems = (prop: unknown) => {
  return Array.isArray(prop) && prop.length > 0;
};

/** Checks if the given property is an object with at least one key */
export const isObjectWithKeys = (prop: unknown): boolean => {
  return (
    typeof prop === "object" && prop !== null && Object.keys(prop).length > 0
  );
};

/** Retrieves the string value if the given property is a non-empty string */
export const getString = (prop: unknown): string | undefined => {
  return typeof prop === "string" && prop.trim() !== "" ? prop : undefined;
};

export const getNormalizedString = (prop: unknown): string | undefined => {
  return typeof prop === "string" && prop.trim() !== "" ? prop.trim().toUpperCase() : undefined;
};

/** Retrieves the number value if the given property is a number */
export const getNumber = (prop: unknown): number | undefined => {
  return typeof prop === "number" ? prop : undefined;
};

/** Retrieves the boolean value if the given property is a boolean */
export const getBoolean = (prop: unknown): boolean | undefined => {
  return typeof prop === "boolean" ? prop : undefined;
};

/** Checks if the given property is a boolean and evaluates to true */
export const isBooleanTrue = (prop: unknown) => {
  return typeof prop === "boolean" && prop;
};

export const normalizeString = (prop: string): string => {
  return prop.trim().toLowerCase();
}
