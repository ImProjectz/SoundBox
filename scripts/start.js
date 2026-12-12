// `npm start`: installs anything missing, makes sure Electron's app download
// finished, then launches Soundbox. Safe to run every time.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

const root = path.join(__dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');

function fail(msg) {
  console.error('\n✖ ' + msg + '\n');
  process.exit(1);
}

function run(cmd, args) {
  // Only the bare `npm` fallback needs a shell (npm.cmd on Windows). Never shell out
  // node itself: "C:\Program Files\nodejs\node.exe" would split at the space.
  const shell = cmd === 'npm' && process.platform === 'win32';
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell });
  return r.status === 0;
}

// Where the app keeps its settings and soundbox.log (Electron names it after productName).
function userDataDir() {
  if (process.env.SB_USER_DATA) return process.env.SB_USER_DATA;
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Soundbox');
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Soundbox');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Soundbox');
}
const logFile = path.join(userDataDir(), 'soundbox.log');

// 0. Updates: if this folder came from GitHub, fetch the latest version first.
//    Never waits on a password prompt; gives up after a minute when the network hangs.
function git(args) {
  return spawnSync('git', args, {
    cwd: root, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  });
}
const indent = (s, n = 4) => String(s || '').trim().split('\n').filter(Boolean).slice(0, n).map((l) => '    ' + l.trim()).join('\n');
const NPM_FILES = ['package.json', 'package-lock.json'];

function pullUpdates() {
  let pull = git(['pull', '--ff-only', '--quiet']);
  if (pull.status === 0) return true;

  // npm sometimes edits package.json / package-lock.json itself (for example
  // `npm install-scripts approve`). Those edits block the update: set them aside
  // (they stay in `git stash`) and try again. Any other local edits are left alone.
  const dirty = (git(['diff', '--name-only', 'HEAD']).stdout || '').split('\n').filter(Boolean);
  if (dirty.length && dirty.every((f) => NPM_FILES.includes(f))) {
    const st = git(['stash', 'push', '-m', 'Soundbox: npm edits set aside by npm start', '--', ...dirty]);
    if (st.status === 0) {
      console.log(`  Set aside npm's own edits to ${dirty.join(' and ')} so the update can install (kept in "git stash").`);
      pull = git(['pull', '--ff-only', '--quiet']);
      if (pull.status === 0) return true;
    }
  }

  const err = `${pull.stderr || ''}\n${pull.error ? pull.error.message : ''}`;
  if (/Authentication failed|could not read Username|terminal prompts disabled|Invalid username|Repository not found|returned error: 40[134]/i.test(err)) {
    const url = (git(['remote', 'get-url', 'origin']).stdout || '').trim().replace(/\/\/[^@/]*@/, '//x-access-token:NEW_TOKEN@');
    console.log('  GitHub did not accept this folder\'s access token (it was probably deleted or expired),');
    console.log('  so no update was downloaded. Make a new token on github.com, then run this once,');
    console.log('  with your new token in place of NEW_TOKEN:\n');
    console.log(`    git remote set-url origin ${url || 'https://x-access-token:NEW_TOKEN@github.com/ImProjectz/SoundBox.git'}\n`);
  } else if (/Could not resolve host|unable to access|timed out|ETIMEDOUT|Connection refused|network is unreachable/i.test(err)) {
    console.log('  Could not reach GitHub (offline?), so no update was downloaded.');
  } else if (dirty.length) {
    console.log('  Could not update: files in this folder were changed by hand:\n' + indent(dirty.join('\n'), 10));
    console.log('  Undo those changes (or ask for help) to get updates again.');
  } else {
    console.log('  Could not update. Git said:\n' + indent(err));
  }
  console.log('  Starting the version you have.');
  return false;
}

// Only the dependency lists matter: other package.json edits (like build settings) need no reinstall.
function depsAt(rev) {
  try { const p = JSON.parse(git(['show', `${rev}:package.json`]).stdout); return JSON.stringify([p.dependencies, p.devDependencies]); }
  catch { return null; }
}

let needInstall = false;
const args = process.argv.slice(2).filter((a) => a !== '--no-update');
if (!process.argv.includes('--no-update') && fs.existsSync(path.join(root, '.git'))) {
  const before = (git(['rev-parse', 'HEAD']).stdout || '').trim();
  console.log('Checking for updates…');
  const pulled = pullUpdates();
  const after = (git(['rev-parse', 'HEAD']).stdout || '').trim();
  if (pulled && before && after && before !== after) {
    const changed = (git(['diff', '--name-only', before, after]).stdout || '').split('\n');
    const log = (git(['log', '--format=  • %s', `${before}..${after}`]).stdout || '').trim();
    console.log('Updated to the latest version:\n' + log);
    if (changed.includes('scripts/start.js')) {
      // This launcher itself changed: run the new one.
      const r = spawnSync(process.execPath, [__filename, '--no-update', ...args], { cwd: root, stdio: 'inherit' });
      process.exit(r.status ?? 0);
    }
    needInstall = changed.includes('package-lock.json') || (changed.includes('package.json') && depsAt(before) !== depsAt(after));
  } else if (pulled) {
    console.log('  Already up to date.');
  }
}

// 1. Dependencies. --ignore-scripts: the only install script is Electron's own downloader,
//    which newer npm versions block (and which quits silently on some Macs). Step 2 below
//    downloads Electron instead.
const modulesPresent = () => fs.existsSync(path.join(electronDir, 'package.json')) && fs.existsSync(path.join(root, 'node_modules', 'music-metadata'));
if (needInstall || !modulesPresent()) {
  console.log(modulesPresent() ? 'Updating dependencies…' : 'Installing dependencies (first run, takes a minute)…');
  const npm = process.env.npm_execpath;
  const flags = ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'];
  const ok = npm ? run(process.execPath, [npm, ...flags]) : run('npm', flags);
  if (!ok) {
    if (!modulesPresent()) fail('npm install failed. Copy the error above and send it over.');
    console.log('  npm reported a problem (above). Carrying on with what is already installed.');
  }
}

// 2. Electron's app download (npm sometimes skips it, and on some Macs Electron's own
//    installer quits silently). If it isn't there, download and unpack it ourselves.
const PLATFORM_PATH = { darwin: 'Electron.app/Contents/MacOS/Electron', win32: 'electron.exe' }[process.platform] || 'electron';

function electronReady() {
  try {
    const p = fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8');
    return fs.existsSync(path.join(electronDir, 'dist', p));
  } catch { return false; }
}

function macArch() {
  if (process.platform !== 'darwin' || process.arch !== 'x64') return process.arch;
  // x64 Node running under Rosetta on Apple Silicon: still get the native arm64 build.
  try { if (String(spawnSync('sysctl', ['-in', 'sysctl.proc_translated']).stdout).trim() === '1') return 'arm64'; } catch {}
  return 'x64';
}

async function downloadElectron() {
  const req = (m) => require(require.resolve(m, { paths: [electronDir, root] }));
  const { version } = require(path.join(electronDir, 'package.json'));
  const arch = macArch();
  console.log(`Downloading Electron ${version} for ${process.platform}-${arch} (about 100 MB, from github.com)…`);
  const zip = await req('@electron/get').downloadArtifact({ version, artifactName: 'electron', platform: process.platform, arch });
  console.log('Unpacking…');
  const dist = path.join(electronDir, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  if (process.platform === 'darwin') {
    // ditto keeps the app bundle's symlinks and permissions intact.
    const r = spawnSync('ditto', ['-x', '-k', zip, dist], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('Could not unpack the Electron download (ditto failed).');
  } else {
    await req('extract-zip')(zip, { dir: dist });
  }
  fs.writeFileSync(path.join(electronDir, 'path.txt'), PLATFORM_PATH);
}

// 3. Launch. If Soundbox dies right after starting, say so (instead of returning to the
//    prompt silently) and try once more with graphics acceleration off, which works
//    around GPU driver crashes.
function launch(electron, safe) {
  const started = Date.now();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  if (safe) env.SB_SAFE_MODE = '1';
  console.log(safe ? 'Starting Soundbox again with graphics acceleration off…' : 'Starting Soundbox…');
  const child = spawn(electron, [root, ...args], { stdio: 'inherit', env });
  child.on('error', (e) => fail(`Could not start Electron: ${e.message}`));
  child.on('close', (code, signal) => {
    if (code === 0 || ['SIGINT', 'SIGTERM', 'SIGHUP'].includes(signal)) process.exit(0); // closed normally / Ctrl+C
    const how = signal ? `it crashed (${signal})` : `it stopped with error code ${code}`;
    if (!safe && Date.now() - started < 30000) {
      console.log(`\n  Soundbox closed right after starting: ${how}.`);
      return launch(electron, true);
    }
    fail(`Soundbox closed unexpectedly: ${how}.\n  Its log is here: ${logFile}\n  Copy the lines above (and that file, if it exists) and send them over.`);
  });
}

(async () => {
  console.log('Checking Electron…');
  if (!electronReady()) {
    try { await downloadElectron(); } catch (e) {
      fail(`Downloading Electron failed: ${e.message}\nCheck your internet/VPN/firewall, then run \`npm start\` again. If it keeps failing, send this message over.`);
    }
    if (!electronReady()) fail('Electron downloaded but its app is missing. Send this message over.');
  }
  launch(path.join(electronDir, 'dist', fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8')), false);
})();
