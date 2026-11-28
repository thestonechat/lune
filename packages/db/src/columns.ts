/**
 * Column types drizzle-kit can't introspect (bytea + our SQL domains).
 * scripts/pull.ts rewrites the introspected `unknown()` columns to these.
 */
import type { SolanaAddress, SolanaSignature } from "@lune/core/types";
import { customType } from "drizzle-orm/pg-core";

export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const solanaAddress = customType<{ data: SolanaAddress; driverData: string }>({
  dataType: () => "solana_address",
});

export const solanaSignature = customType<{ data: SolanaSignature; driverData: string }>({
  dataType: () => "solana_signature",
});

/** SPL amounts in base units (u64). numeric(20,0) in SQL; exact bigint in TS. */
export const tokenAmount = customType<{ data: bigint; driverData: string }>({
  dataType: () => "token_amount",
  fromDriver: (value) => BigInt(value),
  toDriver: (value) => value.toString(),
});
