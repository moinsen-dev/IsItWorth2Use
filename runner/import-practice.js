import { resolve } from 'node:path';
import { openStore } from '../src/store.js';

const [directory, flag, ...extra] = process.argv.slice(2);
if (!directory || (flag && flag !== '--apply') || extra.length)
  throw new Error('Usage: npm run import:practice -- <evidence-directory> [--apply]');
const store = openStore(resolve(process.env.LAB_HOME || '.labor'));
try {
  console.log(JSON.stringify(store.importPractice(directory, { apply: flag === '--apply' }), null, 2));
} finally {
  store.close();
}
