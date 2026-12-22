import {createHash}       from 'node:crypto';
import {ensureDocsOutput} from '../../util/docsOutput.mjs';
import {expect, test}     from '../../fixtures.mjs';

const PORTAL = '/apps/portal/index.html';

test.use({deviceScaleFactor: 2, viewport: {height: 844, width: 640}});
test.beforeAll(ensureDocsOutput);

/**
 * @summary Prints a picture into the job log, because a green run keeps no report.
 */
async function shoot(page, name, facts = {}, clip) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);

    const bytes  = await page.screenshot({animations: 'disabled', clip, quality: 88, type: 'jpeg'}),
          chunks = bytes.toString('base64').match(/.{1,4096}/g);

    console.log('FRAME', name, JSON.stringify({...facts, chunks: chunks.length, sha: createHash('sha256').update(bytes).digest('hex')}));
    chunks.forEach((chunk, index) => console.log('CHUNK', name, index, chunk))
}

/**
 * @summary Opens the portal with the badge a visitor sees on News.
 */
async function open(page, neuralLink, route) {
    await page.goto(PORTAL + route);
    const app = await neuralLink.connectToApp('Portal');
    await expect(page.locator('.portal-header-toolbar .logo')).toBeVisible({timeout: 20000});
    const found = await app.findInstances({className: 'Portal.view.ViewportStateProvider'}, ['id']);
    await app.modifyStateProvider((Array.isArray(found) ? found[0] : found).id, {blogPostCount: 59});
    await page.waitForTimeout(600);
    return app
}

/**
 * @summary The row as it ships, and the width all its buttons need with nothing hidden.
 */
const measure = page => page.evaluate(() => {
    const toolbar = document.querySelector('.portal-header-toolbar'),
          all     = () => [...toolbar.querySelectorAll('a.neo-button, button.neo-button')].filter(node => node.getBoundingClientRect().width),
          name    = node => node.innerText.trim().replace(/\s+/g, ' ') || node.getAttribute('aria-label'),
          row     = () => {
              const [logo, next] = all(), style = getComputedStyle(next);
              return {
                  buttons : all().map(node => {const box = node.getBoundingClientRect(); return `${name(node)} ${box.width.toFixed(1)}x${Math.round(box.height)}@${box.left.toFixed(1)}`}),
                  count   : all().length,
                  needs   : +(toolbar.clientWidth - (next.getBoundingClientRect().left - logo.getBoundingClientRect().right - parseFloat(style.marginLeft))).toFixed(1),
                  overflow: toolbar.scrollWidth - toolbar.clientWidth
              }
          },
          ships   = row(),
          shown   = document.createElement('style');

    shown.textContent = '.portal-header-toolbar .portal-header-discord {display: flex !important}';
    document.head.append(shown);
    const full = row();
    shown.remove();

    return {ships, full: {count: full.count, needs: full.needs, overflow: full.overflow}, height: Math.round(toolbar.getBoundingClientRect().height)}
});

for (const blocked of [false, true]) {
    test(`widths of the row, ${blocked ? 'fallback font' : 'web font'}`, async ({neuralLink, page}) => {
        if (blocked) {
            await page.route('**/resources/fonts/**', route => route.abort());
            await page.route('**/*fonts.googleapis.com/**', route => route.abort())
        }

        await open(page, neuralLink, '#/examples');

        for (const width of [640, 430, 420, 414, 412, 402, 393, 390, 380, 375, 370, 369, 360, 320]) {
            await page.setViewportSize({height: 844, width});
            await page.waitForTimeout(300);
            const {ships, full, height} = await measure(page);
            console.log('WIDTH', blocked ? 'fallback' : 'web', width, JSON.stringify({height, count: ships.count, needs: ships.needs, overflow: ships.overflow, full, ...([640, 414, 390, 370, 360].includes(width) && {buttons: ships.buttons})}))
        }
    })
}

test('the row on phones and desktop', async ({neuralLink, page}) => {
    await open(page, neuralLink, '#/examples');

    for (const width of [360, 370, 375, 390, 414, 430, 640, 1440]) {
        await page.setViewportSize({height: 844, width});
        await shoot(page, `row-${width}`, {}, {height: 220, width, x: 0, y: 0})
    }
});

for (const [label, width, height, theme] of [['360', 360, 640], ['390', 390, 844], ['390-light', 390, 844, 'neo-theme-neo-light'], ['1440', 1440, 900], ['1440-light', 1440, 900, 'neo-theme-neo-light']]) {
    test(`Connect ${label}`, async ({neuralLink, page}) => {
        if (theme) await page.addInitScript(name => localStorage.setItem('portalTheme', name), theme);
        await page.setViewportSize({height, width});
        await open(page, neuralLink, '#/services');
        const chats = page.locator('.portal-services-component a').filter({hasText: /^(Discord|Slack)$/});
        await expect(chats).toHaveCount(2, {timeout: 20000});

        const links = await chats.evaluateAll(nodes => nodes.map(node => {const box = node.getBoundingClientRect(); return `${node.innerText.trim()} ${Math.round(box.width)}x${Math.round(box.height)}@${Math.round(box.left)},${Math.round(box.top)}`}));
        await shoot(page, `connect-${label}`, {links})
    })
}

for (const [label, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
    test(`the reference, ${label}`, async ({neuralLink, page}) => {
        await page.setViewportSize({height, width});
        await open(page, neuralLink, '#/examples');
        const link = page.locator('.portal-header-toolbar [aria-label="API Reference"]');
        if (await link.count()) await link.click(); else await page.evaluate(() => {location.hash = '#/docs'});
        await expect(page.locator('.reference-content h1').first()).toBeVisible({timeout: 30000});
        await shoot(page, `docs-${label}`, {hash: await page.evaluate(() => location.hash), current: await page.locator('.portal-header-toolbar [aria-current]').evaluateAll(nodes => nodes.map(node => node.innerText.trim()))}, {height: Math.min(height, 844), width, x: 0, y: 0})
    })
}
