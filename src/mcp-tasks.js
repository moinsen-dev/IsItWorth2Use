import { CLIENT_CAPABILITIES_META_KEY, ProtocolError } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { breakdown } from '../public/scoring.js';

const extension = 'io.modelcontextprotocol/tasks';
const supported = (ctx) => !!ctx.mcpReq.envelope?.[CLIENT_CAPABILITIES_META_KEY]?.extensions?.[extension];
const phases = {
  checkout: 'Checking out the repository',
  test: 'Preparing and running the isolated trial',
  auswertung: 'Assessing the evidence',
  fertig: 'Report ready',
  teilweise: 'Partial report available',
  fehlgeschlagen: 'Trial failed',
  abgebrochen: 'Trial interrupted',
};

export function toolResult(data, isError = false) {
  return { isError, content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function taskState({ taskId, updated, job }, base) {
  const { id, url, status, created, commit, error, assessment, trial } = job;
  const terminal = ['fertig', 'teilweise', 'fehlgeschlagen', 'abgebrochen'].includes(status);
  const reportUrl = base + '/#probe/' + id;
  const state = {
    taskId,
    createdAt: created,
    lastUpdatedAt: updated,
    ttlMs: null,
    status: job.cancelled ? 'cancelled' : terminal ? 'completed' : 'working',
    statusMessage: (job.cancelled ? 'Trial cancelled' : phases[status]) + ' · ' + reportUrl,
  };
  if (!terminal) state.pollIntervalMs = 2000;
  if (state.status === 'completed') {
    const summary = {
      id,
      reportUrl,
      url,
      commit,
      status,
      error,
      trial: trial && { state: trial.state, scope: trial.scope },
      useCase: job.useCase,
      assessment,
      score: breakdown(assessment),
    };
    state.result = {
      resultType: 'complete',
      ...toolResult(summary, ['fehlgeschlagen', 'abgebrochen'].includes(status)),
    };
  }
  return state;
}

export function registerTasks(server, lab, base) {
  server.server.registerCapabilities({ extensions: { [extension]: {} } });
  const task = z.object({ taskId: z.uuid() });
  for (const action of ['get', 'cancel', 'update']) {
    server.server.setRequestHandler('tasks/' + action, { params: task }, async ({ taskId }, ctx) => {
      if (!supported(ctx))
        throw new ProtocolError(-32021, 'Missing required client capability', {
          requiredCapabilities: { extensions: { [extension]: {} } },
        });
      // The SDK moves inputResponses out of params before validating the method schema.
      if (action === 'update' && ctx.mcpReq.inputResponses === undefined)
        throw new ProtocolError(-32602, 'Expected inputResponses.');
      const cancel = action === 'cancel';
      const response = await lab(
        '/api/mcp/tasks/' + taskId + (cancel ? '/cancel' : ''),
        cancel ? 'POST' : 'GET',
        cancel ? {} : undefined,
      );
      if (response.status === 404) throw new ProtocolError(-32602, 'Unknown task.');
      if (!response.ok) throw new ProtocolError(-32603, response.data.error);
      // Trials never request input mid-run. Ignore responses for non-outstanding keys.
      return action === 'get'
        ? { resultType: 'complete', ...taskState(response.data, base) }
        : { resultType: 'complete' };
    });
  }

  return async (input, ctx) => {
    const { ok, data } = await lab('/api/mcp/tasks', 'POST', input);
    if (!ok) return toolResult(data, true);
    if (supported(ctx)) return { resultType: 'task', ...taskState(data, base), content: [] };
    const { id, status } = data.job;
    return toolResult({ id, status, reportUrl: base + '/#probe/' + id, cancellationKey: data.taskId });
  };
}
