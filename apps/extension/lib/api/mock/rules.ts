/**
 * MOCK rules (GET /api/rules, POST /api/rules/:id/pause|resume). In memory per page: one demo rule is enough to show
 * the agent settings; rules are created through approvals in the real server.
 */
import type { Rule } from '@lune/core/contracts';
import type { LuneApi } from '../client';
import { fromNow, SOL, TUSD, units } from './data';
import { latency } from './store';

const DAY_SECONDS = 86_400;

const rules: Rule[] = [
  {
    id: '6f1c2a9e-1d3b-4a57-9b0e-2c4d5e6f7a81',
    name: 'Weekly SOL',
    status: 'active',
    params: { kind: 'dca', spend: { token: TUSD, amount: units(10, TUSD) }, buy: SOL, everySeconds: 7 * DAY_SECONDS },
    nextRunAt: fromNow(3 * DAY_SECONDS * 1000),
    lastRunAt: new Date(Date.now() - 4 * DAY_SECONDS * 1000).toISOString(),
    runCount: 3,
    createdAt: new Date(Date.now() - 25 * DAY_SECONDS * 1000).toISOString(),
  },
];

export const rulesMock: Pick<LuneApi, 'listRules' | 'setRuleStatus'> = {
  async listRules() {
    await latency();
    return structuredClone(rules);
  },
  async setRuleStatus(id, action) {
    await latency(300);
    const rule = rules.find((r) => r.id === id);
    if (!rule) throw new Error('Rule not found');
    rule.status = action === 'pause' ? 'paused' : 'active';
    return structuredClone(rule);
  },
};
