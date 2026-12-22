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

test('a text that names members of other classes', async ({page}) => {
    const article = await openClass(page, 'Neo.grid.plugin.CellEditing'),
          link    = article.locator('a', {hasText: 'applyRendererOutput'}).first(),
          text    = article.getByText('applyRendererOutput').first(),
          facts   = {crossLinks: await article.locator('a[href*="/member/"]').count(), links: await link.count()};

    await text.evaluate(node => node.scrollIntoView({block: 'center'}));
    await shoot(page, 'links', facts);

    if (facts.links) {
        await link.click();
        await expect(article.locator('h1')).not.toHaveText('Neo.grid.plugin.CellEditing');
        await shoot(page, 'links-opened', {heading: await article.locator('h1').innerText()})
    }
});

for (const id of ['Neo.dialog.Base', 'Neo.grid.Row', 'Neo.button.Base']) {
    test(`the first screen of ${id}`, async ({page}) => {
        const article = await openClass(page, id);

        await shoot(page, id, {examples: await article.locator('.example-link').allInnerTexts()})
    })
}

for (const [label, width, height] of [['wide', 1280, 800], ['phone', 390, 844]]) {
    test(`the team page, ${label}`, async ({page}) => {
        await page.setViewportSize({height, width});
        await page.goto('/apps/portal/index.html#/about-us');

        const role = page.getByText(/Anthropic Claude Opus 5/).first();

        await role.waitFor({timeout: 30000});
        await role.evaluate(node => node.scrollIntoView({block: 'center'}));
        await shoot(page, `team-${label}`, {role: await role.innerText()})
    })
}

test('a dialog that was hidden and is shown again', async ({page}) => {
    await page.setViewportSize({height: 640, width: 1000});
    await page.goto('/examples/dialog/index.html');

    const dialog = page.locator('.neo-dialog');

    // The example opens its dialog at the start, out of the button behind the mask
    await expect(dialog.locator('input[name="name"]')).toBeFocused();
    await page.waitForTimeout(800);
    await shoot(page, 'dialog-open');

    const id     = await dialog.getAttribute('id'),
          worker = page.workers().find(candidate => candidate.url().includes('/worker/App.mjs'));

    await worker.evaluate(id => {Neo.getComponent(id).hide()}, id);
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(500);

    const instance = await worker.evaluate(id => {
        const dialog = Neo.getComponent(id);

        dialog?.show();

        return dialog ? 'alive' : 'destroyed'
    }, id);

    await page.waitForTimeout(1000);
    await shoot(page, 'dialog-shown-again', {dialogs: await dialog.count(), instance})
});
