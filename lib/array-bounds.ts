/** Min/max of large arrays (Math.min(...a) overflows the call stack past ~100k items). Empty → Infinity / -Infinity like Math.min(). */
export function minOf(values: readonly number[]): number { let m = Infinity; for (const v of values) if (v < m || Number.isNaN(v)) m = v; return m; }
export function maxOf(values: readonly number[]): number { let m = -Infinity; for (const v of values) if (v > m || Number.isNaN(v)) m = v; return m; }
