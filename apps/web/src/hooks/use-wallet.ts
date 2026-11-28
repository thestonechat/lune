"use client";

import { useQuery } from "@tanstack/react-query";
import { walletQueries } from "@/lib/queries";

export const useWalletOverview = () => useQuery(walletQueries.overview());
