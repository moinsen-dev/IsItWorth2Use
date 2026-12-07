import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { readFile } from 'node:fs/promises';
import { registerTasks, toolResult } from './mcp-tasks.js';
import { fitSchema } from './portfolio.js';
import { profileSchema } from './profile.js';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const base = 'http://127.0.0.1:' + Number(process.env.LAB_PORT || 4382);
const root = new URL('../skills/', import.meta.url);
const catalog = await loadSkills(fileURLToPath(root), { strict: true });
const workflows = new Map();
for (const { frontmatter } of catalog.entries) {
  const text = await readFile(new URL(frontmatter.name + '/SKILL.md', root), 'utf8');
  workflows.set(frontmatter.name, { ...frontmatter, text });
}
const workflowGuide = catalog.entries
  .map(({ frontmatter }) => frontmatter.name + ' — ' + frontmatter.description)
  .join('\n');

async function lab(path, method = 'GET', payload) {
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
    return { ok: res.ok, status: res.status, data };
  } catch {
    return {
      ok: false,
      data: { error: 'The local lab is unavailable. Run npm start from the project directory.' },
    };
  }
}
async function request(...args) {
  const { ok, data } = await lab(...args);
  return toolResult(data, !ok);
}
serveStdio(() => {
  const server = new McpServer(
    { name: 'isitworth2use', title: 'IsItWorth2Use · Repository lab', version: '0.1.0' },
    {
      instructions: [
        'Use the relevant lab skill. If your client does not load skills, call get_workflow with its name.',
        workflowGuide,
        'Start trials only on request and one at a time. When start_evaluation returns a run ID, use get_evaluation to follow it. Keep cancellation keys private.',
      ].join('\n'),
    },
  );
  function tool(name, description, inputSchema, readOnlyHint, handler) {
    server.registerTool(
      name,
      { description, inputSchema, annotations: { readOnlyHint, destructiveHint: false } },
      handler,
    );
  }
  catalog.attach(server);
  const start = registerTasks(server, lab, base);
  tool(
    'get_workflow',
    'List workflows or pass a name to read that skill. Use when native Skills are unavailable.\n' + workflowGuide,
    z.object({ name: z.enum([...workflows.keys()]).optional() }),
    true,
    ({ name }) => toolResult(name ? workflows.get(name) : catalog.entries.map((s) => s.frontmatter)),
  );
  tool(
    'search_stars',
    'Search public, visible GitHub stars. Use short keywords and a project name or ID. With keywords, unmatched project candidates have empty matches. Without keywords, a project filters by saved matches.',
    z.object({
      query: z.string().trim().min(1).max(180).optional(),
      project: z.string().trim().min(1).max(100).optional(),
      limit: z.number().int().min(1).max(20).optional(),
    }),
    true,
    (input) => request('/api/mcp/search', 'POST', input),
  );
  tool(
    'get_repository_context',
    'Read saved decisions, workbench score and recent trials for a GitHub URL or owner/repository.',
    z.object({ url: z.string().max(250) }),
    true,
    (input) => request('/api/mcp/context', 'POST', input),
  );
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
    'Start an isolated trial of a public GitHub repository. The lab prepares supported dependencies and can repair setup once. Without linked or selected projects the AI can choose matching Kajuto projects. Returns a background task when supported, otherwise a run ID for get_evaluation and a private cancellationKey.',
    z.object({ url: z.string().max(250), projectIds: z.array(z.uuid()).max(8).optional() }),
    false,
    start,
  );
  tool(
    'cancel_evaluation',
    'Request cancellation of a trial started through MCP. Only use when the user asks to stop it. Check get_evaluation for the final state.',
    z.object({ cancellationKey: z.uuid() }),
    false,
    ({ cancellationKey }) => request('/api/mcp/tasks/' + cancellationKey + '/cancel', 'POST', {}),
  );
  tool('list_evaluations', 'List trials, status and verdicts, newest first.', z.object({}), true, () =>
    request('/api/runs'),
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
