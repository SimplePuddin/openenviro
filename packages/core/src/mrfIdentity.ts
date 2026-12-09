/** LF-normalized source identity; not certification or equipment validation.
 * Fingerprint = SHA256 of compact JSON of the path-sorted source map.
 * This identity module is excluded to avoid a circular source hash.
 */
export const MRF_MODEL_ID = 'conceptual-serial-mrf-v1' as const;
export const MRF_MODEL_VERSION = '1.0.0' as const;
export const MRF_MODEL_FINGERPRINT = 'sha256:5e0c862ebeac82c6433ec5bdfea4dd0b020ba0ac482f58a2601ee3d0e6b22844' as const;
export const MRF_MODEL_SOURCES = {
  "packages/core/src/mrf.ts": "5a71fcedbc92369427196d39971876c8a581b352de6d82a82a6ecf010891a73f"
} as const;
