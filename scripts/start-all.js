import { spawn } from 'node:child_process';
import process from 'node:process';

console.log('🚀 Starting AI Personalized Recommendation Generator (Backend + Frontend)...\n');

const serverProc = spawn('node', ['server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env },
});

const clientProc = spawn('node', ['node_modules/vite/bin/vite.js'], {
  stdio: 'inherit',
  env: { ...process.env },
});

function shutdown() {
  console.log('\n🛑 Shutting down servers...');
  serverProc.kill('SIGINT');
  clientProc.kill('SIGINT');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

serverProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`Backend server exited with code ${code}`);
    clientProc.kill('SIGINT');
    process.exit(code);
  }
});

clientProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`Frontend dev server exited with code ${code}`);
    serverProc.kill('SIGINT');
    process.exit(code);
  }
});
