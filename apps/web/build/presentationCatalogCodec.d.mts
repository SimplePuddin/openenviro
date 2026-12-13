/** Build-only presentation catalog codec. */
export function decodeCatalogPayload(encoded: string): string;
export function encodeCatalogPayload(text: string): string;
export const CATALOG_DECODER_MODULE: string;
export function catalogDecoderModule(): string;
export function compilePresentationCatalog(source: string, sharedDecoder?: boolean): string;
export function compileFoundationCatalogs(source: string, sharedDecoder?: boolean): string;

export function decodeCatalogBytes(source: Uint8Array): string;
