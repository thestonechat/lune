/** Number formatting for tool summaries and facts shown to people. Tool output for the model keeps raw numbers. */

export function usd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `$${Math.round(value).toLocaleString("en-US")}`;
  if (abs >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toPrecision(4)}`;
}

export function percent(value: number): string {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}%`;
}

/** Rounds to a sensible number of significant digits so model-facing JSON stays short. */
export function round(value: number, digits = 6): number {
  return Number(value.toPrecision(digits));
}
