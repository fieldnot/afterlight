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
  await page.locator('[data-genesislayer="global"]').click();
  await expect(page.locator('#genesisAtlas canvas').first()).toBeVisible();
  await page.locator('[data-atlas="in"]').click();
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
