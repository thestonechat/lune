import { expect, spyOn, test } from "bun:test";
import { getTokenInfo } from "./market";

test("the wallet's own test tokens are looked up as the mainnet tokens they stand for, never by their names", async () => {
  // Offline, like the other test files in this process: every lookup fails, and what it asked for is on record.
  const fetched = spyOn(globalThis, "fetch").mockRejectedValue(new Error("tests run offline"));
  const standsFor = {
    tSOL: "So11111111111111111111111111111111111111112",
    tUSD: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    $tBTC: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    teth: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
    tJUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    TBONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  };
  for (const [symbol, mint] of Object.entries(standsFor)) {
    fetched.mockClear();
    await getTokenInfo(symbol).catch(() => undefined);
    // The market is asked for the mint itself: a search for "tUSD" would find whatever token took that name.
    expect(String(fetched.mock.calls[0]?.[0])).toContain(`query=${mint}`);
  }
});
