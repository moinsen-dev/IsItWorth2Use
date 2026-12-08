import { createPool } from './community-pool.js';

const port = Number(process.env.POOL_PORT || 4383);
const host = process.env.POOL_HOST || '127.0.0.1';
const { server } = createPool(process.env.POOL_HOME || '.community', {
  tunnelHost: process.env.POOL_TUNNEL_HOST,
  releaseDir: process.env.POOL_RELEASE_DIR,
});
server.listen(port, host, () => console.log('Community pool listening on ' + host + ':' + port));
process.once('SIGTERM', () => server.close());
