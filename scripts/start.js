// `npm start`: installs anything missing, makes sure Electron's app download
// finished, then launches Sound Browser. Safe to run every time.
const fs = require('fs');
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

// 0. Updates: if this folder came from GitHub, fetch the latest version first.
//    Skipped silently when offline or when git isn't installed.
function git(args) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8' });
}
let needInstall = false;
const args = process.argv.slice(2).filter((a) => a !== '--no-update');
if (!process.argv.includes('--no-update') && fs.existsSync(path.join(root, '.git'))) {
  const before = (git(['rev-parse', 'HEAD']).stdout || '').trim();
  console.log('Checking for updates…');
  const pull = git(['pull', '--ff-only', '--quiet']);
  const after = (git(['rev-parse', 'HEAD']).stdout || '').trim();
  if (pull.status !== 0) {
    console.log('  Could not check for updates (offline, or local changes). Starting the current version.');
  } else if (before && after && before !== after) {
    const changed = (git(['diff', '--name-only', before, after]).stdout || '').split('\n');
    const log = (git(['log', '--format=  • %s', `${before}..${after}`]).stdout || '').trim();
    console.log('Updated to the latest version:\n' + log);
    if (changed.includes('scripts/start.js')) {
      // This launcher itself changed: run the new one.
      const r = spawnSync(process.execPath, [__filename, '--no-update', ...args], { cwd: root, stdio: 'inherit' });
      process.exit(r.status ?? 0);
    }
    needInstall = changed.some((f) => f === 'package.json' || f === 'package-lock.json');
  } else {
    console.log('  Already up to date.');
  }
}

// 1. Dependencies
if (needInstall || !fs.existsSync(path.join(electronDir, 'install.js')) || !fs.existsSync(path.join(root, 'node_modules', 'music-metadata'))) {
  console.log('Installing dependencies (first run, takes a minute)…');
  const npm = process.env.npm_execpath;
  const ok = npm ? run(process.execPath, [npm, 'install']) : run('npm', ['install']);
  if (!ok) fail('npm install failed. Copy the error above and send it over.');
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

(async () => {
  console.log('Checking Electron…');
  if (!electronReady()) {
    try { await downloadElectron(); } catch (e) {
      fail(`Downloading Electron failed: ${e.message}\nCheck your internet/VPN/firewall, then run \`npm start\` again. If it keeps failing, send this message over.`);
    }
    if (!electronReady()) fail('Electron downloaded but its app is missing. Send this message over.');
  }

  // 3. Launch
  const electron = path.join(electronDir, 'dist', fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  console.log('Starting Sound Browser…');
  const child = spawn(electron, [root, ...args], { stdio: 'inherit', env });
  child.on('error', (e) => fail(`Could not start Electron: ${e.message}`));
  child.on('close', (code) => process.exit(code ?? 0));
})();
