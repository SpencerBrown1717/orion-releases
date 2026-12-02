// Walks through an opened Orion window over the Chrome DevTools Protocol, the way a new
// user would: it fills in the first-run form with test values, opens the company chat and
// every department, sends one message, and saves screenshots plus what each screen said.
//
// Usage: node scripts/walk.mjs <output folder> [debugging port]
// Exit 0: no screen showed a problem. Exit 1: a screen showed a problem. Exit 2: no window.
// Needs Node 22 or later (global fetch and WebSocket).

import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
const port = Number(process.argv[3] || 9222);
if (!out) {
  console.error('Usage: node scripts/walk.mjs <output folder> [debugging port]');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { steps: [], exceptions: [], problems: [] };

function note(step, detail) {
  report.steps.push({ step, ...detail });
  console.log(`${step}: ${JSON.stringify(detail)}`);
}

function problem(text) {
  report.problems.push(text);
  console.log(`PROBLEM: ${text}`);
}

async function findWindow() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((target) => target.type === 'page' && !target.url.startsWith('devtools://'));
      if (page) return page;
    } catch {
      // The app is still starting.
    }
    await sleep(500);
  }
  return null;
}

const target = await findWindow();
if (!target) {
  console.error(`No Orion window appeared on debugging port ${port}.`);
  process.exit(2);
}
note('window', { url: target.url, title: target.title });

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = () => reject(new Error('Could not connect to the Orion window.'));
});

let nextId = 0;
const pending = new Map();
socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  } else if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params.exceptionDetails;
    report.exceptions.push(details.exception?.description || details.text);
  } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    report.exceptions.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
  }
};

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    nextId += 1;
    pending.set(nextId, { resolve, reject });
    socket.send(JSON.stringify({ id: nextId, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function screenshot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, name), Buffer.from(data, 'base64'));
}

async function waitFor(expression, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true;
    await sleep(250);
  }
  return false;
}

const screen = `(() => {
  const shown = (selector) => { const node = document.querySelector(selector); return Boolean(node && !node.hidden); };
  const text = (selector) => (document.querySelector(selector)?.textContent || '').replace(/\\s+/g, ' ').trim();
  return {
    startup: shown('#startup') ? text('#startup-status') : null,
    setup: shown('#setup'),
    workspace: shown('#workspace'),
    title: text('#scope-title'),
    status: text('#runtime-status'),
    errors: [...document.querySelectorAll('.error')].filter((node) => !node.hidden && node.textContent.trim())
      .map((node) => node.textContent.trim()),
    thread: (document.querySelector('#thread')?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 500),
  };
})()`;

const BAD = /not running|unavailable|could not|couldn't|failed|error|unreachable|refused/i;

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1500);

  const first = await evaluate(screen);
  note('first screen', first);
  await screenshot('walk-1-first-screen.png');
  if (first.startup && BAD.test(first.startup)) problem(`Start screen says: ${first.startup}`);

  if (first.setup) {
    await evaluate(`(() => {
      const form = document.querySelector('#setup form') || document.querySelector('#setup-form');
      form.querySelector('#company').value = 'Clean Mac Test';
      form.querySelector('#email').value = 'clean-mac@example.test';
      form.requestSubmit();
    })()`);
  }
  if (!(await waitFor(`!document.querySelector('#workspace')?.hidden`, 15000))) {
    const stuck = await evaluate(screen);
    note('after first-run form', stuck);
    problem(`The workspace never opened after the first-run form: ${JSON.stringify(stuck.errors)}`);
    await screenshot('walk-2-stuck.png');
  } else {
    const scopes = await evaluate(`[...document.querySelectorAll('[data-scope]')].map((button) => button.dataset.scope)`);
    note('rail', { scopes });
    let index = 2;
    for (const scope of scopes) {
      await evaluate(`document.querySelector('[data-scope=${JSON.stringify(scope)}]').click()`);
      await sleep(3000);
      const state = await evaluate(screen);
      note(`open ${scope}`, state);
      await screenshot(`walk-${index}-${scope.toLowerCase()}.png`);
      index += 1;
      if (BAD.test(state.status)) problem(`${scope}: status line says "${state.status}"`);
      for (const error of state.errors) problem(`${scope}: shows error "${error}"`);
    }

    await evaluate(`document.querySelector('[data-scope="Orion"]')?.click()`);
    await sleep(500);
    await evaluate(`(() => {
      document.querySelector('#message').value = 'Hello Orion. What can you do for my company?';
      document.querySelector('#chat-form').requestSubmit();
    })()`);
    await sleep(4000);
    const chat = await evaluate(screen);
    note('first message in the company chat', chat);
    await screenshot(`walk-${index}-first-message.png`);
    for (const error of chat.errors) problem(`Company chat: shows error "${error}"`);
  }
} catch (error) {
  problem(`The walk-through stopped: ${error.message}`);
}

if (report.exceptions.length) note('page exceptions', { exceptions: report.exceptions });
fs.writeFileSync(path.join(out, 'walk.json'), `${JSON.stringify(report, null, 2)}\n`);
socket.close();
console.log(report.problems.length ? `${report.problems.length} problem(s) found.` : 'No problems found.');
process.exit(report.problems.length ? 1 : 0);
