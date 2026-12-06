import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { fitSchema } from './portfolio.js';
import { profileSchema } from './profile.js';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const base = 'http://127.0.0.1:' + Number(process.env.LAB_PORT || 4382);
async function request(path, method = 'GET', payload) {
  try {
    const res = await fetch(base + path, {
      method,
      headers: payload ? { 'Content-Type': 'application/json' } : {},
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(
        path.endsWith('/import') ? 85_000 : path.endsWith('/updates') ? 55_000 : 10_000,
      ),
    });
    const data = await res.json();
    return { isError: !res.ok, content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  } catch {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: 'The local lab is unavailable. Run npm start from the project directory.',
        },
      ],
    };
  }
}
serveStdio(() => {
  const server = new McpServer({
    name: 'isitworth2use',
    title: 'IsItWorth2Use · Repository lab',
    version: '0.1.0',
  });
  function tool(name, description, inputSchema, readOnlyHint, handler) {
    server.registerTool(
      name,
      { description, inputSchema, annotations: { readOnlyHint, destructiveHint: false } },
      handler,
    );
  }
  tool(
    'get_profile',
    'Read the trial profile, projects and configured assessment CLI.',
    z.object({}),
    true,
    () => request('/api/profile'),
  );
  server.registerTool(
    'set_profile',
    {
      description:
        'Replace the trial profile, interests, projects and provider. Existing reports retain their recorded profiles.',
      inputSchema: profileSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    (profile) => request('/api/profile', 'PUT', profile),
  );
  tool(
    'start_evaluation',
    'Start an isolated trial of a public GitHub repository. The lab prepares supported dependencies and can repair setup once. Without linked or selected projects the AI can choose matching Kajuto projects. Returns a run ID for get_evaluation.',
    z.object({ url: z.string().max(250), projectIds: z.array(z.uuid()).max(8).optional() }),
    false,
    (input) => request('/api/runs', 'POST', input),
  );
  tool(
    'list_evaluations',
    'List trials, status and verdicts, newest first.',
    z.object({}),
    true,
    () => request('/api/runs'),
  );
  tool(
    'get_evaluation',
    'Read progress, evidence, limitations and project fit for a trial.',
    z.object({ id: z.uuid() }),
    true,
    ({ id }) => request('/api/runs/' + id),
  );
  tool(
    'get_workspace',
    'Read projects, questions, linked repositories, trials and saved GitHub comparisons.',
    z.object({}),
    true,
    () => request('/api/workspace'),
  );
  tool(
    'save_repository',
    'Save a repository without starting a trial. Optionally link a project and one of its questions.',
    z.object({ url: z.string().max(250), projectId: z.uuid().optional(), questionId: z.uuid().optional() }),
    false,
    (data) => request('/api/repositories', 'POST', data),
  );
  tool(
    'get_repository_updates',
    'Compare GitHub changes and releases with the latest tested revision. Reuses fresh local results.',
    z.object({ id: z.uuid() }),
    true,
    ({ id }) => request('/api/repositories/' + id + '/updates', 'POST', {}),
  );
  tool(
    'add_project_question',
    'Add an open question to an existing project.',
    z.object({ projectId: z.uuid(), text: z.string().trim().min(1).max(600) }),
    false,
    ({ projectId, text }) => request('/api/projects/' + projectId + '/questions', 'POST', { text }),
  );
  tool(
    'import_kajuto_projects',
    'Sync the local Kajuto portfolio, preserving existing questions and links.',
    z.object({}),
    false,
    () => request('/api/kajuto/import', 'POST', {}),
  );
  tool(
    'record_project_fit',
    'Record a suggested project use with its source, report and next trial. The user decides whether to link the project.',
    fitSchema.extend({ repositoryId: z.uuid() }),
    false,
    ({ repositoryId, ...fit }) => request('/api/repositories/' + repositoryId + '/fits', 'POST', fit),
  );
  return server;
});
