const { existsSync } = require('node:fs');
const { join } = require('node:path');
const authorized = () => existsSync(join(process.env.LAB_HOME, 'test-auth'));
const args = process.argv.slice(2);
if (args.slice(0, 3).join(' ') !== 'run werkzeuge --' || args[3] !== 'gh') process.exit(2);
if (args[4] === 'auth' && args[5] === 'login') {
  console.error('First copy your one-time code: A1BC-DEF2');
  setInterval(() => {
    if (authorized()) process.exit(0);
  }, 100);
} else if (!authorized()) {
  console.error('To get started with GitHub CLI, please run: gh auth login');
  process.exit(1);
} else if (args.includes('--input')) {
  const { query } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
  const repo = { databaseId: 3, isPrivate: false };
  if (query.includes('doc0:object')) {
    if (!query.includes('name:"season-service"')) process.exit(2);
    repo.databaseId = 4;
    repo.isPrivate = true;
    repo.createdAt = '2020-05-12T12:00:00Z';
    repo.defaultBranchRef = { target: { oid: 'c'.repeat(40) } };
    repo.doc0 = { text: '## Purpose\nCompare season standings across private game servers.' };
  } else if (!query.includes('name:"camera"')) process.exit(2);
  else if (query.includes('defaultBranchRef')) {
    repo.defaultBranchRef = {
      target: {
        oid: 'a'.repeat(40),
        tree: {
          entries: [
            { name: 'README.md', type: 'blob' },
            { name: 'src', type: 'tree' },
          ],
        },
      },
    };
  } else if (query.includes('d0:object')) {
    repo.d0 = { entries: [{ name: 'arena.go', type: 'blob' }] };
  } else {
    repo.f0 = { text: 'Multiplayer game with realtime leaderboards and seasonal rooms.' };
    repo.f1 = { text: 'func renderLeaderboard() {}' };
  }
  console.log(
    JSON.stringify({
      data: {
        viewer: { login: 'sample', databaseId: 12 },
        r0: repo,
        rateLimit: { limit: 5000, remaining: 4921 },
      },
    }),
  );
} else {
  const names = ['heroiclabs/nakama', 'example/game-engine', 'example/camera', 'studio/season-service'];
  const edges = names.map((nameWithOwner, i) => ({
    starredAt: new Date(Date.UTC(2026, 11, 3 - i)).toISOString(),
    node: {
      nameWithOwner,
      databaseId: i + 1,
      isPrivate: i === 3,
      isArchived: i === 2,
      description:
        i === 2
          ? 'Desktop camera exerciser.'
          : 'Multiplayer game backend with seasonal leaderboards and realtime rooms.',
      primaryLanguage: { name: 'Go' },
      stargazerCount: 100 - i,
      repositoryTopics: { nodes: [{ topic: { name: i === 2 ? 'image' : 'multiplayer' } }] },
    },
  }));
  const data = {
    viewer: {
      login: 'sample',
      databaseId: 12,
      starredRepositories: {
        edges,
        totalCount: edges.length,
        pageInfo: { hasNextPage: false },
      },
    },
    rateLimit: { limit: 5000, remaining: 4921 },
  };
  console.log(JSON.stringify(args.includes('--slurp') ? [{ data }] : { data }));
}
