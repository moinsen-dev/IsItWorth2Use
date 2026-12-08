// Only the development checkout has the private match adapters and evidence importer.
export const practice = process.env.ISITWORTH2USE_BUILD === 'installer' ? null : await import('./practice-import.js');
