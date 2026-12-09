import { communityList } from './community-list.js';

document.querySelector('#connect-command').textContent = 'COMMUNITY_URL=' + location.origin + ' ~/.local/bin/isitworth2use';

const list = document.querySelector('#public-list');
void communityList(list, async (params) => {
  const result = await fetch('/v1/repos?' + params);
  if (!result.ok) throw new Error();
  return result.json();
});

const query = new URLSearchParams(location.search).get('q');
if (query) {
  const form = list.querySelector('form');
  form.elements.q.value = query.slice(0, form.elements.q.maxLength);
  form.requestSubmit();
}
