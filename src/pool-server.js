import { createPool } from './community-pool.js';

const port = Number(process.env.POOL_PORT || 4383);
const { server } = createPool(process.env.POOL_HOME || '.community');
server.listen(port, '127.0.0.1', () => console.log('Community pool running at http://127.0.0.1:' + port));
