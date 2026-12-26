/** Run against a production preview with the release headers. No remote writes. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ root: 'apps/onemore', preview: { host: '127.0.0.1', port: 4198 } });
try {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const url = server.resolvedUrls!.local[0]!;
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
      colorScheme: 'dark',
    });
    const failures: string[] = [];
    let documents = 0;
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('request', (r) => {
      if (r.resourceType() === 'document') documents++;
    });
    // No RPC is needed to try a local proof. Live test explicitly opts in below.
    await page.route('https://**', (r) => {
      failures.push('Unexpected remote request');
      return r.abort();
    });
    await page.goto(url);
    await page.getByRole('link', { name: 'Try a proof', exact: true }).click();
    await page.getByRole('radio').nth(2).check();
    await page.getByText('Sign and verify one answer').click();
    await page.getByText('One answer verified').waitFor();
    const proof = JSON.parse((await page.locator('.demo pre').textContent()) ?? '');
    assert.equal(proof.opening.fund, 2);
    assert.equal(proof.credential.commitments.length, 4);
    assert.equal(proof.openings, undefined);
    assert.equal(JSON.stringify(proof).match(/"salt"/g)?.length, 1);
    await page.getByText('Change the answer').click();
    await page.getByText(/Rejected.*does not match/).waitFor();
    await page.getByText('Reuse the proof').click();
    await page.getByText(/Rejected.*already used/).waitFor();
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    const theme = page.getByRole('switch');
    assert.equal(await theme.getAttribute('aria-checked'), 'true');
    await theme.press('Space');
    assert.equal(await theme.getAttribute('aria-checked'), 'false');
    await page.goBack();
    await page.waitForSelector('.hero');
    const tabs = page.locator('nav a');
    for (const i of [3, 1, 2, 3, 1, 2])
      await tabs.nth(i).evaluate((a) => (a as HTMLAnchorElement).click());
    await page.waitForSelector('#lookup');
    assert.equal(documents, 1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(new URL('/overview/?practice=1', url).href);
    await page.getByLabel('Fund 1 name').fill('Literature');
    await tabs.nth(1).click();
    await page.waitForSelector('input[type=file]');
    await tabs.first().click();
    assert.equal(await page.getByLabel('Fund 1 name').inputValue(), 'Literature');
    assert.equal(await theme.getAttribute('aria-checked'), 'false');
    assert.equal(documents, 2);
    // A damaged link is a link problem, not a connection problem. It must not offer a retry.
    const broken = await browser.newPage();
    await broken.goto(new URL('/receipt/?roundId=0x12', url).href);
    await broken.getByText('This link is incomplete').waitFor();
    assert.equal(await broken.getByRole('button', { name: /again|retry/i }).count(), 0);
    await broken.getByRole('link', { name: 'Check another receipt' }).click();
    await broken.locator('[name=link]').fill('0x' + 'a'.repeat(64));
    await broken.getByRole('button', { name: 'Open receipt' }).click();
    assert.match(
      await broken
        .locator('[name=link]')
        .evaluate((input) => (input as HTMLInputElement).validationMessage),
      /only an ID/,
    );
    await broken.close();
    if (process.argv.includes('--live')) {
      await page.unroute('https://**');
      await tabs.nth(2).click();
      await page.locator('#sample a').first().click();
      await page.getByText(/You are rank 4\. .*rules out First-year/).waitFor({ timeout: 45000 });
      await page.locator('.publication summary').click({ timeout: 45000 });
      await page.getByText('Consent verified').waitFor({ timeout: 90000 });
      const receipt = page.url();
      await page.locator('#share a').click();
      assert.equal(await page.locator('[name=round]').inputValue(), receipt);
      await page.getByRole('button', { name: 'Create request' }).click();
      const question = page.getByRole('link', { name: 'Open on this device instead' });
      const issued = new URL((await question.getAttribute('href'))!);
      assert.equal(
        issued.searchParams.get('application'),
        new URL(receipt).searchParams.get('applicationId'),
      );
      assert.equal(issued.searchParams.get('round'), new URL(receipt).searchParams.get('roundId'));
      await question.click();
      await page.getByText('Add a kit to continue').waitFor();
      await tabs.last().click();
      assert.equal(await question.getAttribute('href'), issued.href);
      assert.equal(documents, 2);
    }
    assert.deepEqual(failures, []);
    console.log(
      'Passed browser journey',
      process.argv.includes('--live')
        ? 'including Base Sepolia registration'
        : 'with external calls blocked',
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
