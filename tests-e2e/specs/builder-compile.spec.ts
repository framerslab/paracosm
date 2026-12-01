import { expect, test } from '@playwright/test';

const SERVER = 'http://127.0.0.1:3485';
const COMPILE = '/api/quickstart/compile-from-seed';
const brief = 'A coastal research station must decide whether to repair its damaged breakwater before the next storm or move its fuel depot inland. The port director balances the safety of the crews, the cost of lost access and the time needed to supply the clinics.'.repeat(2);

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The compile fixture uses its own server.');

test('fresh, cached and resumed jobs preserve the pick and Watch', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${100 + info.retry}` },
  });
  const second = await browser.newContext({ baseURL: SERVER });
  try {
    const page = await context.newPage();
    await page.goto('/sim');
    expect(await context.cookies()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'paracosm_visitor' }),
    ]));
    expect((await page.request.post('/scenario/switch', { data: { id: 'atlas-lab' } })).ok()).toBe(true);
    await page.reload();
    await page.getByRole('button', { name: /^Start Atlas Lab:/ }).click();
    await page.waitForURL(url => url.searchParams.get('tab') === 'sim');
    const complete = page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Complete\./ });
    await expect(complete).toBeVisible();
    const selected = async () => (await (await page.request.get('/scenarios')).json()).active;
    const watch = async () => (await (await page.request.get('/results')).json()).runKey;
    const limits = async () => (await (await page.request.get('/rate-limit')).json());
    const before = [await selected(), await watch(), (await limits()).remaining];
    expect(before).toEqual(['atlas-lab', expect.any(String), 0]);
    expect((await limits()).compile).toMatchObject({ limit: 5, remaining: 5, resetAt: expect.any(Number) });

    const data = { seedText: brief, readBeforeLoad: true };
    const submitted = await page.request.post(COMPILE, { data });
    expect(submitted.status()).toBe(202);
    const { jobId } = await submitted.json();
    expect(await (await page.request.post(COMPILE, { data })).json()).toMatchObject({ jobId });

    const otherPage = await second.newPage();
    await otherPage.goto('/sim');
    const poll = { jobId, readBeforeLoad: true };
    expect((await otherPage.request.post(`${COMPILE}/status`, { data: poll })).status()).toBe(404);
    expect((await page.request.post(`${COMPILE}/status`, { data: { jobId } })).status()).toBe(404);
    await expect.poll(async () => (await (await page.request.post(`${COMPILE}/status`, { data: poll })).json()).status).toBe('done');
    const cached = await page.request.post(COMPILE, { data });
    expect(cached.status()).toBe(200);
    const { scenarioId } = await cached.json();
    expect(scenarioId).toBe('harbour-evacuation');
    expect((await otherPage.request.get(`/scenarios/${scenarioId}`)).status()).toBe(404);
    expect([await selected(), await watch(), (await limits()).remaining]).toEqual(before);
    expect((await limits()).compile.remaining).toBe(4);
    await expect(complete).toBeVisible();

    expect((await page.request.post('/scenario/switch', { data: { id: scenarioId } })).ok()).toBe(true);
    expect(await selected()).toBe(scenarioId);
  } finally {
    await context.close();
    await second.close();
  }
});
