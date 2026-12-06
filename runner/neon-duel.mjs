// Preload only for the isolated two-seat comparison. Leave the checkout, normal room
// and City League untouched. Never apply an old transformation to a changed engine.
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';

const engine = new URL('./src/engine/dominion-match.js', import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (url !== engine) return loaded;
    const source = Buffer.from(loaded.source).toString();
    if (
      createHash('sha256').update(source).digest('hex') !==
      '7ee6d444aa46893e54f81cee0e930ee4e2aae7359acb21e482583979d739cdc7'
    )
      throw new Error('This Dominion engine has not been checked for the two-seat comparison.');
    console.log('Lab comparison: limit the four Dominion profiles to the two human slots in memory.');
    return {
      ...loaded,
      source: source.replace(
        'const profiles = roster.map(',
        'const profiles = roster.slice(0, requiredHumans).map(',
      ),
    };
  },
});
