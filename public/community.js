import { api, esc } from './common.js';
import { prepareTrial } from './shell.js';
import { communityList } from './community-list.js';
import { checkNames } from './community-checks.js';

export function sharingSettings(root, state) {
  function draw() {
    const { enabled, pending, shared, origin, local } = state;
    root.innerHTML = `<div class="pool-top"><div><h2>Community sharing</h2>
      <p class="pool-destination"><strong>${local ? 'Local pool' : 'Shared pool'}</strong> · <a href="${esc(origin)}" target="_blank" rel="noreferrer">${esc(origin)} ↗</a></p></div>
      <span class="pool-result ${enabled ? '' : 'blocked'}">${enabled ? 'Automatic sharing on' : 'Read only'}</span></div>
      <div class="pool-boundary"><div><h3>Shared after a new public trial</h3>
        <p>Repository, revision, test date and standard checks with their outcomes. A separate signing key per repository lets the pool count repeat checks once.</p></div>
        <div><h3>Kept out of the pool</h3><p>Your stars, private repositories, projects, scores, decisions, code, logs, prompts and credentials.</p></div></div>
      <p class="hint">${local ? 'This pool runs on this computer. ' : 'Anyone with access to this pool can read its results. '}Earlier reports stay local. Turning sharing off cancels queued uploads. Results already received stay in the pool.</p>
      <details><summary>How to connect another lab</summary>
      <p>Each person can <a href="https://isitworth2use.moinsen.dev/install" target="_blank" rel="noreferrer">install their own workbench ↗</a>. ${local ? 'This address is only available on your computer. Use <code>npm start</code> without a custom COMMUNITY_URL to join the public pool.' : 'To connect another workbench to this destination, start it with <code>COMMUNITY_URL=' + esc(origin) + ' ~/.local/bin/isitworth2use</code>.'} Check the address in Settings before enabling sharing. Keep the workbench on your own computer.</p></details>
      <div class="pool-actions"><button type="button" class="${enabled ? 'subtle' : ''}" data-mode>${enabled ? 'Turn off sharing' : 'Enable automatic sharing'}</button>
      ${pending ? '<button type="button" data-retry class="subtle">Retry pending uploads</button>' : ''}
      <a href="#community">Open community pool →</a>
      <small role="status">${shared} shared · ${pending} pending</small></div>`;
    root.querySelector('[data-mode]').onclick = async (event) => {
      event.currentTarget.disabled = true;
      try {
        state = await api('/api/community', 'PUT', { enabled: !enabled, origin });
        draw();
        root.querySelector('[data-mode]').focus({ preventScroll: true });
      } catch (error) {
        root.querySelector('[role=status]').textContent = error.message;
        root.querySelector('[data-mode]').disabled = false;
      }
    };
    const retry = root.querySelector('[data-retry]');
    if (retry)
      retry.onclick = async () => {
        retry.disabled = true;
        try {
          await api('/api/community/retry', 'POST', {});
          root.querySelector('[role=status]').textContent = 'Retrying…';
          for (let i = 0; i < 12 && root.isConnected; i++) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            state = await api('/api/community');
            if (!state.pending || !state.enabled) break;
          }
          draw();
        } catch (error) {
          root.querySelector('[role=status]').textContent = error.message;
          retry.disabled = false;
        }
      };
  }
  draw();
}

export async function communityView(main, space, current) {
  const status = await api('/api/community');
  if (!current()) return;
  main.innerHTML = `<div class="pool-top pool-heading"><h1>Community pool</h1>
    <a class="textlink" href="#profil/sharing">${status.enabled ? 'Automatic sharing on' : 'Read only'} · Settings →</a></div>
    <p class="lede">See what worked for other labs before trying a repository in your own project.</p>
    <div class="pool-scope"><span><strong>${status.local ? 'Local pool' : 'Shared pool'}</strong> · <a href="${esc(status.origin)}" target="_blank" rel="noreferrer">Public view ↗</a></span>
    <span>${status.shared} shared by this lab${status.pending ? ' · ' + status.pending + ' pending' : ''}</span></div>
    <section id="public-list" aria-label="Community results"></section>
    <details class="pool-about"><summary>How are results counted?</summary>
      <p>Each installation contributes its latest result per revision, test version and release. Different installations can belong to the same person. A blocked setup leaves the test open. Results are self-reported and never change your score.</p>
      <p>Search terms go to the pool. Your star list, projects and decisions stay in this workspace.</p></details>`;
  const known = new Map(space.repositories.map((r) => [r.url.toLowerCase(), r]));
  return communityList(
    main.querySelector('#public-list'),
    (params) => api('/api/community/repos?' + params),
    (root, name) => {
      const url = 'https://github.com/' + name;
      const saved = known.get(url.toLowerCase());
      if (saved) {
        const link = document.createElement('a');
        link.className = 'textlink';
        link.href = '#repo/' + saved.id;
        link.textContent = saved.archived ? 'Review archive decision →' : 'View in my workbench →';
        root.append(link);
      } else {
        const button = document.createElement('button');
        button.textContent = 'Set up my trial';
        button.onclick = () => prepareTrial({ url });
        root.append(button);
      }
    },
  );
}

export function sharingReceipt(receipt) {
  if (!receipt) return '';
  const { state, data, reason, origin } = receipt;
  const title = {
    local: 'Kept local',
    unconfirmed: 'Delivery unconfirmed',
    shared: 'Shared',
    pending: 'Pending',
    running: 'Waiting for trial',
  }[state];
  return `<div class="pool-receipt"><b>Community pool</b><span>${title}</span> · <a href="#community">Open pool</a>
    ${reason ? '<small>' + esc(reason) + '</small>' : ''}
    ${
      data
        ? `<details><summary>${state === 'shared' ? 'What was shared?' : 'Prepared contribution'}</summary>
    <small>${esc(origin)} · ${esc(data.name)} · GitHub ID ${data.repoId} · ${esc(data.date)}</small>
    <code>${esc(data.revision)}</code>
    ${data.checks.length ? data.checks.map((c) => `<p>${esc(checkNames[c.test])} · v${c.version} · Linux container ${esc(c.release)} · <strong>${c.result}</strong></p>`).join('') : '<p>Repository only. No standard check.</p>'}
    <small>Signed for this repository · Contribution ${data.sequence}. No profile, score or log included.</small></details>`
        : ''
    }</div>`;
}
