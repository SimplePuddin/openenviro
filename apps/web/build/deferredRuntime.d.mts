import type { Plugin } from 'vite'
export function assertDeferredRuntime(bundle:Record<string, unknown>,targets?:string[]):void
export function deferredRuntime():Plugin
