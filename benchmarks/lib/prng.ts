/** Deterministic PRNG (mulberry32) so every benchmark run generates byte-identical datasets. */
export function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pick<T>(rand: () => number, values: readonly T[]): T {
  return values[Math.floor(rand() * values.length)]
}

export function int(rand: () => number, min: number, max: number): number {
  return min + Math.floor(rand() * (max - min + 1))
}

/** Deterministic per-index stream so dataset shape does not depend on insertion order. */
export function stream(seed: number, streamId: number) {
  return mulberry32((seed * 2654435761 + streamId * 40503) >>> 0)
}
