const external = /(^|\/)(vendor|node_modules|dist|target|build\/generated|third_party)\//;
export const isTest = (path) =>
  !external.test(path) &&
  /\.(?:go|py|rs|[cm]?[jt]sx?|java|kt|cs|rb|php|swift|cpp|c)$/i.test(path) &&
  /(?:_test\.go$|(?:^|\/)(?:test_|tests?\/|__tests__\/)|[._](?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)tests?\.rs$)/i.test(
    path,
  );
export async function inspectEngineering(files, read) {
  const paths = [...files.keys()].filter((p) => !external.test(p));
  const tests = paths.filter(isTest);
  const matching = (pattern) => paths.filter((p) => pattern.test(p)).slice(0, 12);
  const configs = matching(/(?:^|\/)(?:docker-compose[^/]*\.ya?ml|compose\.ya?ml|Dockerfile)$/i);
  const checks = [
      ['privileged', /^\s*privileged:\s*true\b/i],
      ['host-network', /^\s*network_mode:\s*["']?host\b/i],
      ['docker-socket', /\/var\/run\/docker\.sock/],
      ['published-port', /^\s*-\s*["']?\d+:\d+(?:\/tcp|\/udp)?["']?\s*(?:#.*)?$/],
    ],
    findings = [];
  for (const path of configs) {
    const value = await read(path);
    if (value == null) continue;
    const lines = value.split('\n');
    for (const [kind, pattern] of checks) {
      const offset = lines.findIndex((line) => pattern.test(line));
      if (offset >= 0) findings.push({ kind, path, line: offset + 1 });
    }
  }
  const packages = new Map();
  function add(name, version, ecosystem, path) {
    if (name && name.length <= 240 && /^[\w@./+-]+$/.test(name) && /^v?\d[\w.+-]{0,100}$/.test(version))
      packages.set(ecosystem + ' ' + name + ' ' + version, { name, version, ecosystem, path });
  }
  if (files.has('vendor/modules.txt')) {
    for (const match of ((await read('vendor/modules.txt')) || '').matchAll(/^# ([\w./-]+) (v\S+)$/gm))
      add(match[1], match[2], 'Go', 'vendor/modules.txt');
  } else if (files.has('go.mod')) {
    for (const match of ((await read('go.mod')) || '').matchAll(
      /^\s*(?:require\s+)?([\w./-]+) (v[\w.+-]+)/gm,
    ))
      add(match[1], match[2], 'Go', 'go.mod');
  }
  if (files.has('package-lock.json')) {
    try {
      const lock = JSON.parse(await read('package-lock.json'));
      for (const [path, pkg] of Object.entries(lock.packages || {}))
        if (path.includes('node_modules/'))
          add(pkg.name || path.split('node_modules/').pop(), pkg.version, 'npm', 'package-lock.json');
    } catch {}
  }
  if (files.has('requirements.txt'))
    for (const m of ((await read('requirements.txt')) || '').matchAll(/^([\w.-]+)==([\w.+-]+)/gm))
      add(m[1], m[2], 'PyPI', 'requirements.txt');
  if (files.has('Cargo.lock'))
    for (const m of ((await read('Cargo.lock')) || '').matchAll(
      /\[\[package\]\]\s+name = "([^"]+)"\s+version = "([^"]+)"\s+source = "registry\+https:\/\/github.com\/rust-lang\/crates.io-index"/g,
    ))
      add(m[1], m[2], 'crates.io', 'Cargo.lock');
  return {
    testFiles: tests.length,
    testExamples: tests.slice(0, 6),
    ci: matching(/^\.github\/workflows\/[^/]+\.ya?ml$/),
    lint: matching(/(?:^|\/)(?:\.golangci[^/]*|eslint\.config\.[^/]+|ruff\.toml|clippy\.toml)$/),
    examples: matching(/(?:^|\/)(?:examples?|demos?|samples?|sample_[^/]+)\/[^/]+$/i),
    policies: matching(/(?:^|\/)SECURITY(?:\.md)?$/i),
    configs,
    findings,
    packages: [...packages.values()],
  };
}
export async function dependencyAudit(packages, send = fetch) {
  const sample = packages.slice(0, 100),
    summary = {
      total: packages.length,
      checked: 0,
      findings: [],
      manifests: [...new Set(packages.map((p) => p.path))],
    };
  if (!sample.length) return { ...summary, status: 'no-versions' };
  try {
    const response = await send('https://api.osv.dev/v1/querybatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queries: sample.map(({ name, version, ecosystem }) => ({
          package: { name, ecosystem },
          version: ecosystem === 'Go' ? version.replace(/^v/, '') : version,
        })),
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
    const { results } = await response.json();
    if (
      !Array.isArray(results) ||
      results.length !== sample.length ||
      results.some((r) => !r || (r.vulns !== undefined && !Array.isArray(r.vulns)))
    )
      throw Error('Unvollständige OSV-Antwort');
    const findings = results.flatMap((r, i) =>
      (r.vulns || []).map((v) => ({ name: sample[i].name, version: sample[i].version, id: v.id })),
    );
    return { ...summary, status: 'checked', checked: sample.length, findings };
  } catch {
    return { ...summary, status: 'unavailable' };
  }
}
