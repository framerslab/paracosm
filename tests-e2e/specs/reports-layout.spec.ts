import { test, expect } from '@playwright/test';
import { lookOf, SERVERS } from '../support/frame.js';

const before = process.env.REPORTS_CAPTURE === 'before';
const sizes = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const looks = ['light', 'dark'] as const;

test.use({ baseURL: SERVERS.replay, deviceScaleFactor: 2, reducedMotion: 'reduce', locale: 'en-US' });

for (const viewport of sizes) {
  for (const look of looks) {
    test.describe(`${viewport.width}px, ${look}`, () => {
      test.use({ viewport, colorScheme: look });

      test('a saved report fills the column and keeps its card text readable', async ({ page }, testInfo) => {
        const saved = await page.request.get('/sessions');
        expect(saved.ok()).toBe(true);
        const { sessions } = await saved.json() as { sessions: Array<{ id: string }> };
        expect(sessions).toHaveLength(1);

        await page.goto(`/sim?tab=reports&replay=${encodeURIComponent(sessions[0].id)}`);
        const reject = page.getByRole('button', { name: 'Reject all', exact: true });
        if (await reject.isVisible()) await reject.click();
        const report = page.getByRole('region', { name: 'Turn-by-turn report' });
        await expect(report.locator('#turn-2')).toBeAttached();
        await expect.poll(async () => (await lookOf(page)).light).toBe(look === 'light');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));

        if (before) await report.evaluate(node => node.scrollTo({ top: 0, behavior: 'instant' }));
        else await expect.poll(() => report.evaluate(node => node.scrollTop)).toBe(0);
        if (!before) {
          const head = report.locator('header').first();
          const picker = head.getByRole('button', { name: 'Run', exact: true });
          const download = head.getByRole('button', { name: 'Download the report' });
          await expect.soft(head).toBeVisible();
          const widths = await head.evaluate(node => ({ width: node.clientWidth, content: node.scrollWidth }));
          expect.soft(widths.content, 'the entire report head fits its column').toBe(widths.width);
          await expect(picker).toBeVisible();
          await picker.click();
          const savedRun = head.getByRole('link', { name: /Aria Chen and Dietrich Voss/ });
          await expect(savedRun).toBeVisible();
          const column = (await report.boundingBox())!;
          for (const control of [picker, download, savedRun]) {
            const box = (await control.boundingBox())!;
            expect.soft(box.x).toBeGreaterThanOrEqual(column.x - 1);
            expect.soft(box.x + box.width).toBeLessThanOrEqual(column.x + column.width + 1);
          }
          await savedRun.press('Escape');
          await expect(picker).toBeFocused();
        }

        await page.screenshot({
          path: `test-pictures/reports-layout/${viewport.width}-${look}.png`,
          animations: 'disabled',
        });

        const layout = await report.evaluate(node => {
          const rail = node.parentElement?.querySelector('nav[aria-label="Report sections"]');
          const box = node.getBoundingClientRect();
          const railBox = rail?.getBoundingClientRect();
          const style = getComputedStyle(node);
          const left = box.left + parseFloat(style.paddingLeft);
          const right = box.right - parseFloat(style.paddingRight);
          const desktopRail = railBox && railBox.left >= box.right;
          return {
            width: Math.round(right - left),
            railWidth: desktopRail ? Math.round(railBox.width) : 0,
            gap: desktopRail ? Math.round(railBox.left - right) : 0,
          };
        });

        const tools = report.locator('#toolbox details');
        await tools.locator('summary').click();
        await expect(tools.locator('[data-toolbox-list="page"]')).toBeVisible();
        const cardText = await report.evaluate(node => {
          const cards = node.querySelectorAll('#strip button, #sparklines [class*="card"], #toolbox [data-toolbox-list="page"]');
          const measured = new Set<HTMLElement>();
          for (const card of cards) {
            for (const text of card.querySelectorAll<HTMLElement>('*')) {
              if (text instanceof HTMLElement && text.clientWidth > 0 && text.textContent?.trim() &&
                  Array.from(text.childNodes).some(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())) {
                measured.add(text);
              }
            }
          }
          return Array.from(measured, text => ({
            text: text.textContent?.trim(),
            width: text.clientWidth,
            scrollWidth: text.scrollWidth,
          }));
        });
        const clipped = cardText.filter(({ width, scrollWidth }) => width !== scrollWidth);
        await testInfo.attach('report measurements', {
          body: JSON.stringify({ ...layout, clipped }, null, 2),
          contentType: 'application/json',
        });
        console.log(`Reports ${viewport.width}px ${look}: ${JSON.stringify({ ...layout, clipped })}`);
        expect(cardText.length).toBeGreaterThan(0);
        if (before) return;

        expect.soft(layout).toEqual(viewport.width === 1440
          ? { width: 1236, railWidth: 160, gap: 12 }
          : { width: 358, railWidth: 0, gap: 0 });
        expect.soft(clipped).toEqual([]);
        await expect(report.getByRole('heading', { name: 'Mars Genesis', exact: true })).toBeVisible();
        await expect(report.getByRole('button', { name: 'Download the report' })).toBeAttached();
        const contents = page.getByRole('navigation', { name: 'Report sections', exact: true });
        await expect(contents.getByRole('link')).toHaveText(['Verdict', 'Turns', 'Leaders', 'Tools', 'Sources', 'Details']);
        await expect(report.getByRole('heading', { name: 'Colonies at the end', exact: true })).toBeAttached();
        await expect(report.getByRole('heading', { name: 'Details', exact: true })).toBeAttached();
      });
    });
  }
}
