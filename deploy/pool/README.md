# Public pool operations

[Public site](https://isitworth2use.moinsen.dev/) · [Public results](https://isitworth2use.moinsen.dev/v1/repos) · [Connect a workbench](../../README.md#connect-several-workbenches)

## Deployment boundary

The dedicated Docker Compose project on `moinsen-web` uses a private bridge, no published ports and a persistent SQLite volume. The runtime has four pool modules, the public assets, a verified installer distribution and Zod. The installer package is distributed as bytes and never executed by the pool. The lab, AI providers, Docker socket, GitHub credentials and personal databases have no role on this host. The server verifies visibility and commits with unauthenticated GitHub requests. High usage can exhaust that quota. Check public visibility again before diagnosing missing results as lost data.

Only the tunnel container mounts the single tunnel credential, read-only, under the UID that owns the file. The account certificate remains outside both containers. [Cloudflare Tunnel ingress](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/configuration-file/) accepts this hostname only, with a final 404 rule. A proxied CNAME points to the named tunnel in `tunnel.yml`. Never route the workbench port through it.

Cloudflare redirects HTTP to HTTPS. The [bot challenge exception](https://developers.cloudflare.com/waf/custom-rules/skip/api-examples/) skips only the Super Bot Fight Mode phase for this exact host and the following requests:

- GET or HEAD on `/`, `/pool.js`, `/community-list.js`, `/community-checks.js`, `/community.css`, `/home.css`, `/style.css`, `/v1/repos`, `/install`, `/install.js`, `/install.sh` and the current versioned archive under `/downloads/`.
- POST on `/v1/results` with `Content-Type: application/json`.

Keep the managed firewall, rate limiting and all other hosts unchanged. Update the path list together with new assets. The origin uses [no-transform](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) and a same-origin content security policy. The tunnel-only mode trusts Cloudflare's connection headers because the origin is isolated. It allows 120 reads and six submissions per IP per minute. IP counters are held in memory for at most a minute. Submissions are size-limited, signed and schema-checked. Only the container loopback address can run the database health check.

## Build the public installer

Use `npm ci` in the repository checkout. The [esbuild bundle](https://esbuild.github.io/api/#bundle) has explicit entry points for the browser, workbench, MCP and Docker setup. The builder copies named helpers and third-party licenses, checks the output for private paths and credentials, normalizes archive metadata and generates the installer with the archive hash. Only `dist/workbench/install.sh`, the named archive and `release.json` are copied alongside the service. Only the script and archive are public downloads. The service validates both before listening. The checksums protect download integrity. They do not independently authenticate the HTTPS origin.

For a new release, bump the package version and update the exact filename in `files.txt` and the host-specific Cloudflare GET/HEAD allowlist. Check the fallback [Node.js release checksums](https://nodejs.org/dist/v22.23.5/SHASUMS256.txt) when changing its version. Rebuild and compare hashes on the same release machine. Review `tar -tzvf dist/workbench/isitworth2use-<version>.tar.gz` before deploying. Never upload an entire working directory. Reinstalling a previously built release must leave the database intact.

`npm run test:installer` builds the package and exercises it with a temporary home, a local download fixture, a real MCP client and Chrome. After deployment, run `node checks/installer.js --live` against the real public downloads. It checks hashes against the local build before executing the script, verifies the live pool, enables sharing only in a temporary lab and starts no trials.

## Update the existing service

From the repository root on the operator's Mac, run the tests and review the file list before transfer. Use the same Compose project and volume. Never copy a lab, checkout, credential, or local environment file. On a replacement host first verify the Docker subnet in `compose.yaml` is free and the matching tunnel identity is installed.

```sh
npm test && npm run test:ui && npm run test:installer
COPYFILE_DISABLE=1 tar --no-xattrs -cf - -T deploy/pool/files.txt | ssh moinsen-web 'cd ~/isitworth2use && tar -xf -'
ssh moinsen-web 'set -eu
  cd ~/isitworth2use/deploy/pool
  printf "ORIGIN_UID=%s\nORIGIN_GID=%s\n" "$(id -u)" "$(id -g)" > .env
  cloudflared tunnel --config "$PWD/tunnel.yml" ingress validate
  docker compose config --quiet
  docker compose up -d --build --wait --wait-timeout 60
  docker compose ps'
curl -fsS https://isitworth2use.moinsen.dev/v1/repos
node checks/installer.js --live
```

Check the site and search from a second machine. A missing signature must return 400, an ordinary browser POST with Origin must return 403, and private routes must have no successful response. For a live contribution use a fresh consenting workbench with a real public trial. Match the receipt, the public counts and the rows in the container. Never seed the public pool with simulated results.

For rollback, redeploy the previous verified revision with the same volume. For emergency isolation stop only this project's tunnel using `docker compose stop tunnel` in the remote deployment directory. Keep the DNS record reserved and the database intact. Avoid `down -v`.
