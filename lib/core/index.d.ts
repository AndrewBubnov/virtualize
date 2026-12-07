/**
 * Framework-free core barrel — the STABLE public surface of the
 * `clear-virtualizer/core` subpath. Curated on purpose: internals (listener
 * set, rAF handles, the observer registry) stay module-internal so they can
 * evolve without breaking adapter consumers. External code should stick to
 * this barrel.
 *
 * The engine never imports a framework: adapters are thin and own only the
 * reactivity glue (React's `useSyncExternalStore`, Vue/Svelte/Solid
 * subscription primitives, or direct reads in vanilla code).
 */
export { VirtualizerEngine } from './engine';
export type { EngineOptions, ScrollAlign, VirtualItem, VirtualizerSnapshot } from './engine';
