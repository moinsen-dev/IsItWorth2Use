import test from 'node:test';
import assert from 'node:assert/strict';
import { automatedTrial, shortlist } from '../src/automation.js';
import { pytestNotRun } from '../src/trial.js';
import { wheelSelection, wheelSpec, withWheels } from '../src/python-packages.js';

test('A plugin crash, collection error or all-skipped suite is not a completed test', () => {
  assert.ok(pytestNotRun(3, 'plugin error'));
  assert.ok(pytestNotRun(2, 'ModuleNotFoundError'));
  assert.ok(pytestNotRun(0, '3 skipped in 0.02s'));
  assert.equal(pytestNotRun(0, '33 passed, 1 skipped'), false);
  assert.equal(pytestNotRun(1, '1 failed'), false);
  assert.equal(pytestNotRun(1, 'ERROR collecting tests/test_a.py\nImportError\n8 errors'), true);
  assert.equal(pytestNotRun(1, 'ERROR collecting tests/test_a.py\nImportError\n1 failed, 8 errors'), false);
});

const game = {
  id: '1',
  name: 'Race',
  description: 'Ein Rennspiel',
  kajutoPresent: 1,
  kajutoStatus: 'Continue',
  path: '/private/project',
};
const selected = {
  projects: [{ name: 'Race', reason: 'Race playtests' }],
  packages: ['click>=8'],
  importPaths: [],
  tests: ['tests/test_game.py'],
  isolate: false,
  reason: 'Run gameplay tests.',
};
const passed = { state: 'bestanden', code: 0, setupComplete: true };
const blocked = { state: 'ungeprüft', code: 2, log: 'ModuleNotFoundError: No module named game' };
const deps = { packages: ['click>=8', 'pytest-asyncio'], build: ['wheel'], hasSetup: true, omitted: 0 };
function fixture() {
  const job = {
    id: 'new',
    url: 'https://github.com/acme/game',
    commit: 'same',
    profile: { interests: 'Spiele', projects: [] },
  };
  const store = {
    save() {},
    list: () => [],
    library: {
      activeProjects: () => [game, { ...game, name: 'Frozen', id: '2', kajutoStatus: 'Frozen' }],
      projectQuestions: () => [
        { projectId: '1', answer: null, text: 'Does saving work?' },
        { projectId: '1', answer: 'yes', text: 'Done' },
      ],
    },
  };
  const source = {
    files: new Map(
      ['pyproject.toml', 'tests/test_game.py', 'tests/test_other.py', 'src/game/__init__.py'].map((p) => [
        p,
        {},
      ]),
    ),
    evidence: { docs: {} },
  };
  const run = (options = {}) =>
    automatedTrial(
      store,
      job,
      source,
      {},
      {
        plan: async () => selected,
        execute: async () => passed,
        manifest: async () => deps,
        wheels: async (_, work) => work('temporary'),
        ...options,
      },
    );
  return { job, store, source, run };
}

test('Automatic Kajuto selection shares only matching summaries and saves real projects and open questions', async () => {
  const { job, run } = fixture();
  assert.deepEqual(
    shortlist(
      [
        { ...game, kajutoPresent: 0 },
        { ...game, kajutoStatus: 'Stopped' },
      ],
      'Spiele',
      '',
    ),
    [],
  );
  await run({
    plan: async (_, format, prompt) => {
      assert.doesNotMatch(prompt, /\/private|Frozen|Does saving/);
      assert.match(prompt, /Rennspiel/);
      return format.parse({
        ...selected,
        projects: [...selected.projects, ...selected.projects, { name: 'Invented', reason: 'No' }],
      });
    },
  });
  assert.deepEqual(
    job.profile.projects.map((p) => [p.name, p.questions]),
    [['Race', ['Does saving work?']]],
  );
  assert.deepEqual(job.automation.projects, selected.projects);
  assert.equal(job.automation.warning, undefined);
});
test('Manual selection, full portfolio and follow-ups keep the original context', async () => {
  for (const mode of ['projectsPinned', 'followup', 'includeKajuto']) {
    const { job, store, run } = fixture();
    if (mode === 'includeKajuto') job.profile.includeKajuto = true;
    else job[mode] = true;
    store.library.activeProjects = () => assert.fail('Unexpected portfolio scan');
    await run();
    assert.deepEqual(job.profile.projects, []);
  }
});
test('Only public declarations, checkout tests and package roots can enter a plan', async () => {
  for (const invalid of [
    '-r file',
    'git+https://invalid',
    'foo @ https://invalid',
    '../pkg',
    'file:/tmp',
    'pkg;echo',
    'a$()',
    'a --index-url x',
    './foo.whl',
  ])
    assert.equal(wheelSpec(invalid), null);
  assert.equal(wheelSpec('lib[extra]>=1,<3'), 'lib[extra]>=1,<3');
  assert.deepEqual(wheelSelection(deps, ['fake', 'click>=8', 'wheel']), ['wheel', 'click>=8']);
  const { job, run } = fixture();
  await run({
    plan: async () => ({
      ...selected,
      packages: ['nonsense'],
      tests: ['--help', '../../foo.py', 'tests/test_game.py'],
      importPaths: ['/', '; exit', 'src'],
      isolate: true,
    }),
  });
  const a = job.automation.attempts[0];
  assert.deepEqual(a.tests, selected.tests);
  assert.deepEqual(a.packages, ['wheel']);
  assert.deepEqual(a.importPaths, ['src']);
  assert.equal(a.isolate, false);
});
test('A failed import is repaired once without changing tests, project or the recorded first error', async () => {
  const { job, run } = fixture();
  let calls = 0;
  const result = await run({
    plan: async (_, format, prompt) =>
      calls
        ? {
            ...selected,
            projects: [],
            importPaths: ['src'],
            tests: ['tests/test_other.py'],
            reason: prompt.includes('ModuleNotFoundError') ? 'Repair import' : 'missing',
          }
        : selected,
    execute: async (...args) => {
      calls++;
      const a = args.at(-1);
      return a.python.importPaths.includes('src') ? passed : blocked;
    },
  });
  assert.equal(result.state, 'bestanden');
  assert.equal(calls, 2);
  const [before, after] = job.automation.attempts;
  assert.equal(before.error, blocked.log);
  assert.deepEqual(after.tests, before.tests);
  assert.equal(after.reason, 'Repair import');
  assert.equal(job.profile.projects.length, 1);
});
test('Same revision startup diagnostics survive GitHub URL case changes', async () => {
  const { job, store, run } = fixture();
  store.list = () => [{ id: 'old', url: 'https://github.com/Acme/Game', status: 'fertig' }];
  store.get = () => ({
    id: 'old',
    commit: 'same',
    trial: { code: 3, log: 'ImportError while loading conftest' },
  });
  await run({ plan: async () => ({ ...selected, isolate: true }) });
  assert.equal(job.automation.previous.runId, 'old');
  assert.equal(job.automation.attempts[0].isolate, true);
});
test('No retries on genuine failures or unchanged plans, and no third try', async () => {
  for (const [result, change, expected] of [
    [{ state: 'fehlgeschlagen', code: 1, log: 'ImportError' }, true, 1],
    [blocked, false, 1],
    [blocked, true, 2],
  ]) {
    const { run } = fixture();
    let calls = 0;
    await run({
      execute: async () => {
        calls++;
        return result;
      },
      plan: async () => ({ ...selected, importPaths: calls && change ? ['src'] : [] }),
    });
    assert.equal(calls, expected);
  }
});
test('A planner outage still runs the standard recipe without inventing a project', async () => {
  const { job, run } = fixture();
  assert.equal(
    (
      await run({
        plan: async () => {
          throw Error('CLI unavailable');
        },
      })
    ).state,
    'bestanden',
  );
  assert.equal(job.automation.warning, 'CLI unavailable');
  assert.deepEqual(job.profile.projects, []);
});
test('npm peer retry requires a real installation conflict and an approved repair plan', async () => {
  for (const code of [78, 1]) {
    const { job, source, run } = fixture();
    job.projectsPinned = true;
    source.files = new Map([['package.json', {}]]);
    source.evidence.docs['package.json'] = '{"scripts":{"test":"node --test"}}';
    let calls = 0;
    await run({
      plan: async () => ({ retry: true, reason: 'Use locked peers' }),
      execute: async (...args) => {
        calls++;
        return args.at(-1)?.legacyPeers ? passed : { code, state: 'ungeprüft', log: 'npm ERESOLVE' };
      },
    });
    assert.equal(calls, code === 78 ? 2 : 1);
  }
});
test('Wheel staging has no checkout and removes the temporary volume even when setup fails', async () => {
  for (const failFetch of [true, false]) {
    const calls = [];
    const docker = async (_, args) => {
      calls.push(args);
      return { code: args.includes('run') && failFetch ? 1 : 0, stderr: 'failed' };
    };
    await assert.rejects(
      withWheels(
        ['wheel'],
        async () => {
          throw Error('installation');
        },
        docker,
      ),
      failFetch ? /preparation/ : /installation/,
    );
    const [, resolve, clean] = calls;
    assert.ok(resolve.some((x) => x.includes('--only-binary=:all:')));
    assert.ok(!resolve.some((x) => x.includes('type=bind') || x.includes('source.tar.gz')));
    assert.deepEqual(clean.slice(-3), ['volume', 'rm', calls[0].at(-1)]);
  }
});
