import {createHash}       from 'node:crypto';
import {ensureDocsOutput} from '../../util/docsOutput.mjs';
import {expect, test}     from '../../fixtures.mjs';

const REFERENCE = '/docs/index.html?theme=neo-theme-neo-dark#/reference/';

test.use({deviceScaleFactor: 2, viewport: {height: 800, width: 1280}});
test.beforeAll(ensureDocsOutput);

/**
 * @summary Prints a picture into the job log, because a green run keeps no report.
 */
async function shoot(page, name, facts = {}, clip) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);

    const bytes  = await page.screenshot({animations: 'disabled', clip, quality: 88, type: 'jpeg'}),
          chunks = bytes.toString('base64').match(/.{1,4096}/g);

    console.log('FRAME', name, JSON.stringify({...facts, chunks: chunks.length, sha: createHash('sha256').update(bytes).digest('hex')}));
    chunks.forEach((chunk, index) => console.log('CHUNK', name, index, chunk))
}

async function openClass(page, id) {
    await page.goto(REFERENCE + id);
    await expect(page.locator('.docs-shell .reference-content h1')).toHaveText(id);

    return page.locator('.docs-shell .reference-content')
}

for (const [label, width, height] of [['wide', 1440, 900], ['phone', 390, 844]]) {
    test(`the grid's examples, ${label}`, async ({page}) => {
        await page.setViewportSize({height, width});

        const article = await openClass(page, 'Neo.grid.Container'),
              links   = article.locator('.example-link'),
              fold    = article.locator('.more-examples'),
              first   = article.locator('[id$="__sec-configs"], h2').first(),
              top     = async () => Math.round((await first.boundingBox()).y),
              seen    = async () => (await Promise.all((await links.all()).map(link => link.isVisible()))).filter(Boolean).length;

        await shoot(page, `grid-${label}`, {configsAt: await top(), links: await links.count(), visible: await seen()});

        if (width < 500) {
            await links.first().evaluate(node => node.scrollIntoView({block: 'center'}));
            await shoot(page, `grid-${label}-links`)
        }

        if (await fold.count()) {
            const place  = async () => fold.locator('summary').evaluate(node => {const box = node.getBoundingClientRect(), row = node.closest('.class-examples').getBoundingClientRect(); return [box.x - row.x, box.y - row.y].map(Math.round)}),
                  height = async () => article.locator('.class-examples').evaluate(node => Math.round(node.getBoundingClientRect().height)),
                  before = {height: await height(), summary: await place()};

            await fold.locator('summary').click();
            await shoot(page, `grid-${label}-open`, {before, configsAt: await top(), height: await height(), summary: await place(), visible: await seen()});

            await page.evaluate(() => {location.hash = '#/reference/Neo.scheduler.Container'});
            await expect(article.locator('h1')).toHaveText('Neo.scheduler.Container');
            await shoot(page, `scheduler-${label}`, {open: await fold.evaluate(node => node.open), visible: await seen()})
        }
    })
}

for (const id of ['Neo.dialog.Base', 'Neo.grid.Row', 'Neo.component.Label', 'Neo.tab.header.Button']) {
    test(`the first screen of ${id}`, async ({page}) => {
        const article = await openClass(page, id);

        await shoot(page, id, {examples: await article.locator('.example-link').allInnerTexts()})
    })
}

test('the ui control of the split button example', async ({page}) => {
    page.setDefaultTimeout(15000);
    await page.goto('/examples/button/split/index.html');

    const field = page.locator('.neo-combobox').first(),
          read  = () => page.evaluate(() => [...new Set([...document.querySelectorAll('[class*="object"], [class*="-secondary"], [class*="-primary"]')].flatMap(node => [...node.classList]).filter(cls => /object|secondary|primary/i.test(cls)))]);

    await field.waitFor();
    const before = await read();
    let step = 'open';

    try {
        await field.locator('.neo-field-trigger').last().click();
        step = 'pick';
        await page.locator('.neo-list-item', {hasText: 'primary'}).first().click();
        step = 'done'
    } catch (error) {
        step += ' ' + error.message.split('\n')[0]
    }

    await page.waitForTimeout(500);
    await shoot(page, 'split-ui', {step, before, after: await read(), field: (await field.innerHTML()).slice(0, 600)})
});
