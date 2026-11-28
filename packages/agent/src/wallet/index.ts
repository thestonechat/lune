import { mockWallet } from "./mock";
import type { WalletProvider } from "./provider";

export type * from "./provider";

/** The wallet of `defaultDeps`: the mock. A surface with a real wallet passes its own provider in `AgentDeps`. */
export const wallet: WalletProvider = mockWallet;
