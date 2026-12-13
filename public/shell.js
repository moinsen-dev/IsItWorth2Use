import { repoUrl } from './repository-url.js';
import { api, esc, when } from './common.js';
import { paused, decisionLabel, watches } from './need-options.js';
import { localStatus, tr } from './language.js';
import { finding } from './followup.js';
import { latestVM, reportFields, searchIndex, searchTerms, shortQuestion, vmFinding } from './trial-evidence.js';

const paths = {
  vm: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  community: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  stars: '<path d="m12 2 3 6.3 7 1-5 4.9 1.1 7-6.1-3.3-6.1 3.3 1.1-7-5-4.9 7-1Z"/>',
  repos: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M10 9v11"/>',
  trials: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  projekte: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  archiv: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  speicher:
    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7h1m-1 9h1"/>',
  profil:
    '<path d="M3 6h6m4 0h8M3 12h12m4 0h2M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
};
const sections = [
  [
    'Workspace',
    [
      ['repos', 'Workbench'],
      ['stars', 'Star inbox'],
      ['trials', 'Trial history'],
      ['projekte', 'Projects'],
    ],
  ],
  [
    'Discover',
    [['community', 'Community pool']],
  ],
  [
    'Manage',
    [
      ['archiv', 'Archive'],
      ['vm', 'VM lab'],
      ['speicher', 'Storage'],
      ['profil', 'Settings'],
    ],
  ],
];
const names = new Map(sections.flatMap(([, items]) => items.map(([route, name]) => [route, name])));
export const active = (run) => ['checkout', 'test', 'auswertung'].includes(run.status);
const nav = document.getElementById('app-navigation'),
  menu = document.querySelector('.mobile-menu');
const intake = document.getElementById('intake'),
  form = document.getElementById('quick-repo');
const projectPicker = document.getElementById('quick-project');
const firstProfile = document.getElementById('first-profile'),
  input = document.getElementById('quick-url');
const error = document.getElementById('entry-error'),
  context = document.getElementById('entry-context');
let space,
  profile,
  project,
  previousRoute,
  busy = false;
const newTrial = document.querySelector('.new-trial');
newTrial.onclick = () => {
  intake.hidden = !intake.hidden;
  newTrial.setAttribute('aria-expanded', String(!intake.hidden));
  if (!intake.hidden) input.focus();
};

nav.innerHTML = sections
  .map(
    ([title, items]) =>
      `<div class="rail-section"><span class="rail-group">${title}</span>${items.map(([route, name]) => `<a href="#${route}"><span class="rail-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[route]}</svg></span><span>${name}</span><small aria-hidden="true" data-count="${route}"></small></a>`).join('')}</div>`,
  )
  .join('');
function closeMenu() {
  menu.setAttribute('aria-expanded', 'false');
  nav.classList.remove('open');
}
menu.onclick = () => menu.setAttribute('aria-expanded', String(nav.classList.toggle('open')));
nav.addEventListener('click', (event) => {
  if (event.target.closest('a')) closeMenu();
});
menu.closest('aside').addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    closeMenu();
    menu.focus();
  }
});
document.querySelector('.skip-main').onclick = (event) => {
  event.preventDefault();
  document.getElementById('main').focus();
};

export function trialList(space) {
  return space.repositories
    .flatMap((repo) => repo.history.map((run, i) => ({ repo, run, number: repo.history.length - i })))
    .sort((a, b) => b.run.created.localeCompare(a.run.created));
}
export function updateShell(route, section, workspace, settings, system, id) {
  space = workspace;
  profile = settings;
  project = route === 'projekt' ? space.projects.find((p) => p.id === id) : null;
  const home = route === 'repos' || route === 'labor';
  const locationKey = route + '/' + (id || '');
  if (previousRoute !== locationKey) {
    intake.hidden = !home;
    newTrial.setAttribute('aria-expanded', String(home));
    previousRoute = locationKey;
  }
  intake.classList.toggle('compact', !home);
  intake.classList.toggle('populated', home && space.repositories.some((r) => !r.archived));
  projectPicker.hidden = !!project || !!profile || !space.projects.length;
  if (!projectPicker.hidden) {
    const previous = form.elements.projectId.value;
    form.elements.projectId.innerHTML = '<option value="">Linked projects or automatic selection</option>' +
      space.projects.map((p) => `<option value="${esc(p.id)}" ${p.id === previous ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  }
  newTrial.hidden = home || section === 'vm';
  for (const button of form.querySelectorAll('button')) button.disabled = busy;
  menu.textContent = ['archiv', 'speicher', 'profil'].includes(section)
    ? 'Menu · ' + names.get(section)
    : 'Menu';
  const title = names.get(section) || 'Workbench';
  const page =
    {
      vm: id ? 'VM trial report' : 'Local VM lab',
      'vm-new': 'Local VM lab',
      repo: 'Repository',
      probe: 'Trial report',
      beispiel: 'Example report',
      projekt: 'Project',
      verwerfen: 'Discard repository',
      aufraeumen: 'File preview',
      pruefdateien: 'Trial files',
    }[route] || title;
  document.getElementById('route-name').textContent = page;
  document.title = page + ' · IsItWorth2Use';
  const counts = {
    stars: (space.stars?.total || 0).toLocaleString('en'),
    repos: space.repositories.filter((r) => !r.archived).length,
    trials: (space.vmTrials?.length || 0) + space.repositories.reduce((n, r) => n + r.history.length, 0),
    projekte: space.projects.length,
    archiv: space.repositories.filter((r) => r.archived).length,
  };
  for (const link of nav.querySelectorAll('a')) {
    const target = link.hash.slice(1);
    if (target === section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    link.querySelector('small').textContent = counts[target] ?? '';
  }
  const activeRepo = space.repositories.find(r => r.history.some(active));
  const running = activeRepo?.history.find(active);
  const live = document.getElementById('running-link');
  live.hidden = !running || (route === 'probe' && running.id === id);
  if (running) {
    live.href = '#probe/' + running.id;
    live.textContent = (running.environmentState === 'waiting' ? 'Resume ' : 'Active trial · ') + activeRepo.url.split('/').pop() + ' →';
  }
  if (!profile && !form.elements.provider) {
    const providers = Object.entries(system.providers);
    const chosen = providers.find(([, p]) => p.installed)?.[0] || 'codex';
    firstProfile.innerHTML = `<label>Trial focus<input name="interests" maxlength="2000" value="Practical use, setup effort and project fit"></label><label>Assessment provider<select name="provider">${providers.map(([id, p]) => `<option value="${esc(id)}" ${id === chosen ? 'selected' : ''}>${esc(p.label)}${p.installed ? '' : ' · CLI unavailable'}</option>`).join('')}</select></label>`;
  }
  showPreviousDecision();
  context.textContent =
    (project ? 'For ' + project.name + ' · ' : '') +
    (profile
      ? 'Use case selection and assessment with ' +
        (system.providers[profile.provider]?.label || profile.provider) +
        (!project && !profile.includeKajuto && space.projects.some(p => p.kajutoPresent)
          ? ' · Uses linked projects or selects matches from Kajuto.'
          : ' · Saves the repository and its report.')
      : 'Your first trial saves these preferences. Save only adds the repository to your library.');
  if (space.sharing) context.textContent += ' · Standard checks are shared with ' +
    (space.sharing.local ? 'the local pool.' : space.sharing.origin + '.');
}
export function prepareTrial(repo) {
  if (busy) return;
  if (input.value !== repo.url) {
    form.elements.needText.value = '';
    form.elements.projectId.value = '';
  }
  input.value = repo.url;
  error.hidden = true;
  intake.hidden = false;
  newTrial.setAttribute('aria-expanded', 'true');
  showPreviousDecision();
  document.getElementById('quick-need').open = !profile && !paused(repo);
  intake.scrollIntoView({ block: 'start' });
  (!firstProfile.hidden ? form.elements.provider : document.getElementById('quick-run')).focus({ preventScroll: true });
}

function showPreviousDecision() {
  const match = document.getElementById('entry-match');
  let known;
  try {
    const url = repoUrl(input.value).toLowerCase();
    known = space?.repositories.find((r) => r.url.toLowerCase() === url);
  } catch {
    /* A partial URL is normal while typing. */
  }
  const review = paused(known);
  const running = known?.history.find(active);
  document.getElementById('quick-run').textContent = review ? 'Review decision →'
    : running ? 'View trial →' : 'Run trial →';
  document.getElementById('quick-need').hidden = review;
  form.querySelector('.save-only').hidden = review;
  form.querySelector('[value=vm]').hidden = review;
  firstProfile.hidden = !!profile || review;
  projectPicker.hidden = review || !!project || !!profile || !space?.projects.length;
  const vm = known && latestVM(known);
  const trial = known?.history.find(run => !run.example);
  match.hidden = !review && !vm && !trial;
  match.innerHTML = review
    ? `<strong>${esc(decisionLabel(known))}</strong> · ${esc(known.archived?.reason || known.need.note || watches[known.need.condition])}
      · ${esc(when(known.archived?.created || known.need.since))} · No automatic retest.`
    : vm ? `<a href="#vm/${esc(vm.id)}">${esc(vmFinding(vm))} · VM report →</a> ${esc(vm.measured)}`
    : trial ? `<a href="#probe/${esc(trial.id)}">${running ? 'View active trial' : 'Read previous report'} →</a>` : '';
}
export function bindIntake(say) {
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy || !space) return;
    const vm = event.submitter?.value === 'vm';
    const saveOnly = event.submitter?.value === 'save';
    error.hidden = true;
    try {
      const url = repoUrl(input.value);
      const known = space.repositories.find((r) => r.url.toLowerCase() === url.toLowerCase());
      if (paused(known)) {
        location.hash='repo/'+known.id;
        if (!newTrial.hidden) {
          intake.hidden = true;
          newTrial.setAttribute('aria-expanded', 'false');
        }
        input.value='';
        form.elements.needText.value = '';
        form.elements.projectId.value = '';
        showPreviousDecision();
        return;
      }
      if (!vm && !saveOnly && !profile && !form.elements.interests?.value.trim()) {
        form.elements.interests.focus();
        throw new Error('Enter a trial focus so the assessment can address your interests.');
      }
      busy = true;
      for (const b of form.querySelectorAll('button')) b.disabled = true;
      form.setAttribute('aria-busy', 'true');
      const current = known?.history.find(active);
      if (vm) {
        const repo = known || await api('/api/repositories', 'POST', { url });
        location.hash = 'vm-new/' + repo.id;
      } else if (saveOnly) {
        const repo = await api('/api/repositories', 'POST', { url, projectId: project?.id, needText:form.elements.needText.value.trim() });
        say(
          repo.archived
            ? 'Previously archived. Your decision is available below.'
            : known
              ? 'Repository already in your library.'
              : 'Repository saved to your library.',
        );
        location.hash = 'repo/' + repo.id;
      } else if (current) {
        location.hash = 'probe/' + current.id;
      } else {
        const initialProfile = profile
          ? undefined
          : { interests: form.elements.interests.value.trim(), provider: form.elements.provider.value };
        const run = await api('/api/runs', 'POST', { interactiveEnvironment: true,
          url,
          initialProfile,
          needText: form.elements.needText.value.trim(),
          projectIds: project ? [project.id] : !profile && form.elements.projectId.value ? [form.elements.projectId.value] : [],
        });
        location.hash = 'probe/' + run.id;
      }
      input.value = '';
      form.elements.needText.value = '';
      form.elements.projectId.value = '';
      document.getElementById('quick-need').open=false;
      showPreviousDecision();
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
    } finally {
      busy = false;
      form.removeAttribute('aria-busy');
      for (const b of form.querySelectorAll('button')) b.disabled = false;
    }
  };
  input.oninput = () => {
    error.hidden = true;
    showPreviousDecision();
  };
}
export function historyView(main, space) {
  const entries = [...trialList(space), ...(space.vmTrials || []).map(job => ({ vm: job }))]
    .sort((a, b) => (b.run || b.vm).created.localeCompare((a.run || a.vm).created));
  const row = ({ repo, run, number, vm }) => {
    if (vm) {
      const repository = vm.url.slice('https://github.com/'.length);
      const search = searchIndex([repository, 'VM trial', vm.phase, vmFinding(vm), ...reportFields(vm)]);
      const result = [shortQuestion(vm.question) || vm.use, vm.measured].filter(Boolean).join(' · ');
      const archived = space.repositories.find(r => r.id === vm.repoId)?.archived;
      return `<a href="#vm/${esc(vm.id)}" data-search="${esc(search)}"><div><small>${esc(repository)} · VM trial${archived ? ' · Archived' : ''}${vm.deleted ? ' · VM removed' : ''}</small><strong>${esc(vmFinding(vm))}</strong>${result ? `<span>${esc(result)}</span>` : ''}</div><div><small>${esc(when(vm.created))}</small>View report →</div></a>`;
    }
    const projects = [...new Set([run.followupProject, ...(run.assessedProjects || [])].filter(Boolean))];
    const project = projects.slice(0, 2).join(', ');
    const type = run.example ? 'Example' : run.parentId ? 'Follow-up' : 'Trial';
    const question = run.measurements?.[0]?.result || tr(run.followupQuestion);
    const repository = repo.url.slice('https://github.com/'.length);
    const verdict = finding(run);
    const findingText = run.collectionBlocked ? 'Tests blocked · Python imports'
      : verdict !== 'Open' ? verdict : run.test === 'ungeprüft' && !run.scenario
      ? 'No software test result' : 'Recommendation still open';
    const search = searchIndex([repository, findingText, ...projects, question, type, localStatus(run.status), ...reportFields(run)]);
    return `<a href="#probe/${esc(run.id)}" data-search="${esc(search)}"><div><small>${esc(repository)} · ${type} #${number}${project ? ' · ' + esc(project) : ''}${repo.archived ? ' · Archived' : ''}</small>
      <strong>${esc(findingText)}</strong>${question ? `<span>${esc(question)}</span>` : ''}</div>
      <div><small>${esc(when(run.created))}</small><span>${esc(localStatus(run.status))} →</span></div></a>`;
  };
  main.innerHTML = `<h1>Trial history</h1><p class="lede">Reports from your library and archive, newest first.</p>${entries.length ? `<label class="history-filter">Find a report<input type="search" placeholder="Repository, project or finding"></label><div class="history-list">${entries.map(row).join('')}</div><p id="no-reports" hidden>No matching reports.</p>` : '<p>Your first trial report will appear here.</p>'}`;
  const filter = main.querySelector('input');
  if (filter)
    filter.oninput = () => {
      const terms = searchTerms(filter.value);
      let shown = 0;
      for (const link of main.querySelectorAll('.history-list a')) {
        link.hidden = !terms.every((term) => link.dataset.search.includes(term));
        if (!link.hidden) shown++;
      }
      main.querySelector('#no-reports').hidden = shown > 0;
    };
}
