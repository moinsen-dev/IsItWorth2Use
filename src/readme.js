// Select attributed excerpts from the pinned README. Never interpret HTML, run
// installation commands, or treat a repository's claims as local test results.
export const readmeFormat = 2;

function plain(text) {
  return text
    .replace(/!\[[^\]]*]\([^)]*\)|<[^>]+>/g, ' ')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/[*`]|~~|^\s*[-+>]\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function excerpt(text, max = 190) {
  const sentence = text.match(/^.{32,180}?[.!?](?=\s|$)/)?.[0];
  if (sentence) return sentence;
  if (text.length <= max) return text;
  const start = text.slice(0, max);
  return start.slice(0, Math.max(start.lastIndexOf(' '), max - 24)) + '…';
}

// Recognize installation steps in documentation. They are never executed.
const installLine = /^(?:(?:sudo|python3? -m|corepack) )?(?:(?:brew|cargo|pip3?|pipx|uv tool|go|npm|pnpm|yarn|bun|gem|apt(?:-get)?|winget|scoop|conda) (?:install|add|i)\b|npm ci\b|docker(?:-| )compose (?:up|build)\b|docker (?:run|pull)\b|make install\b|\.\/(?:install|setup)\b)/i;
const setupHeading = /\b(?:installation|install(?:ing)?|set[ -]?up|quick[ -]?start|getting started|deployment)\b/i;

function installSteps(lines) {
  const first = lines.findIndex(command => installLine.test(command));
  if (first < 0) return;
  let end = first + 1;
  while (end < lines.length && (installLine.test(lines[end]) || /^(?:(?:npm run|pnpm|yarn|cargo) build|make(?: |$)|cmake |\.\/configure\b)/.test(lines[end]))) end++;
  const commands = lines.slice(0, end);
  if (!commands.some(s => /[\\|&]$|^(?:if |for |while |case |export .*[$(])/.test(s))) return commands;
}

function installation(text) {
  const headings = [];
  let fence, route, prose;
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    const marker = /^(`{3,}|~{3,})([\w+-]*)\s*$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence.marker[0] && marker[1].length >= fence.marker.length && !marker[2]) {
        fence = null;
      } else if (fence.shell && route) {
        const command = line.replace(/^\$\s+/, '');
        if (command && !command.startsWith('#')) {
          if (route.lines.length < 16 && command.length <= 420) route.lines.push(command);
          else route.overflow = true;
        }
      }
      if (!fence && route) {
        const commands = !route.overflow && installSteps(route.lines);
        if (commands) return { heading: route.heading, commands, line: route.line };
        route = null;
      }
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)/.exec(line);
    if (heading) {
      headings.length = heading[1].length - 1;
      headings.push(plain(heading[2]));
      continue;
    }
    const setupIndex = headings.findIndex(h => h && setupHeading.test(h));
    const setup = setupIndex >= 0 && !headings.some(h => /\b(?:uninstall|contributing|testing|troubleshooting)\b/i.test(h));
    const section = headings.slice(setupIndex).filter(Boolean).join(' / ');
    if (marker) {
      fence = { marker: marker[1], shell: /^(?:|sh|shell|bash|zsh|console|powershell|ps1)$/i.test(marker[2]) };
      route = setup ? { heading: section, lines: [], line: index + 1 } : null;
    } else if (setup && line.length <= 420) {
      const inline = line.match(/`([^`]+)`/)?.[1] || line;
      if (installLine.test(inline)) return { heading: section, commands: [inline], line: index + 1 };
      if (!prose && /^(?:[-*]\s+|\d+\.\s+)?(?:download|install|open|extract|unpack|copy|enable|follow|use)\b/i.test(line))
        prose = { heading: section, instruction: plain(line), line: index + 1 };
    }
  }
  return prose;
}

export function readmeFacts(text) {
  const sections = [];
  let heading = '',
    fence = '',
    paragraph;
  const setup = new Set();
  for (const line of text
    .slice(0, 150000)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .split(/\r?\n/)) {
    if (line.length > 3000) {
      paragraph = null;
      continue;
    }
    if (!line.trim()) {
      paragraph = null;
      continue;
    }
    const marker = line.trimStart().match(/^(```|~~~)/)?.[1];
    if (marker) {
      paragraph = null;
      if (!fence || marker === fence) fence = fence ? '' : marker;
      continue;
    }
    if (
      /install|setup|quick ?start|getting started|requirements|deployment|^docker/i.test(heading) &&
      !/^#/.test(line)
    ) {
      for (const [pattern, label] of [
        [/\bdocker[ -]compose\b/i, 'Docker Compose'],
        [/\bdocker run\b/i, 'Docker'],
        [/\bnpm (?:i|install)\b/, 'npm'],
        [/\bpip3? install\b/, 'pip'],
        [/\b(?:a |the )?(?:vm|virtual machine)\b/i, 'a virtual machine'],
        [/\bbrew install\b/, 'Homebrew'],
      ]) {
        if (pattern.test(line)) setup.add(label);
      }
    }
    if (fence) continue;
    if (/^#{1,6}\s/.test(line)) {
      paragraph = null;
      heading = plain(line.replace(/^#+\s+/, ''));
      continue;
    }
    if (/^\s*\|/.test(line) && /\bfeatures\b/i.test(heading)) {
      const feature = plain(line.split('|')[1]);
      if (feature && !/^(?:features?|[-: ]+)$/i.test(feature))
        sections.push({ heading, body: feature, list: true });
    }
    if (/^\s*(?:\||!\[|<img|<svg|https?:|---|\[!|©)/i.test(line)) {
      paragraph = null;
      continue;
    }
    const body = plain(line);
    if (!body || /^(?:https?:|#|[\W\d]+$)|shields\.io|badge|^table of contents/i.test(body)) continue;
    const list = /^\s*(?:[-*+]|\d+\.)\s/.test(line);
    if (!list && paragraph) {
      if (paragraph.body.length < 400) paragraph.body += ' ' + body;
    } else {
      paragraph = { heading, body, list };
      sections.push(paragraph);
    }
  }
  const prose = sections.filter(
    (s) => !s.list && s.body.length >= 30 && !/^\[|^\w+\s*=\s*https/.test(s.body),
  );
  const pick = (re) => prose.find((s) => re.test(s.heading));
  const intro =
    prose.find((s) => /^(?:what is|overview|introduction|about\b)/i.test(s.heading)) ||
    prose.find((s) => /\b(?:is an?|provides|lets you|helps you|allows you)\b/i.test(s.body));
  const tagline = prose.find((s) => !s.heading &&
    /^(?:run|build|create|manage|record|share|track|search|compare|convert|automate)\b/i.test(s.body));
  const purpose = sections.find((s) =>
    /^(?:why\b(?! (?:is|does|are|do)\b)|motivation\b|(?:the )?problem\b|use cases?\b|purpose\b|the idea\b)/i.test(s.heading)
    && s.body.length >= 30);
  const audience =
    pick(/who (?:is .*for|should use)|audience|who .*for/i) ||
    prose.find((s) =>
      /\b(?:(?:built|designed|intended|ideal|made) for|used by) (?:[\w-]+ ){0,3}(?:developers|teams|creators|users|engineers|designers|artists|people|companies|students|researchers|businesses|studios|software development)\b/i.test(
        s.body,
      ),
    );
  const features = sections
    .filter((s) => s.list && /\b(?:features|capabilities)\b/i.test(s.heading))
    .map((s) => s.body.split(/\s+[-–—]\s+|:\s+/)[0])
    .filter((label) => label.length >= 3 && label.length <= 38)
    .slice(0, 7);
  const mechanism = sections.find((s) => /^(?:how it works\b|how does (?:it|this|[\w-]+) (?:work|run)\b)/i.test(s.heading) && s.body.length >= 30);
  const toolName = intro?.body.match(/^([\w.-]+) is (?:a|an)\b/i)?.[1]?.toLowerCase();
  const explanation = toolName && mechanism?.body.split(/(?<=[.!?])\s+/).find(
    (sentence) => sentence.toLowerCase().includes(toolName) && sentence.length >= 30 && sentence.length <= 180,
  );
  const usage = prose.find(
    (s) =>
      /^\W*(?:getting started|quick ?start|installation|setup|usage|requirements|deployment)\b/i.test(
        s.heading,
      ) &&
      !/^(?:see |read |visit |watch |click |please |follow |check |here |for more|the following|more |note|warning)/i.test(
        s.body,
      ),
  );
  const cost = pick(/\b(?:pricing|costs?|fees)\b|^is (?:it|this|[\w-]+) free\b/i);
  const facts = Object.fromEntries(
    Object.entries({
      intro: intro?.body,
      purpose: (!purpose?.list && purpose?.body) || tagline?.body || purpose?.body ||
        (features.length ? 'Features include ' + features.join(', ') + '.' : null),
      audience: audience?.body,
      usage: explanation || mechanism?.body || (setup.size ? 'Setup mentions ' + [...setup].join(', ') + '.' : usage?.body),
      cost: cost?.body.replace(/^Yes[.!]\s+/i, ''),
    })
      .filter(([, value]) => value)
      .map(([k, v]) => [k, excerpt(v)]),
  );
  const install = installation(text.slice(0, 150000).replace(/<!--[\s\S]*?(?:-->|$)/g, m => m.replace(/[^\n]/g, ' ')));
  if (install) facts.installation = install;
  return facts;
}

export async function readmeAt(get, path, head) {
  try {
    const { data } = await get(path + '/readme?ref=' + head);
    if (
      data.encoding !== 'base64' ||
      typeof data.content !== 'string' ||
      !data.path ||
      data.content.length > 1500000 ||
      data.path.split('/').some((p) => !p || p === '.' || p === '..')
    )
      return null;
    const text = Buffer.from(data.content, 'base64').toString('utf8');
    return { path: data.path, ...readmeFacts(text) };
  } catch {
    // A missing README must not prevent the existing release and commit comparison.
    return null;
  }
}
