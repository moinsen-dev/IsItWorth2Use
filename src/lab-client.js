export function labOrigin() {
  const port = Number(process.env.LAB_PORT || 4382);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('LAB_PORT must be a port between 1 and 65535.');
  return 'http://127.0.0.1:' + port;
}

export async function lab(path, method = 'GET', payload) {
  try {
    const res = await fetch(labOrigin() + path, {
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
      data: { error: 'The local workbench did not respond. Run isitworth2use start in another terminal and check LAB_PORT.' },
    };
  }
}
