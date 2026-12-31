import { setTimeout as wait } from 'node:timers/promises';

async function hasEditor() {
  const response = await fetch('http://127.0.0.1:19392/json/list');
  const page = (await response.json()).find(tab => tab.url.startsWith('belt-pulley://app/'));
  if (!page) return false;
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Renderer did not respond')), 3000);
      socket.onopen = () => socket.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate',
        params: { expression: `(() => {
            if (document.querySelector('.app-shell:not([inert]) .sketch-svg')) return true;
            const skip = document.querySelector('.pitch-help [aria-label=\"Close help\"]');
            if (skip) skip.click();
            else document.querySelector('.welcome-shell:not([inert]) .welcome-primary')?.click();
            return false;
          })()`, returnByValue: true }
      }));
      socket.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        clearTimeout(timeout);
        resolve(message.result?.result?.value === true);
      };
      socket.onerror = () => { clearTimeout(timeout); reject(new Error('Renderer connection failed')); };
    });
  } finally { socket.close(); }
}

for (let attempt = 0; attempt < 40; attempt++) {
  if (await hasEditor().catch(() => false)) process.exit(0);
  await wait(500);
}
throw new Error('The extracted Mac app did not open the Pitch editor.');
