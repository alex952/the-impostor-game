import { expect, test, type Page } from '@playwright/test';
import { closeSession, createHostAndJoiners, type JoinedSession } from './fixtures.js';

const ROUND_ANSWERS = ['apple', 'banana', 'cherry'] as const;

async function waitForAllOnScreen(pages: Page[], testid: string): Promise<void> {
  await Promise.all(
    pages.map(async (p) => {
      await expect(p.getByTestId(testid)).toBeVisible({ timeout: 15_000 });
    })
  );
}

async function submitAnswer(page: Page, answer: string): Promise<void> {
  await page.getByTestId('answer-entry-input').fill(answer);
  await page.getByTestId('answer-entry-submit-button').click();
  // Do not assert on the submitted badge: once the last player submits the
  // server transitions everyone to `showing_answers` and the badge never
  // renders for that player. The subsequent waitForAllOnScreen call is the
  // real progression check.
}

async function readySignal(page: Page): Promise<void> {
  await page.getByTestId('show-answers-ready-button').click();
}

async function pickAndLockVote(page: Page): Promise<void> {
  const picker = page.getByTestId('vote-picker');
  await expect(picker).toBeVisible();
  const firstChip = picker.locator('[data-testid^="vote-chip-"]').first();
  await firstChip.click();
  await page.getByTestId('vote-lock-button').click();
}

test.describe('happy path', () => {
  let session: JoinedSession | null = null;

  test.afterEach(async () => {
    if (session !== null) {
      await closeSession(session);
      session = null;
    }
  });

  test('three players complete a round end to end', async ({ browser }) => {
    test.setTimeout(90_000);

    session = await createHostAndJoiners(browser, 3);
    const allPages: Page[] = [session.host, ...session.joiners];

    // 2. Every lobby should show three players.
    for (const page of allPages) {
      const roster = page.getByTestId('lobby-roster');
      await expect(roster).toBeVisible();
      await expect(roster.locator('> *')).toHaveCount(3, { timeout: 10_000 });
    }

    // 3. Host starts the game.
    await session.host.getByTestId('lobby-start-button').click();

    // 4. Everyone lands on answer entry.
    await waitForAllOnScreen(allPages, 'screen-answer-entry');

    // 5. Each player submits an answer.
    for (let i = 0; i < allPages.length; i += 1) {
      const page = allPages[i];
      const answer = ROUND_ANSWERS[i];
      if (page === undefined || answer === undefined) {
        throw new Error('Unexpected missing page or answer');
      }
      await submitAnswer(page, answer);
    }

    // 6. Everyone lands on show answers.
    await waitForAllOnScreen(allPages, 'screen-show-answers');

    // 7. Each player signals ready to vote.
    for (const page of allPages) {
      await readySignal(page);
    }

    // 8. Everyone lands on vote.
    await waitForAllOnScreen(allPages, 'screen-vote');

    // 9. Each player picks a non-self suspect and locks in.
    for (const page of allPages) {
      await pickAndLockVote(page);
    }

    // 10. Everyone lands on reveal.
    await waitForAllOnScreen(allPages, 'screen-reveal');

    // The reveal screen first shows a countdown; wait for the impostor name to appear.
    for (const page of allPages) {
      await expect(page.getByTestId('reveal-impostor-name')).toBeVisible({ timeout: 15_000 });
    }

    // 11. The impostor's name is shown in the reveal text on every device.
    const hostImpostorText =
      (await session.host.getByTestId('reveal-impostor-name').textContent()) ?? '';
    expect(hostImpostorText).toMatch(/was the impostor$/u);

    for (const page of session.joiners) {
      const text = (await page.getByTestId('reveal-impostor-name').textContent()) ?? '';
      expect(text).toBe(hostImpostorText);
    }

    // 12. The scoreboard renders with three rows.
    for (const page of allPages) {
      const scoreboard = page.getByTestId('scoreboard');
      await expect(scoreboard).toBeVisible();
      await expect(scoreboard.getByTestId('scoreboard-row')).toHaveCount(3);
    }
  });
});
