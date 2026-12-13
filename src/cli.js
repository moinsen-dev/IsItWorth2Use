import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { commands, options, canonical, help, helpText } from './cli-help.js';
import { lab, labOrigin } from './lab-client.js';
import { repoUrl } from './repository-url.js';
import { reasons } from '../public/need-options.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const argv = process.argv.slice(2);
const json = argv.includes('--json');

function usage(message) {
  throw Object.assign(new Error(message), { exitCode: 2 });
}
function identifier(value) {
  if (!uuid.test(value)) usage('Expected a UUID.');
  return value.toLowerCase();
}
function url(value) {
  try { return repoUrl(value); } catch (error) { usage(error.message); }
}
async function request(path, payload) {
  const { ok, status, data } = await lab('/api/' + path, payload === undefined ? 'GET' : 'POST', payload);
  if (!ok) throw Object.assign(new Error(data?.error || 'Request failed.'), { status });
  return data;
}
async function repositoryId(ref) {
  if (uuid.test(ref)) return identifier(ref);
  const address = url(ref).toLowerCase();
  const rows = await request('repositories');
  const saved = rows.find(row => row.url.toLowerCase() === address);
  if (!saved) throw Object.assign(new Error('Repository is not in the workbench: ' + address), { status: 404 });
  return saved.id;
}
function summary(repo) {
  return { id: repo.id, url: repo.url, archived: !!repo.archived, need: repo.need, latestTrialId: repo.history[0]?.id ?? null };
}
async function execute(name, ref, flags) {
  if (flags.need !== undefined && !flags.need.trim()) usage('--need requires a nonempty problem description.');
  if (flags.project !== undefined) flags.project = identifier(flags.project);
  switch (name) {
    case 'repo list': {
      if (flags.all && flags.archived) usage('Choose either --all or --archived.');
      const rows = await request('repositories');
      return rows.filter(r => flags.all || !!r.archived === !!flags.archived).map(summary);
    }
    case 'repo add':
      return request('repositories', { url: url(ref), needText: flags.need, projectId: flags.project });
    case 'repo get':
      return request('repositories/' + await repositoryId(ref));
    case 'repo update': {
      if (!!flags.need === !!flags['clear-need']) usage('Supply exactly one of --need TEXT and --clear-need.');
      const data = flags.need ? { mode: 'confirmed', text: flags.need } : { mode: 'clear' };
      return summary(await request('repositories/' + await repositoryId(ref) + '/need', data));
    }
    case 'repo delete': {
      if (!Object.hasOwn(reasons, flags.reason)) usage('--reason must be one of: ' + Object.keys(reasons).join(', '));
      const result = await request('repositories/' + await repositoryId(ref) + '/need', {
        mode: 'archive', reason: flags.reason, note: flags.note,
      });
      return { ...summary(result), reason: result.archived.reason };
    }
    case 'repo restore':
      return request('repositories/' + await repositoryId(ref) + '/restore', {});
    case 'project list': {
      const space = await request('workspace');
      return space.projects.map(({ id, name }) => ({ id, name }));
    }
    case 'trial list':
      return request('runs');
    case 'trial get':
      return request('runs/' + identifier(ref));
    case 'trial start': {
      const address = uuid.test(ref) ? (await request('repositories/' + identifier(ref))).url : url(ref);
      const result = await request('mcp/tasks', { url: address, projectIds: flags.project ? [flags.project] : [] });
      return { id: result.job.id, status: result.job.status, reportUrl: labOrigin() + '/#probe/' + result.job.id,
        cancellationKey: result.taskId };
    }
    case 'trial cancel':
      await request('mcp/tasks/' + identifier(ref) + '/cancel', {});
      return { requested: true };
  }
}

function printHelp(parts) {
  let doc;
  try { doc = help(parts.join(' ')); } catch (error) { usage(error.message); }
  console.log(json ? JSON.stringify(doc) : helpText(doc));
}
function printResult(name, data) {
  if (json) return console.log(JSON.stringify(data));
  if (Array.isArray(data)) {
    if (!data.length) return console.log('No entries.');
    for (const row of data)
      console.log([row.id, row.url || row.name, row.status || (row.archived ? 'archived' : '')].filter(Boolean).join('\t'));
    return;
  }
  switch (name) {
    case 'repo get':
      console.log(data.url + ' · ' + data.id);
      console.log('Collection: ' + (data.archived ? 'Archived · ' + data.archived.reason : 'Active'));
      console.log('Need: ' + (data.need.text || data.need.note || data.need.mode));
      console.log('Trials: ' + data.recentTrials.length);
      if (data.recentTrials[0]) {
        const latest = data.recentTrials[0];
        console.log('Latest report: ' + labOrigin() + (latest.kind === 'vm' ? '/#vm/' : '/#probe/') + latest.id);
        printUseCase(latest.useCase);
      }
      break;
    case 'repo add': console.log('Saved ' + data.url + ' · ' + data.id); break;
    case 'repo update': console.log('Updated ' + data.url + ' · ' + (data.need.text || data.need.mode)); break;
    case 'repo delete': console.log('Archived ' + data.url + ' · ' + data.reason); break;
    case 'repo restore': console.log('Restored to the collection · ' + data.id); break;
    case 'trial start':
      console.log('Trial ' + data.id + ' · ' + data.status + '\n' + data.reportUrl + '\nPrivate cancellation key: ' + data.cancellationKey);
      break;
    case 'trial get':
      console.log(data.url + ' · ' + data.status + '\n' + labOrigin() + '/#probe/' + data.id);
      printUseCase(data.useCase);
      if (data.trial) console.log([data.trial.scope, data.trial.state].filter(Boolean).join(' · '));
      if (data.assessment?.summary) console.log(data.assessment.summary);
      if (data.error) console.log(data.error);
      break;
    case 'trial cancel': console.log('Cancellation requested. Use trial get to check the run.'); break;
  }
}

function printUseCase(check) {
  if (!check) return;
  console.log(['Use case', check.state, check.task || check.reason, check.limit].filter(Boolean).join(' · '));
}
async function launch(command, args) {
  const packaged = process.env.ISITWORTH2USE_BUILD === 'installer';
  if (command === '--version') {
    if (args.length) usage('Usage: isitworth2use --version');
    const file = new URL(packaged ? '../VERSION' : '../package.json', import.meta.url);
    const text = await readFile(file, 'utf8');
    return console.log(packaged ? text.trim() : JSON.parse(text).version);
  }
  const entry = { start: './server', '--open-community': './server', prepare: '../runner/prepare', mcp: './mcp' }[command];
  if (args.length && !(command === 'prepare' && args.length === 1 && args[0] === '--nakama'))
    usage('Unexpected arguments. Run isitworth2use ' + command + ' --help.');
  await import(new URL(entry + (packaged ? '.mjs' : '.js'), import.meta.url));
}
async function main() {
  const args = [...argv];
  while (args[0] === '--json') args.shift();
  if (args[0] === 'help' || args.some(arg => arg === '--help' || arg === '-h')) {
    const explicit = args[0] === 'help';
    const parts = (explicit ? args.slice(1) : args).filter(arg => !['--json', '--help', '-h'].includes(arg));
    if (explicit) return printHelp(parts);
    const depth = ['repo', 'trial', 'project'].includes(parts[0]) ? 2 : 1;
    return printHelp(parts.slice(0, depth));
  }
  if (!args.length && json) return printHelp([]);
  const group = args.shift() ?? 'start';
  if (['start', '--open-community', 'mcp', 'prepare', '--version'].includes(group)) {
    if (json) usage('--json is available for help and data commands.');
    return launch(group, args);
  }
  if (['repo', 'trial', 'project'].includes(group) && args.every(arg => arg === '--json')) return printHelp([group]);
  const name = canonical(group + ' ' + args.shift());
  const cmd = commands[name];
  if (!cmd) usage('Unknown command or arguments. Run isitworth2use --help.');
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: Object.fromEntries(
      ['json', ...cmd.flags].map(flag => [flag, { type: options[flag].type }])) });
  } catch (error) { usage(error.message); }
  const count = name.endsWith(' list') ? 0 : 1;
  if (parsed.positionals.length !== count) usage('Usage: isitworth2use ' + cmd.usage);
  printResult(name, await execute(name, parsed.positionals[0], parsed.values));
}

try {
  await main();
} catch (error) {
  console.error(json ? JSON.stringify({ error: { message: error.message, status: error.status } }) : error.message);
  process.exitCode = error.exitCode || 1;
}
