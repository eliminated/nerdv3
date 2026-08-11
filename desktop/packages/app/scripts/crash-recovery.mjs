/**
 * The crash-recovery kill test, automated (P31D).
 *
 * Launches the real product binary against a throwaway database, drives it to a
 * paused session, KILLS THE PROCESS OUTRIGHT, then relaunches and asserts what
 * recovery made of the wreckage.
 *
 * WHAT THIS DOES NOT DISCHARGE. A killed process is not a lost power supply,
 * and nothing here watches the app the way a person does. Isaac's manual kill
 * test stays owed — this makes it repeatable and catches the regression that
 * would otherwise only surface the next time someone happened to run it.
 *
 * The kill is `taskkill /F` (or SIGKILL off Windows), never `child.kill()`
 * alone: Electron spawns a process TREE, and signalling the parent leaves the
 * renderer and GPU children alive holding the database file open — on Windows
 * the relaunch then fails to open it, which reads as a recovery bug rather than
 * a harness one.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'nerdyapp-crash-'));
const { default: electronPath } = await import('electron');

const mainJs = join(appDir, 'out', 'main', 'nerdyapp.js');
const common = [mainJs, `--nerdy-data-dir=${root}`, '--smoke'];

console.log(`[crash] throwaway data directory: ${root}`);

function hardKill(child) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    process.kill(-child.pid, 'SIGKILL');
  }
}

/** Runs the arm phase and kills it the moment it reports ready. */
const armed = await new Promise((resolve, reject) => {
  const child = spawn(electronPath, [...common, '--crash-arm'], {
    cwd: appDir,
    detached: process.platform !== 'win32',
  });
  let out = '';
  const timer = setTimeout(() => {
    hardKill(child);
    reject(new Error('[crash] the arm phase never reported ready'));
  }, 90_000);

  child.stdout.on('data', (chunk) => {
    out += String(chunk);
    if (out.includes('=== CRASH ARMED ===')) {
      const line = out.split('\n').find((l) => l.includes('=== CRASH ARMED ===')) ?? '';
      console.log(`[crash] ${line.trim()}`);
      // P32A: the armed session is focused, so the window must be RESTRICTED at
      // the moment of death — otherwise verify's fail-open assertion passes
      // vacuously against a restriction that never engaged.
      if (!out.includes('=== CRASH ARM RESTRICTED === true')) {
        clearTimeout(timer);
        hardKill(child);
        reject(new Error('[crash] the focused session did not restrict the window before the kill'));
        return;
      }
      clearTimeout(timer);
      // No grace period and no quit signal: the session must still be open,
      // with no `ended_at`, exactly as a crash leaves it.
      hardKill(child);
      resolve(line);
    }
  });
  child.stderr.on('data', (chunk) => {
    const text = String(chunk);
    if (/refusing|Error:/i.test(text)) process.stderr.write(text);
  });
  child.on('exit', (code, signal) => {
    if (!out.includes('=== CRASH ARMED ===')) {
      clearTimeout(timer);
      reject(new Error(`[crash] the arm phase exited early (code=${code} signal=${signal})`));
    }
  });
});

console.log('[crash] process killed with the session still open; relaunching');

const verify = spawnSync(electronPath, [...common, '--crash-verify'], {
  cwd: appDir,
  encoding: 'utf8',
  timeout: 90_000,
});

const output = `${verify.stdout ?? ''}${verify.stderr ?? ''}`;
for (const line of output.split('\n')) {
  if (/CRASH VERIFY|CRASH PASS|CRASH FAIL|row:|\s!\s/.test(line)) console.log(line.trimEnd());
}

rmSync(root, { recursive: true, force: true });
console.log('[crash] throwaway directory removed');

if (verify.status !== 0) {
  console.log('[crash] FAILED');
  process.exit(verify.status ?? 1);
}
console.log(`[crash] PASS — armed as: ${armed.trim()}`);
