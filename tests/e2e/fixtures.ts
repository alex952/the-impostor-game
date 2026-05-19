import type { Browser, BrowserContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';

const APP_URL = 'http://localhost:5173';

export interface JoinedSession {
  host: Page;
  hostContext: BrowserContext;
  joiners: Page[];
  joinerContexts: BrowserContext[];
  code: string;
}

interface ContextWithPage {
  context: BrowserContext;
  page: Page;
}

async function newPage(browser: Browser): Promise<ContextWithPage> {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { context, page };
}

async function createHost(
  browser: Browser,
  hostName: string
): Promise<{
  context: BrowserContext;
  page: Page;
  code: string;
}> {
  const { context, page } = await newPage(browser);
  await page.goto(APP_URL);
  await page.getByTestId('landing-start').click();

  await expect(page.getByTestId('screen-create-game')).toBeVisible();
  await page.getByLabel('Your name').fill(hostName);
  await page.getByRole('button', { name: 'Create' }).click();

  await expect(page.getByTestId('screen-lobby')).toBeVisible();
  const codeText = (await page.getByTestId('lobby-code').textContent()) ?? '';
  const code = codeText.trim();
  if (code === '') {
    throw new Error('Lobby code did not render');
  }
  return { context, page, code };
}

async function joinAs(browser: Browser, code: string, name: string): Promise<ContextWithPage> {
  const { context, page } = await newPage(browser);
  await page.goto(`${APP_URL}?code=${code}`);
  await expect(page.getByTestId('screen-join-game')).toBeVisible();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByTestId('screen-lobby')).toBeVisible();
  return { context, page };
}

/**
 * Open `count` browser contexts. The first is the host; the rest join via
 * the code. Returns once every context has landed on the lobby screen.
 */
export async function createHostAndJoiners(
  browser: Browser,
  count: number
): Promise<JoinedSession> {
  if (count < 3) {
    throw new Error('Need at least 3 players to start a game');
  }

  const hostBundle = await createHost(browser, 'Holly');
  const joinerNames = ['Pat', 'Riley', 'Sam', 'Alex', 'Jess', 'Kai', 'Morgan'].slice(0, count - 1);

  const joinerBundles: ContextWithPage[] = [];
  for (const name of joinerNames) {
    const bundle = await joinAs(browser, hostBundle.code, name);
    joinerBundles.push(bundle);
  }

  return {
    host: hostBundle.page,
    hostContext: hostBundle.context,
    joiners: joinerBundles.map((b) => b.page),
    joinerContexts: joinerBundles.map((b) => b.context),
    code: hostBundle.code
  };
}

export async function closeSession(session: JoinedSession): Promise<void> {
  await Promise.all([session.hostContext.close(), ...session.joinerContexts.map((c) => c.close())]);
}
