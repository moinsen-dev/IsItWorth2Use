import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export function parsePortfolio(markdown) {
  const count = /^# Portfolio — (\d+) projects?$/m.exec(markdown);
  const rows = [...markdown.matchAll(/^- \*\*(.+?)\*\* · ([^·\n]+) · [^\n]*\n  `([^`\n]+)`/gm)].map(
    ([, name, status, path]) => ({ name: name.trim(), status: status.trim(), path }),
  );
  if (
    !count ||
    Number(count[1]) !== rows.length ||
    new Set(rows.map((p) => p.path)).size !== rows.length ||
    rows.some((p) => !p.name || !isAbsolute(p.path))
  ) {
    throw new Error(
      'Kajutos Projektliste war unvollständig oder hatte ein unbekanntes Format. Der bisherige Bestand bleibt erhalten.',
    );
  }
  return rows;
}

async function projectVision(path) {
  for (const filename of ['.kajuto', '.pumuckl']) {
    let file;
    try {
      file = await open(
        join(path, filename),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 5_000_000) return null;
      const vision = JSON.parse(await file.readFile('utf8'))?.report?.vision;
      return typeof vision === 'string' ? vision.trim().slice(0, 600) : '';
    } catch (e) {
      if (e.code !== 'ENOENT') return null;
    } finally {
      await file?.close();
    }
  }
  return null;
}

export async function readKajuto() {
  const client = new Client({ name: 'isitworth2use', version: '0.1.0' });
  let result;
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.env.LAB_KAJUTO_MCP || '/Applications/Kajuto.app/Contents/MacOS/kajuto-mcp',
        stderr: 'ignore',
      }),
    );
    result = await client.callTool({ name: 'list_projects', arguments: { limit: 100000 } });
  } catch {
    throw new Error('Kajuto ist nicht erreichbar. Prüfe die lokale Kajuto-Installation oder LAB_KAJUTO_MCP.');
  } finally {
    await client.close();
  }
  if (result.isError)
    throw new Error('Kajuto konnte das Portfolio nicht lesen. Prüfe die beobachteten Ordner in Kajuto.');
  const rows = parsePortfolio(
    result.content
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n'),
  );
  for (const row of rows) row.description = await projectVision(row.path);
  return rows;
}
