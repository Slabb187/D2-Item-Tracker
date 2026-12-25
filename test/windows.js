// Runs on a real Windows machine: installs the finished installer, opens the app, follows a sign-in link,
// then lets it update itself to a newer build from a local folder.  node test/windows.js SETUP.exe NEWER_DIR NEWER_VERSION
const { chromium } = require('playwright'), { execFileSync, spawn, execSync } = require('child_process'), fs = require('fs'), http = require('http'), path = require('path'), assert = require('assert');
const [setup, newer, want] = process.argv.slice(2), dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'd2-mainframe'), exe = path.join(dir, 'D2 Mainframe.exe');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, f, s = 60) { for (const end = Date.now() + s * 1000; Date.now() < end; await sleep(1000)) { try { const v = await f(); if (v) return v; } catch { /* not yet */ } } throw new Error('Waited too long: ' + what); }
const open = async () => { spawn(exe, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref(); const b = await until('app window', () => chromium.connectOverCDP('http://127.0.0.1:9333')); return until('page', () => b.contexts()[0].pages().find(p => p.url().startsWith('app://'))); };
(async () => {
  execFileSync(setup, ['/S']); assert(fs.existsSync(exe)); console.log('installed');
  const feed = path.join(dir, 'resources', 'app-update.yml'); console.log(fs.readFileSync(feed, 'utf8'));
  fs.writeFileSync(feed, 'provider: generic\nurl: http://127.0.0.1:8099/\nupdaterCacheDirName: d2-mainframe-updater\n');
  let p = await open(); await p.waitForSelector('[data-pc=in]'); assert(!await p.$('#pckeys')); await p.screenshot({ path: 'shots/win-signin.png' });
  execSync('start "" "d2mainframe://signin/?code=x^&state=forged"', { shell: 'cmd.exe' });
  await p.waitForSelector('text=didn’t start from this app', { timeout: 30000 }); console.log('Windows hands sign-in links to the app');
  await p.click('[data-pc=skip]'); await p.waitForSelector('.row'); await p.evaluate(() => localStorage.setItem('keepme', 'yes')); await p.screenshot({ path: 'shots/win-weapons.png' });
  execSync('taskkill /IM "D2 Mainframe.exe"'); await sleep(4000);
  const srv = http.createServer((q, r) => { const f = path.join(newer, path.basename(decodeURIComponent(q.url.split('?')[0]))); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    const n = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''); if (m) { const a = +m[1], b = m[2] ? +m[2] : n - 1; r.writeHead(206, { 'content-range': `bytes ${a}-${b}/${n}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(r); } else { r.writeHead(200, { 'content-length': n }); fs.createReadStream(f).pipe(r); } }).listen(8099);
  p = await open(); await p.waitForSelector('#upd', { timeout: 120000 }); await p.screenshot({ path: 'shots/win-update.png' }); await p.click('[data-pc=restart]');
  await until('new version installed', () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`]).toString().trim().startsWith(want), 90);
  await sleep(5000); try { execSync('taskkill /F /IM "D2 Mainframe.exe"'); } catch { /* not running */ } await sleep(2000);
  p = await open(); await p.waitForSelector('#main h2'); assert.equal(await p.evaluate(() => localStorage.getItem('keepme')), 'yes', 'saved things must survive an update');
  srv.close(); execSync('taskkill /F /IM "D2 Mainframe.exe"'); console.log('WINDOWS TEST PASSED'); process.exit(0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
