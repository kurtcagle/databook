// Shared by the CLI tests: run the real command line, and stand in for a
// triplestore so that nothing here needs a network or a server.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/databook.js', import.meta.url));

export const TTL = '@prefix ex: <https://example.org/> .\nex:a ex:p "b" .';
export const FENCE = '```';

/** A scratch directory whose name has a space in it, as Pat's did (#6). */
export function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'databook test '));
  return {
    dir,
    path:  name => join(dir, name),
    write: (name, text) => { writeFileSync(join(dir, name), text); return join(dir, name); },
    read:  name => readFileSync(join(dir, name), 'utf8'),
  };
}

/** Run `databook ...args` and collect what it does. */
export function databook(args, { cwd, env = {} } = {}) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd,
      env: { ...process.env, DATABOOK_BLOCK_STYLE: '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

/** A server that records each request and answers with `reply(request)`. */
export async function fakeServer(reply = () => ({ body: TTL })) {
  const requests = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const request = { method: req.method, url: req.url, headers: req.headers, body };
      requests.push(request);
      const { status = 200, type = 'text/turtle', headers = {}, body: out = '' } = reply(request);
      res.writeHead(status, { 'Content-Type': type, ...headers });
      res.end(out);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return {
    requests,
    url: path => `http://127.0.0.1:${server.address().port}${path}`,
    close: () => new Promise(r => server.close(r)),
  };
}
