import { communityList } from './community-list.js';

document.querySelector('#connect-command').textContent = 'COMMUNITY_URL=' + location.origin + ' ~/.local/bin/isitworth2use';

void communityList(document.querySelector('#public-list'), async (params) => {
  const result = await fetch('/v1/repos?' + params);
  if (!result.ok) throw new Error();
  return result.json();
});
