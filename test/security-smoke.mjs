import assert from 'node:assert/strict';
import WebSocket from 'ws';

const base = 'http://127.0.0.1:3456';
const wsUrl = 'ws://127.0.0.1:3456';
const username = 'SecurityUser';
const password = 'fixture-password';

async function post(path, body) {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual',
  });
}

async function anonymousUpgrade() {
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const timer = setTimeout(() => { socket.terminate(); reject(new Error('Anonymous upgrade timed out')); }, 5000);
    socket.on('unexpected-response', (_request, response) => {
      clearTimeout(timer);
      response.resume();
      try { assert.equal(response.statusCode, 401); resolve(); } catch (error) { reject(error); }
    });
    socket.on('open', () => { clearTimeout(timer); socket.close(); reject(new Error('Anonymous upgrade was accepted')); });
    socket.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

async function authenticatedEcho(cookie) {
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
    const timer = setTimeout(() => { socket.terminate(); reject(new Error('Authenticated echo timed out')); }, 5000);
    socket.on('open', () => socket.send('security-echo'));
    socket.on('message', (message) => {
      clearTimeout(timer);
      try { assert.equal(message.toString(), 'security-echo'); socket.close(); resolve(); } catch (error) { socket.terminate(); reject(error); }
    });
    socket.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

const signinPage = await fetch(base + '/signin');
assert.equal(signinPage.status, 200);
const signinHtml = await signinPage.text();
assert.match(signinHtml, /<html/);
assert.match(signinHtml, /id="signin-form"/);

const signup = await post('/signup', { username, password });
assert.equal(signup.status, 200);
const signupCookie = signup.headers.getSetCookie()[0].split(';')[0];
assert.match(signupCookie, /^sid=/);

const chat = await fetch(base + '/chat', { headers: { Cookie: signupCookie }, redirect: 'manual' });
assert.equal(chat.status, 200);
const chatHtml = await chat.text();
assert.match(chatHtml, /SecurityUser/);
assert.match(chatHtml, /id="chat-message-template"/);
await anonymousUpgrade();
await authenticatedEcho(signupCookie);

const wrongPassword = await post('/signin', { username, password: 'incorrect-password' });
assert.equal(wrongPassword.status, 401);
const signin = await post('/signin', { username, password });
assert.equal(signin.status, 200);
const signinCookie = signin.headers.getSetCookie()[0].split(';')[0];
assert.match(signinCookie, /^sid=/);
const persistedChat = await fetch(base + '/chat', { headers: { Cookie: signinCookie }, redirect: 'manual' });
assert.equal(persistedChat.status, 200);
assert.match(await persistedChat.text(), /SecurityUser/);

const signout = await fetch(base + '/signout', { headers: { Cookie: signinCookie }, redirect: 'manual' });
assert.equal(signout.status, 302);
const afterSignout = await fetch(base + '/chat', { headers: { Cookie: signinCookie }, redirect: 'manual' });
assert.equal(afterSignout.status, 302);
assert.equal(afterSignout.headers.get('location'), '/signin');
console.log('Signup, persisted sign-in, rendered layout/partial, session logout and WebSocket authorization/echo passed.');
