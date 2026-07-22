/**
 * Splits a full name string into the first word ("first") and the rest joined
 * by a single space ("rest"). Trims and collapses repeated whitespace before
 * splitting. Returns undefined when the input is null/undefined/blank.
 *
 * Examples:
 *   splitName("luis ignacio giovanni") → { first: "luis", rest: "ignacio giovanni" }
 *   splitName("  norese   rivera fonseca  ") → { first: "norese", rest: "rivera fonseca" }
 *   splitName("juan") → { first: "juan", rest: undefined }
 *   splitName("") → undefined
 */
export const splitName = (
  fullName: string | undefined | null,
): { first: string; rest: string | undefined } | undefined => {
  if (typeof fullName !== "string") return undefined;
  const normalized: string = fullName.trim().replace(/\s+/g, " ");
  if (normalized === "") return undefined;
  const parts: string[] = normalized.split(" ");
  return {
    first: parts[0],
    rest: parts.length > 1 ? parts.slice(1).join(" ") : undefined,
  };
};
