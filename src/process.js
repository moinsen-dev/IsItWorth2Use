import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';

/** Run a fixed executable without a shell. Keep a bounded tail, including on failure. */
export function run(
  command,
  args,
  { cwd, env, input, inputFile, onStdout, onStderr, signal, timeout = 120_000, limit = 14_000 } = {},
) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(command, args, { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '',
      stderr = '',
      timedOut = false,
      truncated = false;
    function append(before, chunk) {
      const both = before + chunk;
      if (both.length > limit) truncated = true;
      return both.slice(-limit);
    }
    child.stdout.setEncoding('utf8').on('data', (data) => {
      stdout = append(stdout, data);
      onStdout?.(stdout);
    });
    child.stderr.setEncoding('utf8').on('data', (data) => {
      stderr = append(stderr, data);
      onStderr?.(stderr);
    });
    function stop() {
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {}
      }
    }
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeout);
    child.once('error', (error) => {
      stderr = error.message;
    });
    const stream = inputFile ? createReadStream(inputFile) : null;
    child.stdin.on('error', () => {}); // The process may exit before reading the entire input.
    if (stream)
      stream
        .on('error', (error) => {
          stderr = error.message;
          stop();
        })
        .pipe(child.stdin);
    else child.stdin.end(input);
    child.once('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      signal?.removeEventListener('abort', stop);
      stream?.destroy();
      resolve({ code, stdout, stderr, timedOut, truncated, ms: Date.now() - start });
    });
  });
}
