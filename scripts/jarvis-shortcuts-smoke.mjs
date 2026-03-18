import { ShortcutsRunner } from '../dist-app/src/cortex/adapters/shortcuts/ShortcutsRunner.js';

const logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const runner = new ShortcutsRunner(logger);
const now = new Date().toISOString();
const runId = `run_smoke_${Date.now()}`;

const checks = [
  {
    name: 'sys.notify',
    payload: { title: 'Cortex Smoke', message: 'Runner contract check' },
  },
  {
    name: 'mail.get_selected_message',
    payload: {},
  },
];

const results = await Promise.all(
  checks.map((check, index) =>
    runner.run({
      action: check.name,
      payload: check.payload,
      meta: {
        runId,
        actionId: `act_${index + 1}`,
        timestamp: now,
      },
    }),
  ),
);

console.log(JSON.stringify({ runId, results }, null, 2));
