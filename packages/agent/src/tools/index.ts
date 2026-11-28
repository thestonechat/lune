import { checkTokenTool, getOnchainFlowsTool, getPriceHistoryTool, getPriceTool } from "./market";
import { getNewsTool } from "./news";
import type { AgentTool } from "./registry";
import { createRuleTool, listRulesTool, pauseRuleTool } from "./rules";
import { explainTransactionTool, getBalanceTool, getHistoryTool, getPortfolioTool, listContactsTool, payTool, quoteSwapTool, swapTool } from "./wallet";
import { readWebpageTool, webSearchTool } from "./web";
import { sendWidgetTool } from "./widget";

/** Every tool the agent has, in the order the model sees them. */
export const tools: readonly AgentTool[] = [
  getPriceTool,
  getPriceHistoryTool,
  getOnchainFlowsTool,
  checkTokenTool,
  getNewsTool,
  webSearchTool,
  readWebpageTool,
  sendWidgetTool,
  getBalanceTool,
  getPortfolioTool,
  getHistoryTool,
  listContactsTool,
  payTool,
  quoteSwapTool,
  swapTool,
  listRulesTool,
  createRuleTool,
  pauseRuleTool,
  explainTransactionTool,
];
