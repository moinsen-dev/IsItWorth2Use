import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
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
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json();
    return { isError: !res.ok, content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  } catch {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: 'Das lokale Prüflabor ist nicht erreichbar. Starte npm start im Projektordner.',
        },
      ],
    };
  }
}
serveStdio(() => {
  const server = new McpServer({
    name: 'itisworth2use',
    title: 'ItIsWorth2Use · Prüflabor',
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
    'Liest Interessen, Vergleichsprojekte und die gewählte CLI des Laborprofils.',
    z.object({}),
    true,
    () => request('/api/profile'),
  );
  server.registerTool(
    'set_profile',
    {
      description:
        'Speichert das vollständige Prüfprofil mit Interessen, Projekten und Anbieter. Ersetzt die bisherigen Einstellungen. Vorhandene Berichte behalten ihr Profil.',
      inputSchema: profileSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    (profile) => request('/api/profile', 'PUT', profile),
  );
  tool(
    'start_evaluation',
    'Startet eine isolierte Probe für ein öffentliches GitHub-Repository mit dem gespeicherten Profil. Liefert eine Lauf-ID. Ergebnis mit get_evaluation abrufen.',
    z.object({ url: z.string().max(250) }),
    false,
    ({ url }) => request('/api/runs', 'POST', { url }),
  );
  tool(
    'list_evaluations',
    'Listet die vorhandenen Proben mit Stand und Urteil, neueste zuerst.',
    z.object({}),
    true,
    () => request('/api/runs'),
  );
  tool(
    'get_evaluation',
    'Liest Fortschritt, Testbelege, Grenzen und Projektbezug einer Probe.',
    z.object({ id: z.uuid() }),
    true,
    ({ id }) => request('/api/runs/' + id),
  );
  return server;
});
