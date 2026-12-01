const { test, expect, devices } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve('dist');
let server, url;
test.use({ ...devices['iPhone 13'], browserName: 'chromium', defaultBrowserType: 'chromium' });
test.beforeAll(async () => {
  server = http.createServer(async (req,res) => {
    try {
      const file = path.resolve(root, '.' + new URL(req.url,'http://localhost').pathname.replace(/^\/$/,'/index.html'));
      if (!file.startsWith(root + path.sep)) {res.writeHead(403).end();return;}
      const data = await fs.readFile(file);
      const types = {'.html':'text/html','.js':'text/javascript','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
      res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
      res.end(data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  url = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {if(server) await new Promise(resolve=>server.close(resolve));});
test('mobile offline boot, navigation, map controls and save reload', async ({page}) => {
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
  await page.addInitScript(()=>localStorage.setItem('afterlight_graphics','2d'));
  await page.goto(url);
  await expect(page.locator('#bootBanner')).toHaveCount(0);
  await expect(page.locator('#tabs')).toBeVisible();
  await page.locator('[data-prologue="3"]').click();
  await page.getByRole('button',{name:'Start playing freely'}).click();
  await page.locator('#tabs [data-act="tab:Inventory"]').click();
  await expect(page.locator('.bagPanel')).toBeVisible();
  await page.locator('#tabs [data-act="tab:Shared"]').click();
  await page.getByRole('button', { name: 'Entire world', exact: true }).click();
  await expect(page.locator('#genesisAtlas canvas').first()).toBeVisible();
  await page.locator('[data-atlas="in"]').click();
  await page.getByText('Map tools', { exact: true }).click();
  await page.locator('[data-atlas="night"]').click();
  await expect(page.locator('[data-atlas="night"]')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-atlas="fit"]').click();
  await page.locator('#tabs [data-act="tab:HQ"]').click();
  await expect(page.locator('#cityViewport')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>!!localStorage.getItem('afterlight_v04'))).toBe(true);
  await page.reload();
  await expect(page.locator('#bootBanner')).toHaveCount(0);
  await expect(page.locator('#tabs')).toBeVisible();
  expect(errors).toEqual([]);
});

const backend = 'https://afterlight-test.supabase.co';
const accountA = '3f10a2c6-ee0e-4102-b767-7c626e2636aa';
const accountB = '702ef1fc-2f7d-4a42-ac19-5438e4f5aa06';
const saveKey = 'afterlight_v04';

async function openSignedIn(page, user, respond) {
  await page.route('**/*', async route => {
    const address = new URL(route.request().url());
    if (address.origin === url) return route.continue();
    if (address.origin !== backend) return route.abort();
    await respond(route, address);
  });
  await page.addInitScript(({ backend, user, saveKey }) => {
    localStorage.setItem('afterlight_cloud_config', JSON.stringify({ url: backend, key: 'sb_publishable_test' }));
    localStorage.setItem('afterlight_player_session', localStorage.getItem('afterlight_player_session') || JSON.stringify({
      project: backend,
      session: { user: { id: user }, access_token: user, refresh_token: 'test', expires_at: Math.floor(Date.now() / 1000) + 3600 },
    }));
    localStorage.setItem('afterlight_graphics', '2d');
    localStorage.setItem('afterlight_world_graphics', '2d');
    if (localStorage.getItem(saveKey)) return;
    window.addEventListener('DOMContentLoaded', () => { s.prologueSeen = true; save(true); });
  }, { backend, user, saveKey });
  await page.goto(url);
  await expect(page.locator('#bootBanner')).toHaveCount(0);
  const intro = page.locator('[data-prologue="3"]');
  if (await intro.isVisible()) {
    await intro.click();
    await page.getByRole('button', { name: 'Start playing freely' }).click();
  }
}

test('a committed backup survives a lost response and preserves a concurrent cloud revision', async ({ page }) => {
  let remote = null;
  let loseNextWriteResponse = false;
  let dropConnection = false;
  const accepted = [];
  const respond = async (route, address) => {
    if (!address.pathname.endsWith('/civilization_saves')) return route.fulfill({ json: [] });
    if (dropConnection) return route.abort('internetdisconnected');
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ json: remote ? [remote] : [] });
    if (req.method() === 'POST' && remote) return route.fulfill({ json: [] });
    if (req.method() === 'PATCH' && address.searchParams.get('updated_at') !== 'eq.' + remote?.updated_at) {
      return route.fulfill({ json: [] });
    }
    const { state, updated_at } = req.postDataJSON();
    remote = { state, updated_at, operation: state._backupOperation };
    accepted.push(remote);
    if (loseNextWriteResponse) {
      loseNextWriteResponse = false;
      return route.abort('failed');
    }
    return route.fulfill({ json: [{ updated_at }] });
  };
  await openSignedIn(page, accountA, respond);
  await expect.poll(() => accepted.length).toBeGreaterThan(0);

  // The standard action click path must save even when its handler doesn't call save().
  const checkpoint = accepted.length;
  loseNextWriteResponse = true;
  await page.evaluate(() => {
    const action = document.createElement('button');
    action.dataset.act = 'loginreward';
    document.body.append(action);
    action.click();
    action.remove();
  });
  await expect.poll(() => accepted[checkpoint]?.state.loginDay).toBeTruthy();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).loginDay, saveKey)).toBeTruthy();
  dropConnection = true;
  await page.reload();
  await expect(page.locator('#bootBanner')).toHaveCount(0);

  // Another local change is recorded while the earlier write is awaiting confirmation.
  await page.evaluate(() => { s.playerCallsign = 'Offline changes'; save(); });
  dropConnection = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => remote?.state.playerCallsign).toBe('Offline changes');
  expect(accepted.filter(entry => entry.operation === accepted[checkpoint].operation)).toHaveLength(1);
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key + '_cloud_pending'), saveKey)).toBeNull();

  // The client can see a conflict, but must preserve the other device's newer copy.
  const revision = new Date(Date.parse(remote.updated_at) + 500).toISOString();
  remote = { updated_at: revision, operation: 'another-device', state: { ...remote.state, playerCallsign: 'Other device' } };
  await page.evaluate(() => { s.playerCallsign = 'Stale device'; save(); });
  await expect(page.locator('#footer')).toContainText('Paused: another backup needs review');
  expect(remote.state.playerCallsign).toBe('Other device');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).playerCallsign, saveKey)).toBe('Stale device');
});

test('two signed-in maps discover the same nearby city coordinates without search', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(devices['iPhone 13']), browser.newContext(devices['iPhone 13'])]);
  try {
    const [first, second] = await Promise.all(contexts.map(context => context.newPage()));
    const cities = [
      { id: 'a', owner_id: accountA, callsign: 'North Watch', x: 1021, y: 1026, hq_visual_level: 1 },
      { id: 'b', owner_id: accountB, callsign: 'East Haven', x: 1029, y: 1026, hq_visual_level: 2 },
    ];
    let revealNeighbor = false;
    const respond = async (route, address) => {
      if (!address.pathname.endsWith('/afterlight_bases')) return route.fulfill({ json: [] });
      const user = route.request().headers().authorization?.replace('Bearer ', '');
      const ownOnly = address.searchParams.has('owner_id');
      const filters = ['x', 'y'].map(axis => address.searchParams.getAll(axis));
      const rows = cities.filter(city => (city.owner_id === user || (!ownOnly && revealNeighbor)) &&
        filters.every((range, i) => range.every(filter => {
          const [operator, value] = filter.split('.');
          const coordinate = city[i === 0 ? 'x' : 'y'];
          return operator === 'gte' ? coordinate >= Number(value) : coordinate <= Number(value);
        })));
      return route.fulfill({ json: rows });
    };
    await Promise.all([openSignedIn(first, accountA, respond), openSignedIn(second, accountB, respond)]);
    await Promise.all([first, second].map(page => page.locator('#tabs [data-act="tab:Shared"]').click()));
    await expect(first.locator('.sharedBase.mine')).toHaveText('North Watch');
    await expect(second.locator('.sharedBase.mine')).toHaveText('East Haven');
    await expect(first.locator('[data-shared="inspect:b"]')).toHaveCount(0);
    revealNeighbor = true;
    await Promise.all([
      expect(first.locator('[data-shared="inspect:b"]')).toHaveText('East Haven'),
      expect(second.locator('[data-shared="inspect:a"]')).toHaveText('North Watch'),
    ]);
    for (const page of [first, second]) {
      const coordinates = await page.evaluate(() => shared.rows.map(({ x, y }) => [x, y]).sort((a, b) => a[0] - b[0]));
      expect(coordinates).toEqual([[1021, 1026], [1029, 1026]]);
    }
    await first.evaluate(() => setPlayerSession(null));
    await expect(first.locator('.sharedBase')).toHaveCount(0);
    await expect(second.locator('[data-shared="inspect:a"]')).toHaveText('North Watch');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('mobile graphics falls back after a context loss and stays playable after reload', async ({ page }) => {
  await page.route('**/*', route => {
    const address = new URL(route.request().url());
    if (address.origin !== url) return route.abort();
    if (address.pathname === '/city3d.js') return route.abort();
    if (address.pathname !== '/world3d.js') return route.continue();
    return route.fulfill({
      contentType: 'application/javascript',
      body: `export function createWorld(host, map, select, fail) {
        const canvas = host.appendChild(document.createElement('canvas'));
        canvas.addEventListener('webglcontextlost', fail);
        return { reset() {}, dispose() { canvas.remove(); } };
      }`,
    });
  });
  await page.goto(url);
  await expect(page.locator('#cityViewport')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('afterlight_graphics'))).toBe('2d');
  await page.locator('[data-prologue="3"]').click();
  await page.getByRole('button', { name: 'Start playing freely' }).click();
  await page.locator('#tabs [data-act="tab:Shared"]').click();

  const canvas = page.locator('#world3host canvas');
  await canvas.dispatchEvent('webglcontextlost');
  await expect(page.locator('#world2host')).toBeVisible();
  await expect(page.getByText('3D graphics interrupted', { exact: false })).toBeVisible();

  await page.reload();
  await page.locator('#tabs [data-act="tab:Shared"]').click();
  await expect(page.locator('#world2host')).toBeVisible();
  await expect(canvas).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('afterlight_world_graphics'))).toBe('2d');
});

test('the 2D recovery link takes priority over a saved 3D preference', async ({ page }) => {
  const requestedRenderers = [];
  page.on('request', request => {
    if (/\/(city|world)3d\.js/.test(request.url())) requestedRenderers.push(request.url());
  });
  await page.route('**/*', route => route.request().url().startsWith(url + '/') ? route.continue() : route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('afterlight_graphics', '3d');
    localStorage.setItem('afterlight_world_graphics', '3d');
  });
  await page.goto(url + '/?graphics=2d');
  await expect(page.locator('#cityViewport')).toBeVisible();
  await page.locator('[data-prologue="3"]').click();
  await page.getByRole('button', { name: 'Start playing freely' }).click();
  await page.locator('#tabs [data-act="tab:Shared"]').click();
  await expect(page.locator('#world2host')).toBeVisible();
  expect(requestedRenderers).toEqual([]);
});

test('the atlas filters nearby targets and preserves visible cities on reconnect', async ({ page }) => {
  const own = { id: 'a', owner_id: accountA, callsign: 'North Watch', x: 1021, y: 1026, hq_visual_level: 1 };
  const neighbor = { id: 'b', owner_id: accountB, callsign: 'East Haven', x: 1033, y: 1032, hq_visual_level: 2 };
  let citiesAvailable = true;
  const respond = async (route, address) => {
    if (address.pathname.endsWith('/afterlight_bases')) {
      if (address.searchParams.has('owner_id')) return route.fulfill({ json: [own] });
      if (!citiesAvailable) return route.abort('connectionreset');
      return route.fulfill({ json: [own, neighbor] });
    }
    if (address.pathname.endsWith('/afterlight_npc_factions')) return route.abort('failed');
    if (address.pathname.endsWith('/afterlight_exploration_sites')) return route.fulfill({ json: [
      { id: 1, name: 'Iron Creek', kind: 'mine', x: 1026, y: 1024, reward: 80 },
      { id: 2, name: 'Broken Fort', kind: 'outpost', x: 1028, y: 1029 },
    ] });
    return route.fulfill({ json: [] });
  };
  await openSignedIn(page, accountA, respond);
  await page.locator('#tabs [data-act="tab:Shared"]').click();
  await page.getByRole('button', { name: 'Entire world', exact: true }).click();
  const atlas = page.locator('#genesisAtlas');
  const filters = atlas.getByRole('group', { name: 'Map filters' });
  const targets = atlas.locator('.atlasTargets');
  await filters.getByRole('button', { name: 'Cities' }).click();
  await targets.locator('summary').click();
  await expect(targets.getByRole('button', { name: /East Haven/ })).toBeVisible();
  await expect(targets.getByRole('button', { name: /Citadel/ })).toHaveCount(0);

  citiesAvailable = false;
  await expect(atlas.locator('[data-atlas-status]')).toContainText('retrying city updates');
  await expect(targets.getByRole('button', { name: /East Haven/ })).toBeVisible();
  citiesAvailable = true;
  neighbor.callsign = 'East Gate';
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(targets.getByRole('button', { name: /East Gate/ })).toBeVisible();

  await filters.getByRole('button', { name: 'Resources' }).click();
  await expect(filters.getByRole('button', { name: 'Resources' })).toHaveAttribute('aria-pressed', 'true');
  await expect(targets.getByRole('button', { name: /Iron Creek/ })).toBeVisible();
  await expect(targets.getByRole('button', { name: /East Gate|Broken Fort/ })).toHaveCount(0);
  await targets.getByRole('button', { name: /Iron Creek/ }).click();
  await expect(page.locator('#sheet')).toContainText('80 supplies');
  await page.locator('#sheet [data-act="close"]').click();

  await filters.getByRole('button', { name: 'Threats' }).click();
  await expect(targets.getByRole('button', { name: /Broken Fort/ })).toBeVisible();
  await expect(targets.getByRole('button', { name: /Iron Creek/ })).toHaveCount(0);
});
