export function repoUrl(raw) {
  const match = /^(?:(?:https:\/\/)?github\.com\/)?([a-z\d][a-z\d-]{0,38})\/([\w.-]{1,100})\/?$/i.exec(
    String(raw).trim(),
  );
  const name = match?.[2].replace(/\.git$/i, '');
  if (!name || name === '.' || name === '..')
    throw new Error('Enter a GitHub repository URL or owner/repository.');
  return 'https://github.com/' + match[1] + '/' + name;
}
