// Helpers for the form description fields stored in ContextoFormulario.
// formDescription: plain text, internal use only.
// jobOfferDescription: HTML rich text shown to applicants. The admin editor
// emits a constrained tag set; this util enforces server-side guarantees
// (length limit, drop scripts and event handlers) before persisting.

export const FORM_DESCRIPTION_MAX = 500;
export const JOB_OFFER_DESCRIPTION_MAX = 10000;

const ALLOWED_TAGS = new Set([
    "p", "br", "strong", "b", "em", "i", "u",
    "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "span",
]);

/** Trim, enforce length, return undefined when empty. */
export const sanitizeFormDescription = (value: unknown): string | undefined => {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    return trimmed.slice(0, FORM_DESCRIPTION_MAX);
};

/**
 * Strip disallowed tags, drop event handler / javascript: attributes,
 * cap length. Returns undefined when the result is empty.
 */
export const sanitizeJobOfferDescription = (value: unknown): string | undefined => {
    if (typeof value !== "string") return undefined;
    let html = value.trim();
    if (html === "") return undefined;

    html = html.replace(/<!--[\s\S]*?-->/g, "");
    html = html.replace(/<\/?(script|style|iframe|object|embed|link|meta|form|input|button|svg|img|a)\b[^>]*>/gi, "");

    html = html.replace(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (match, tag: string, attrs: string) => {
        const lower = tag.toLowerCase();
        if (!ALLOWED_TAGS.has(lower)) return "";
        let cleanAttrs = attrs
            .replace(/\s*on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
            .replace(/\s*(href|src|class|id|target|rel)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
        // Keep only style declarations we trust: text-align (block alignment)
        // and font-size (emoji wrapper). Everything else is dropped.
        cleanAttrs = cleanAttrs.replace(/\s*style\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi, (_m, _q, dq, sq, bare) => {
            const value = (dq ?? sq ?? bare ?? "").toLowerCase();
            const decls: string[] = [];
            const align = value.match(/text-align\s*:\s*(left|right|center|justify)/);
            if (align) decls.push(`text-align:${align[1]}`);
            const size = value.match(/font-size\s*:\s*([0-9]*\.?[0-9]+)(em|rem|px)/);
            if (size) decls.push(`font-size:${size[1]}${size[2]}`);
            return decls.length ? ` style="${decls.join(";")}"` : "";
        });
        return `<${lower}${cleanAttrs}>`;
    });

    html = html.replace(/<\/([a-zA-Z][a-zA-Z0-9]*)\s*>/g, (match, tag: string) => {
        const lower = tag.toLowerCase();
        return ALLOWED_TAGS.has(lower) ? `</${lower}>` : "";
    });

    if (html.length > JOB_OFFER_DESCRIPTION_MAX) {
        html = html.slice(0, JOB_OFFER_DESCRIPTION_MAX);
    }

    return html.trim() === "" ? undefined : html;
};
