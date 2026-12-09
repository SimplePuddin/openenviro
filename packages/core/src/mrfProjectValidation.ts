/** Data-only validation for the new V7 MRF wrapper; old readers are unchanged. */
export const mrfFail = (message: string): never => { throw new RangeError('MRF project: ' + message); };
export function mrfObject(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).length !== keys.length) return mrfFail(label + ': exact plain object required');
  return Object.fromEntries(keys.map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) return mrfFail(label + ': missing, accessor or non-enumerable field');
    return [key, descriptor.value];
  }));
}
export function mrfRows(value: unknown, maximum: number, label: string): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > maximum || Reflect.ownKeys(value).length !== value.length + 1) return mrfFail(label + ': bounded dense array required');
  return Array.from({ length: value.length }, (_, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) return mrfFail(label + ': missing or accessor row');
    return descriptor.value;
  });
}
export function mrfFinite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return mrfFail(label + ': finite number required');
  return value === 0 ? 0 : value;
}
export function mrfNumber(value: unknown, label: string): number | null { return value === null ? null : mrfFinite(value, label); }
export function mrfText(value: unknown, maximum: number, label: string): string {
  if (typeof value !== 'string' || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value)) return mrfFail(label + ': invalid text');
  return value;
}
export function mrfId(value: unknown): string {
  const id = mrfText(value, 160, 'Material or process ID');
  if (!id.trim() || id.includes('\u0085')) return mrfFail('A nonblank portable ID is required');
  return id;
}
export function mrfFiniteResult(value: unknown): void {
  JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'number' && !Number.isFinite(item)) return mrfFail('Nonfinite numerical result');
    return item;
  });
}
