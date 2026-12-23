'use strict';
/*
 * AI 단톡방 — local group chat with Claude / Gemini / Muse, each via its CLI.
 *
 * Zero dependencies. Run:  node server.js   →  http://127.0.0.1:8787
 * Binds 127.0.0.1 by default. To reach it from a phone (LAN / Tailscale),
 * set HOST=0.0.0.0 and TOKEN=<long random string> — a token is required
 * whenever HOST is not loopback, because anyone who can reach /api/* can
 * spend the CLI accounts. Participants are configured in config.json
 * (override the file with CONFIG=/path/to/config.json).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT, 10) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = process.env.TOKEN || '';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
if (!LOOPBACK_HOSTS.has(HOST) && !TOKEN) {
  console.error(
    `HOST=${HOST} 로는 토큰 없이 시작할 수 없습니다.\n` +
      '이 페이지를 열 수 있는 누구나 CK의 CLI 계정(Claude/Gemini/Muse)을 쓸 수 있게 되므로,\n' +
      '이 컴퓨터 밖으로 노출할 때는 반드시 토큰을 정하세요.\n' +
      '예: HOST=0.0.0.0 TOKEN=<긴-랜덤-문자열> node server.js\n' +
      'Refusing to start: HOST is not loopback but TOKEN is empty.\n' +
      'Anyone who can reach this server could spend your CLI accounts.\n' +
      'Set a token, e.g. HOST=0.0.0.0 TOKEN=<long-random-string> node server.js'
  );
  process.exit(1);
}
const CONFIG_PATH = process.env.CONFIG
  ? path.resolve(process.env.CONFIG)
  : path.join(ROOT, 'config.json');

let config;
try {
  config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
} catch (e) {
  console.error(`Cannot read config at ${CONFIG_PATH}: ${e.message}`);
  process.exit(1);
}

const TIMEOUT_MS = (config.timeoutSeconds || 180) * 1000;
const SCRATCH_DIR = path.resolve(ROOT, config.scratchDir || './scratch');
fs.mkdirSync(SCRATCH_DIR, { recursive: true });

const MAX_TRANSCRIPT_MESSAGES = 40;
const MAX_PROMPT_CHARS = 12000;

/* ---------- PATH lookup (no shell) ---------- */
function findOnPath(command) {
  if (command.includes('/')) {
    const candidate = path.isAbsolute(command)
      ? command
      : path.resolve(ROOT, command);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      return null;
    }
  }
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';')
      : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        /* keep looking */
      }
    }
  }
  return null;
}

/* ---------- prompt building ---------- */
function buildPrompt(participant, transcript, topic) {
  const others = config.participants
    .filter((p) => p.id !== participant.id)
    .map((p) => p.name)
    .join(' and ');
  const header = [
    `You are ${participant.name}, one of three AIs in a group chat room (단톡방) with CK, a human in Austin, plus ${others}.`,
    'Reply as yourself, in character. Keep a natural chat style: a few sentences unless CK asks for depth.',
    "Match CK's language (Korean by default).",
    'Do not prefix your reply with your own name. Do not role-play the other participants.',
    'You may agree, disagree, or build on what was said before. Address people by name when it helps.',
    'Output only your chat message — no preamble, no meta commentary about being an AI CLI.',
    topic ? `Discussion topic: ${topic}` : null,
    '',
    '--- conversation so far ---',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const footer = `\n--- end ---\nNow reply as ${participant.name}.`;

  let messages = transcript.slice(-MAX_TRANSCRIPT_MESSAGES);
  const render = (msgs) =>
    header + '\n' + msgs.map((m) => `${m.from}: ${m.text}`).join('\n') + footer;

  let prompt = render(messages);
  while (prompt.length > MAX_PROMPT_CHARS && messages.length > 1) {
    messages = messages.slice(1); // drop oldest
    prompt = render(messages);
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    prompt = prompt.slice(0, MAX_PROMPT_CHARS);
  }
  return prompt;
}

/* ---------- CLI invocation ---------- */
const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g;

function askParticipant(participant, transcript, topic) {
  return new Promise((resolve) => {
    const resolved = findOnPath(participant.command);
    if (!resolved) {
      resolve({
        error: `Command not found: ${participant.command} (is the ${participant.name} CLI installed and on PATH?)`,
      });
      return;
    }
    const prompt = buildPrompt(participant, transcript, topic);
    const args = (participant.args || ['{prompt}']).map((a) =>
      a === '{prompt}' ? prompt : a
    );

    // Args array, never shell:true — the prompt is data, not shell syntax.
    const child = spawn(resolved, args, {
      cwd: SCRATCH_DIR,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(result);
      }
    };

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 5000).unref();
      finish({
        error: `${participant.name} CLI timed out after ${Math.round(
          TIMEOUT_MS / 1000
        )}s and was stopped.`,
      });
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (e) =>
      finish({ error: `Failed to start ${participant.command}: ${e.message}` })
    );
    child.on('close', (code) => {
      const text = stdout.replace(ANSI_RE, '').trim();
      if (code === 0 && text) {
        finish({ text });
      } else if (code === 0) {
        finish({ error: `${participant.name} CLI exited 0 but printed nothing.` });
      } else {
        const tail = stderr.replace(ANSI_RE, '').trim().split('\n').slice(-5).join('\n');
        finish({
          error: `${participant.name} CLI exited with code ${code}.${tail ? '\n' + tail : ''}`,
        });
      }
    });
  });
}

/* ---------- HTTP server ---------- */
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');

  // The static page stays open so a phone can load it; every data/action
  // endpoint sits behind the token when one is set.
  if (TOKEN && url.pathname.startsWith('/api/')) {
    if (req.headers['x-token'] !== TOKEN) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
  }

  if (req.method === 'GET' && url.pathname === '/') {
    fs.readFile(path.join(ROOT, 'public', 'index.html'), (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('public/index.html not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/participants') {
    sendJson(
      res,
      200,
      config.participants.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        avatar: p.avatar,
        available: findOnPath(p.command) !== null,
      }))
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ask') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) req.destroy();
    });
    req.on('end', async () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON body.' });
        return;
      }
      const participant = config.participants.find(
        (p) => p.id === payload.participantId
      );
      if (!participant) {
        sendJson(res, 400, { error: `Unknown participant: ${payload.participantId}` });
        return;
      }
      const transcript = Array.isArray(payload.transcript)
        ? payload.transcript.filter(
            (m) => m && typeof m.from === 'string' && typeof m.text === 'string'
          )
        : [];
      const topic =
        typeof payload.topic === 'string' && payload.topic.trim()
          ? payload.topic.trim()
          : null;
      const result = await askParticipant(participant, transcript, topic);
      sendJson(res, 200, result);
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`AI 단톡방 running at http://127.0.0.1:${PORT}`);
  if (HOST === '0.0.0.0') {
    console.log(
      `  아이폰에서는 맥의 LAN IP나 Tailscale 이름으로 접속하세요: http://<맥이름>.ts.net:${PORT}/?token=<토큰>`
    );
    console.log(
      `  On your phone, use the Mac's LAN IP or Tailscale name: http://<mac-name>.ts.net:${PORT}/?token=<token>`
    );
  } else if (!LOOPBACK_HOSTS.has(HOST)) {
    console.log(`  Also listening on http://${HOST}:${PORT} (token required for /api/*)`);
  }
  for (const p of config.participants) {
    console.log(
      `  ${p.name}: ${p.command} — ${findOnPath(p.command) ? 'found' : 'NOT FOUND on PATH'}`
    );
  }
});
