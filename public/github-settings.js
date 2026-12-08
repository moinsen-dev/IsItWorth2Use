import { api, esc, when } from './common.js';
import { number } from './language.js';

export const starAccess = new BroadcastChannel('star-access');

export function githubSettings(root, initial, current) {
  let status = initial;
  let timer, attempt;
  function draw() {
    const { connected, login, privateCount, total, quota, synced } = status;
    root.innerHTML = `<div class="github-copy">
      <div class="github-title"><h2>GitHub</h2>
        <span class="github-state ${connected ? 'is-connected' : ''}">${connected ? 'Connected · @' + esc(login) : 'Public only'}</span></div>
      ${
        connected
          ? `<p><strong>${number(total)} stars</strong> including ${privateCount ? `<a href="#stars/private">${number(privateCount)} private</a>` : '0 private'} · Last sync ${esc(when(synced))}</p>
        ${quota ? `<p class="github-quota">${number(quota.remaining)} of ${number(quota.limit)} GitHub GraphQL points left at last check</p>` : ''}
        <small>Public trials, update checks and pre-share verification use your separate GitHub REST allowance. Each trial report shows the remaining requests. Private stars stay local and are excluded from trials. Disconnect removes them from the inbox immediately and leaves GitHub CLI signed in.</small>`
          : `<p>Connect your GitHub CLI account for higher trial limits and private star imports.</p>
        <small>Disconnected trials share the anonymous GitHub limit for your network. Connecting also checks README files, folders and selected code for unmatched stars. Matching stays local. Private stars are excluded from trials.</small>`
      }
      <div role="status" class="github-progress"></div><div role="alert" class="error">${esc(status.error)}</div>
      <div class="github-login"></div>
      </div><div class="github-actions">
        ${
          connected
            ? `<a class="textlink" href="#stars">Open star inbox →</a>
          ${status.error ? '<button data-gh="connect">Reconnect</button>' : ''}
          <button class="subtle" data-gh="disconnect">Disconnect</button>`
            : '<button data-gh="connect">Connect GitHub</button>'
        }
      </div>`;
    root.querySelectorAll('[data-gh]').forEach((b) => (b.onclick = () => update(b.dataset.gh)));
  }
  const message = (text) => (root.querySelector('[role=status]').textContent = text);
  const device = () => root.querySelector('.github-login');
  const busy = (value) => {
    for (const b of root.querySelectorAll('[data-gh]')) b.disabled = value;
  };
  function fail(error) {
    root.querySelector('.github-actions').hidden = false;
    message('');
    device().replaceChildren();
    root.querySelector('[role=alert]').textContent = error.message;
    if (error.message.includes('Install GitHub CLI'))
      device().innerHTML =
        '<a href="https://cli.github.com/" target="_blank" rel="noreferrer">Get GitHub CLI ↗</a>';
    busy(false);
  }
  async function authorize(action) {
    clearTimeout(timer);
    try {
      const result = await api('/api/github/login', 'POST', { action, attempt });
      attempt = result.attempt;
      if (!current()) {
        if (result.state === 'waiting') void authorize('cancel');
        return;
      }
      if (result.state === 'cancelled') return draw();
      if (result.state === 'failed')
        throw new Error('Sign-in expired or was declined. Connect again to retry.');
      if (result.state === 'ready') return update('connect');
      if (action === 'start') {
        root.querySelector('.github-actions').hidden = true;
        message('Waiting for GitHub CLI…');
        device().innerHTML = '<button class="subtle" data-cancel>Cancel sign-in</button>';
        device().querySelector('button').onclick = () => authorize('cancel');
      }
      if (result.code && !device().querySelector('code')) {
        message('Waiting for approval. Enter this one-time code on GitHub.');
        device().insertAdjacentHTML(
          'afterbegin',
          `<code>${esc(result.code)}</code>
          <button class="subtle" data-copy>Copy code</button><a class="action" href="https://github.com/login/device" target="_blank" rel="noreferrer">Continue on GitHub ↗</a>`,
        );
        device().querySelector('[data-copy]').onclick = async (event) => {
          const button = event.currentTarget;
          try {
            await navigator.clipboard.writeText(result.code);
            button.textContent = 'Copied';
          } catch {
            message('Select the code and copy it to GitHub to continue.');
          }
        };
      }
      timer = setTimeout(() => authorize(current() ? 'check' : 'cancel'), 2000);
    } catch (e) {
      if (current()) fail(e);
    }
  }
  async function update(action) {
    busy(true);
    root.querySelector('.github-actions').hidden = false;
    device().replaceChildren();
    root.querySelector('[role=alert]').textContent = '';
    message(
      action === 'connect'
        ? 'Importing stars from GitHub… Large collections can take a few minutes. You can leave Settings.'
        : 'Disconnecting…',
    );
    try {
      const next = await api('/api/github/' + action, 'POST', {});
      if (next.needsLogin) {
        if (!current()) return;
        root.querySelector('.github-actions').hidden = true;
        message('GitHub CLI needs a sign-in. Approve access on GitHub to continue.');
        device().innerHTML = '<button>Sign in on GitHub</button><button class="subtle">Cancel</button>';
        device().firstElementChild.onclick = () => {
          device().firstElementChild.disabled = true;
          void authorize('start');
        };
        device().lastElementChild.onclick = draw;
        return;
      }
      status = next;
      starAccess.postMessage('refresh');
      if (!current()) return;
      document.querySelector('[data-count="stars"]').textContent = number(next.total);
      draw();
      message(next.connected ? 'Star import complete.' : 'Disconnected. Only public stars remain.');
    } catch (e) {
      if (current()) fail(e);
    }
  }
  draw();
  if (initial.syncing) {
    busy(true);
    message('Syncing stars with GitHub… You can leave Settings.');
    const watch = async () => {
      if (!current()) return;
      try {
        status = await api('/api/stars/status');
        if (!current()) return;
        if (status.syncing) return setTimeout(watch, 2000);
        document.querySelector('[data-count="stars"]').textContent = number(status.total);
        draw();
      } catch (error) {
        if (current()) fail(error);
      }
    };
    setTimeout(watch, 1500);
  }
}
