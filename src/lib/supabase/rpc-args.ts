// Generated RPC argument and column types map `numeric` to `number` and don't allow `null`. We send
// numerics as decimal strings so they never become floats (ADR-0009), and SQL functions
// accept null for these parameters. These helpers keep the casts in one place.

export function numericArg(value: string | null): number {
  return value as unknown as number;
}

export function nullableArg<T>(value: T | null): T {
  return value as T;
}
