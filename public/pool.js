import { communityList } from './community-list.js';

void communityList(document.querySelector('#public-list'), async (params) => {
  const result = await fetch('/v1/repos?' + params);
  if (!result.ok) throw new Error();
  return result.json();
});
