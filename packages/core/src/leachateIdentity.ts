/** LF-normalized source identity; not a signature, HELP match or field validation.
 * Fingerprint = SHA256 of compact JSON of the path-sorted source map below.
 * The identity file itself is excluded to avoid a circular content hash.
 */
export const LEACHATE_MODEL_ID = 'conceptual-leachate-v1' as const;
export const LEACHATE_MODEL_VERSION = '1.0.0' as const;
export const LEACHATE_MODEL_FINGERPRINT = 'sha256:14992fd8f5e1c69f53d526f7a6c45badf9550544497a0717667085692b1d7c3c' as const;
export const LEACHATE_MODEL_SOURCES = {
  "packages/core/src/leachate.ts": "89c87635fe322ba1737d0d638e12badc140b6e0632b7764258b5d4d92269b1b4"
} as const;
