// Tries src/updater.js for real: an older Soundbox is running, the update is put in place,
// the old one quits (as the app does), and the new version must be the one installed.
// node update-test.js mac <old Soundbox.app> <new .dmg> <new version>
// node update-test.js win <old installed Soundbox.exe> <new setup .exe> <new version>
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const updater = require('../../src/updater');
const [, , os, oldApp, update, version] = process.argv;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await wait(500); } throw new Error('timed out: ' + what); };
(async () => {
  if (os === 'mac') {
    const running = spawn(path.join(oldApp, 'Contents/MacOS/Soundbox'), [], { stdio: 'ignore', env: { ...process.env, SB_USER_DATA: path.join(require('os').tmpdir(), 'sb-test') } });
    await wait(4000);
    const script = await updater.installMac(update, oldApp, running.pid, { open: false });
    await wait(500);
    running.kill(); // Soundbox quits
    await new Promise((r) => (script.exitCode != null ? r() : script.on('exit', r)));
    const got = execFileSync('/usr/bin/defaults', ['read', path.join(oldApp, 'Contents/Info'), 'CFBundleShortVersionString']).toString().trim();
    console.log('installed version:', got);
    if (got !== version) throw new Error(`expected ${version}, found ${got}`);
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', oldApp]);
    const left = fs.readdirSync(path.dirname(oldApp)).filter((n) => n.startsWith('.Soundbox'));
    if (left.length) throw new Error('left behind: ' + left.join(', '));
    // and it starts
    const next = spawn(path.join(oldApp, 'Contents/MacOS/Soundbox'), [], { stdio: 'ignore' });
    await wait(5000);
    if (next.exitCode != null) throw new Error('the new version did not stay open');
    next.kill();
  } else {
    const running = spawn(oldApp, [], { stdio: 'ignore' });
    await wait(5000);
    const inst = updater.installWindows(update);
    await wait(300);
    try { execFileSync('taskkill', ['/PID', String(running.pid), '/T', '/F']); } catch {} // Soundbox quits, with its helper processes
    await new Promise((r) => (inst.exitCode != null ? r() : inst.on('exit', r)));
    const ver = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${oldApp}').VersionInfo.ProductVersion`]).toString().trim();
    await until(() => { try { return ver().startsWith(version); } catch { return false; } }, 120000, 'the new version');
    console.log('installed version:', ver());
    try { execFileSync('taskkill', ['/IM', 'Soundbox.exe', '/F']); } catch {} // the installer opened the new version
  }
  console.log('UPDATE TEST PASSED');
})().catch((e) => { console.error('UPDATE TEST FAILED:', e.message); process.exit(1); });
