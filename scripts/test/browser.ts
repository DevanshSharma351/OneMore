/** Run against the production preview or an explicitly selected HTTPS release. No remote writes. */
import assert from 'node:assert/strict';
import { encodePresentation } from '@onemore/credentials/codec';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const siteIndex = process.argv.indexOf('--site');
const site = siteIndex === -1 ? null : new URL(process.argv[siteIndex + 1] ?? '');
if (site && (site.protocol !== 'https:' || site.href !== site.origin + '/'))
  throw new Error('Expected a bare HTTPS origin after --site.');
const server = site
  ? null
  : await preview({ root: 'apps/onemore', preview: { host: '127.0.0.1', port: 4198 } });
try {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const url = site?.href ?? server!.resolvedUrls!.local[0]!;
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
      if (site && new URL(r.request().url()).origin === site.origin) return r.continue();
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
    // Opening an answer in a different browser must strip the fragment but
    // still let the user return the link to the browser that asked.
    const other = await browser.newPage();
    await other.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
    });
    proof.credential.expiresAt = BigInt(proof.credential.expiresAt);
    proof.request.expiresAt = BigInt(proof.request.expiresAt);
    const answer = new URL('/check/#p=' + encodePresentation(proof), url);
    await other.goto(answer.href);
    await other.getByText('Not requested here').waitFor();
    assert.equal(new URL(other.url()).hash, '');
    await other.getByText('Copy answer link').click();
    assert.equal(await other.getByLabel('Copy answer link manually').inputValue(), answer.href);
    assert.equal(await other.evaluate(() => localStorage.length), 0);
    await other.close();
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
  await server?.close();
}
