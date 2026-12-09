/** Data-only validation for the new V6 water wrapper; old readers are unchanged. */
export const waterFail = (message: string): never => { throw new RangeError('Water project: ' + message); };
export function waterObject(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).length !== keys.length) return waterFail(label + ': exact plain object required');
  return Object.fromEntries(keys.map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) return waterFail(label + ': missing, accessor or non-enumerable field');
    return [key, descriptor.value];
  }));
}
export function waterRows(value: unknown, maximum: number, label: string): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > maximum || Reflect.ownKeys(value).length !== value.length + 1) return waterFail(label + ': bounded dense array required');
  return Array.from({ length: value.length }, (_, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) return waterFail(label + ': missing or accessor row');
    return descriptor.value;
  });
}
export function waterFinite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return waterFail(label + ': finite number required');
  return value === 0 ? 0 : value;
}
export function waterNumber(value: unknown, label: string): number | null { return value === null ? null : waterFinite(value, label); }
export function waterText(value: unknown, maximum: number, label: string): string {
  if (typeof value !== 'string' || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value)) return waterFail(label + ': invalid text');
  return value;
}
export function waterId(value: unknown): string {
  const id = waterText(value, 80, 'Surface or pollutant ID');
  if (!id.trim() || id.includes('\u0085')) return waterFail('A nonblank portable ID is required');
  return id;
}
export function waterFiniteResult(value: unknown): void {
  JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'number' && !Number.isFinite(item)) return waterFail('Nonfinite numerical result');
    return item;
  });
}
