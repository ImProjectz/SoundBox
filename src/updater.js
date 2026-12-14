// Putting a downloaded update in place (main.js downloads it; see "updating from inside the app").
// Plain Node, so .github/workflows/update-test.yml can try it on real Mac and Windows machines.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const fsp = fs.promises;

const run = (cmd, args) => new Promise((res, rej) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', rej);
  p.on('close', (code) => (code === 0 ? res() : rej(new Error(`${path.basename(cmd)}: ${err.trim().split('\n').pop() || 'exit ' + code}`))));
});

// Windows: the one-click installer waits for Soundbox to close, installs over it, and opens the
// new version.
function installWindows(exe) {
  const p = spawn(exe, ['--updated'], { detached: true, stdio: 'ignore' });
  p.unref();
  return p;
}

// Mac: copy Soundbox.app out of the disk image next to the running one, check it, then (once
// the process `pid` has quit) swap the two and open the new one. A failed swap puts the old one
// back. Returns the background script's process.
async function installMac(dmg, bundle, pid, { open = true } = {}) {
  if (!bundle || !bundle.endsWith('.app')) throw new Error('Soundbox isn\'t running from an app bundle');
  const parent = path.dirname(bundle);
  const staged = path.join(parent, '.Soundbox-update.app');
  const old = path.join(parent, '.Soundbox-old.app');
  const mount = await fsp.mkdtemp(path.join(os.tmpdir(), 'soundbox-dmg-'));
  await run('/usr/bin/hdiutil', ['attach', dmg, '-nobrowse', '-noautoopen', '-quiet', '-mountpoint', mount]);
  try {
    await fsp.rm(staged, { recursive: true, force: true });
    await run('/usr/bin/ditto', [path.join(mount, 'Soundbox.app'), staged]);
  } finally {
    await run('/usr/bin/hdiutil', ['detach', mount, '-quiet', '-force']).catch(() => {});
  }
  // The copy must be whole and intact before this one is replaced.
  try { await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', staged]); }
  catch (e) { await fsp.rm(staged, { recursive: true, force: true }); throw e; }
  await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', staged]).catch(() => {});
  const q = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;
  const script = [
    `while kill -0 ${Number(pid)} 2>/dev/null; do sleep 0.3; done`,
    `rm -rf ${q(old)}`,
    `if mv ${q(bundle)} ${q(old)} && mv ${q(staged)} ${q(bundle)}; then rm -rf ${q(old)}; else [ -d ${q(bundle)} ] || mv ${q(old)} ${q(bundle)}; rm -rf ${q(staged)}; fi`,
    open ? `open ${q(bundle)}` : 'true',
  ].join('\n');
  const p = spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' });
  p.unref();
  return p;
}

module.exports = { installMac, installWindows };
