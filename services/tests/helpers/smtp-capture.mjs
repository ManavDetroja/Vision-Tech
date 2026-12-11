import { createServer } from 'node:net';
import { once } from 'node:events';

// Disposable SMTP receiver for synthetic tests. It listens only on IPv4 loopback,
// has no relay capability, and keeps message bytes in this process's memory.
export async function createSmtpCapture({ dropAfterData = false } = {}) {
  const messages = [];
  const waiters = [];
  const server = createServer(socket => {
    socket.setEncoding('utf8');
    socket.write('220 visiontech-test.local ESMTP\r\n');
    let buffer = '';
    let inData = false;
    let body = '';
    socket.on('data', chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end).replace(/\r$/, '');
        buffer = buffer.slice(end + 1);
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push(body.replace(/\r\n$/, ''));
            const waiter = waiters.shift();
            if (waiter) waiter(messages.at(-1));
            if (dropAfterData) socket.destroy();
            else socket.write('250 2.0.0 synthetic message captured\r\n');
            body = '';
          } else {
            body += (line.startsWith('..') ? line.slice(1) : line) + '\r\n';
          }
          continue;
        }
        const command = line.slice(0, 4).toUpperCase();
        if (command === 'EHLO') socket.write('250-visiontech-test.local\r\n250 AUTH PLAIN\r\n');
        else if (command === 'MAIL' || command === 'RCPT') socket.write('250 2.1.0 accepted\r\n');
        else if (command === 'DATA') { inData = true; socket.write('354 end with dot\r\n'); }
        else if (command === 'QUIT') socket.end('221 bye\r\n');
        else socket.write('500 unsupported test command\r\n');
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    host: '127.0.0.1',
    port: server.address().port,
    messages,
    waitForMessage(index = 0, timeoutMs = 2000) {
      if (messages.length > index) return Promise.resolve(messages[index]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Synthetic SMTP message timeout')), timeoutMs);
        waiters.push(message => { clearTimeout(timer); resolve(message); });
      });
    },
    async close() {
      if (!server.listening) return;
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  };
}

