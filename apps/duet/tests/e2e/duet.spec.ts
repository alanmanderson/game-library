import { test, expect, type Page, type Browser } from '@playwright/test';

async function team(
  browser: Browser,
  options: { turns?: number; bystanders?: number; campaign?: boolean; city?: string } = {},
) {
  const a = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const b = await browser.newContext({ viewport: { width: 320, height: 740 } });
  const fox = await a.newPage();
  const owl = await b.newPage();
  const errors: string[] = [];
  for (const page of [fox, owl]) {
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
  }
  await fox.goto('/');
  await fox.getByLabel('Your name').fill('Fox');
  await fox.getByRole('button', { name: 'Create a private room' }).click();
  await expect(fox.locator('.room-code')).toBeVisible();
  const code = (await fox.locator('.room-code').textContent())!;
  await owl.goto(`/?room=${code}`);
  await owl.getByLabel('Your name').fill('Owl');
  await owl.getByRole('button', { name: 'Join your partner' }).click();
  await expect(fox.getByText('Your team is ready.')).toBeVisible();
  if (options.turns !== undefined) {
    await fox.getByRole('button', { name: 'Custom Set your own turn budget' }).click();
    await fox
      .getByRole('combobox', { name: 'Turns', exact: true })
      .selectOption(String(options.turns));
    await expect(owl.getByRole('combobox', { name: 'Turns', exact: true })).toHaveValue(
      String(options.turns),
    );
    if (options.bystanders !== undefined) {
      await fox
        .getByRole('combobox', { name: 'Bystander tokens', exact: true })
        .selectOption(String(options.bystanders));
      await expect(
        owl.getByRole('combobox', { name: 'Bystander tokens', exact: true }),
      ).toHaveValue(String(options.bystanders));
    }
  }
  if (options.city) {
    await fox.getByRole('button', { name: 'City mission Choose an official city budget' }).click();
    await fox.getByLabel('City mission', { exact: true }).selectOption(options.city);
    await expect(owl.getByLabel('City mission', { exact: true })).toHaveValue(options.city);
  }
  let campaignCode: string | null = null;
  if (options.campaign) {
    await fox.getByText('Play a mission campaign', { exact: true }).click();
    await fox.getByRole('button', { name: 'Start a campaign', exact: true }).click();
    await expect(fox.getByLabel('Save your campaign code')).toBeVisible();
    campaignCode = await fox.getByLabel('Save your campaign code').inputValue();
    await expect(owl.getByLabel('Save your campaign code')).toHaveValue(campaignCode);
    await expect(fox.locator('#city-mission option[value="cairo"]')).toBeDisabled();
  }
  await fox.getByRole('button', { name: 'Start the mission' }).click();
  await expect(fox.locator('.word-card')).toHaveCount(25);
  await expect(owl.locator('.word-card')).toHaveCount(25);
  return {
    fox,
    owl,
    code,
    campaignCode,
    errors,
    close: async () => {
      await a.close();
      await b.close();
    },
  };
}

async function key(page: Page) {
  await page.getByRole('button', { name: 'My secret key', exact: true }).click();
  return page.locator('.word-card').evaluateAll((cards) =>
    cards.map((card) => ({
      index: Number(card.getAttribute('data-index')),
      word: card.getAttribute('data-word')!,
      role: card.classList.contains('key-agent')
        ? 'agent'
        : card.classList.contains('key-assassin')
          ? 'assassin'
          : 'bystander',
      found: card.classList.contains('resolved'),
    })),
  );
}

async function clue(page: Page) {
  await page.getByRole('textbox', { name: 'Clue word' }).fill('Together');
  await page.getByLabel('Clue number').selectOption('1');
  await page.getByRole('button', { name: 'Send clue' }).click();
  await expect(page.locator('.current-clue strong')).toHaveText('Together');
}

async function guess(page: Page, index: number) {
  await page.getByRole('button', { name: 'Field board', exact: true }).click();
  await page.locator(`.word-card[data-index="${index}"]`).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm guess' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
}

test('two phones complete a campaign city, reconnect, replay, and resume in a new room', async ({
  browser,
}) => {
  const { fox, owl, code, campaignCode, errors, close } = await team(browser, { campaign: true });
  try {
    const firstKey = await key(fox);
    expect(firstKey.filter((card) => card.role === 'agent')).toHaveLength(9);
    const otherKey = await key(owl);
    expect(otherKey.filter((card) => card.role === 'agent')).toHaveLength(9);
    expect(otherKey).not.toEqual(firstKey);
    await owl.getByRole('button', { name: 'Field board', exact: true }).click();
    await fox.getByRole('textbox', { name: 'Clue word' }).fill(firstKey[0].word);
    await fox.getByRole('button', { name: 'Send clue' }).click();
    await expect(fox.locator('.inline-error')).toContainText('still on the board');
    const alertBox = await fox.locator('.inline-error').boundingBox();
    const formBox = await fox.locator('.clue-form').boundingBox();
    expect(alertBox!.y + alertBox!.height).toBeLessThanOrEqual(formBox!.y);
    await clue(fox);
    await expect(owl.getByRole('button', { name: 'End turn' })).toBeDisabled();
    const first = firstKey.find((card) => card.role === 'agent')!;
    const trigger = owl.locator(`.word-card[data-index="${first.index}"]`);
    await trigger.focus();
    await owl.keyboard.press('Enter');
    await expect(owl.getByRole('dialog')).toBeVisible();
    await owl.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await guess(owl, first.index);
    await expect(fox.locator(`.word-card[data-index="${first.index}"]`)).toHaveClass(/resolved/);
    await expect(owl.locator('.mission-status')).toContainText('1');
    await owl.getByRole('button', { name: 'End turn' }).click();
    await expect(owl.getByRole('textbox', { name: 'Clue word' })).toBeVisible();
    await fox.reload();
    await expect(fox.locator('.room-chip')).toContainText(code);
    await expect(fox.locator(`.word-card[data-index="${first.index}"]`)).toHaveClass(/resolved/);
    await expect(fox.locator('.error-toast')).toHaveCount(0);
    await fox.getByRole('button', { name: 'Leave room', exact: true }).click();
    await fox.getByRole('dialog').getByRole('button', { name: 'Leave room', exact: true }).click();
    await fox.getByRole('button', { name: 'Join a room', exact: true }).click();
    await fox.getByLabel('Your name').fill('Fox');
    await fox.getByLabel('Room code', { exact: true }).fill(code);
    await fox.getByRole('button', { name: 'Join your partner' }).click();
    await expect(fox.locator(`.word-card[data-index="${first.index}"]`)).toHaveClass(/resolved/);

    for (let turn = 0; turn < 3; turn++) {
      if (await fox.getByText('Mission accomplished.', { exact: true }).isVisible()) break;
      const giver = (await fox.getByRole('textbox', { name: 'Clue word' }).isVisible()) ? fox : owl;
      const guesser = giver === fox ? owl : fox;
      const targets = (await key(giver)).filter((card) => card.role === 'agent' && !card.found);
      await clue(giver);
      for (const target of targets) {
        await guess(guesser, target.index);
        await expect(guesser.locator(`.word-card[data-index="${target.index}"]`)).toHaveClass(
          /resolved/,
        );
      }
    }
    await expect(fox.getByText('Mission accomplished.', { exact: true })).toBeVisible();
    await expect(owl.getByText('Mission accomplished.', { exact: true })).toBeVisible();
    await expect(fox.locator('.campaign-result')).toContainText('Prague completed');
    await expect(owl.locator('.campaign-result')).toContainText('progress saved');
    await fox.getByRole('button', { name: 'Reveal keys' }).click();
    await fox.getByLabel('Revealed key').selectOption('other');
    await expect(fox.getByLabel('Revealed key')).toHaveValue('other');
    await expect(fox.locator(`.word-card[data-index="${first.index}"]`)).toHaveClass(
      new RegExp(`key-${otherKey[first.index].role}`),
    );
    await fox.getByRole('button', { name: 'Play again' }).click();
    await expect(
      fox.getByRole('button', { name: 'Waiting for partner…', exact: true }),
    ).toBeDisabled();
    await owl.getByRole('button', { name: 'Accept next mission' }).click();
    await expect(fox.getByText('Your team is ready.')).toBeVisible();
    await expect(owl.getByText('Your team is ready.')).toBeVisible();
    await expect(fox.locator('#city-mission option[value="cairo"]')).toBeEnabled();
    await fox.getByLabel('City mission', { exact: true }).selectOption('cairo');
    await expect(owl.getByLabel('City mission', { exact: true })).toHaveValue('cairo');
    const fresh = await browser.newContext({ viewport: { width: 375, height: 667 } });
    try {
      const returning = await fresh.newPage();
      await returning.goto('/');
      await returning.getByLabel('Your name').fill('Returning Fox');
      await returning.getByRole('button', { name: 'Create a private room' }).click();
      await returning.getByText('Play a mission campaign', { exact: true }).click();
      await returning.getByLabel('Saved campaign code', { exact: true }).fill(campaignCode!);
      await returning.getByRole('button', { name: 'Resume campaign', exact: true }).click();
      await expect(returning.getByLabel('Save your campaign code')).toHaveValue(campaignCode!);
      await expect(returning.locator('.campaign-card')).toContainText('1 /');
      await expect(returning.locator('#city-mission option[value="cairo"]')).toBeEnabled();
    } finally {
      await fresh.close();
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('bystanders belong to one player; assassins lose; phone layouts do not overflow', async ({
  browser,
}) => {
  const { fox, owl, code, errors, close } = await team(browser);
  try {
    const foxKey = await key(fox);
    const owlKey = await key(owl);
    const target = foxKey.find(
      (card, i) => card.role === 'bystander' && owlKey[i].role === 'agent',
    )!;
    await clue(fox);
    await guess(owl, target.index);
    await expect(owl.locator(`.word-card[data-index="${target.index}"]`)).toContainText('YOU');
    await expect(owl.getByRole('textbox', { name: 'Clue word' })).toBeVisible();
    await clue(owl);
    await guess(fox, target.index);
    await expect(fox.locator(`.word-card[data-index="${target.index}"]`)).toHaveClass(/resolved/);
    await expect(fox.locator(`.word-card[data-index="${target.index}"] .found-label`)).toHaveText(
      'YOU',
    );
    await expect(owl.locator(`.word-card[data-index="${target.index}"] .found-label`)).toHaveText(
      'PARTNER',
    );
    await fox.getByRole('button', { name: 'End turn' }).click();

    for (const page of [fox, owl]) {
      const size = await page.evaluate(() => ({
        document: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        cardOverflow: [...document.querySelectorAll('.word-card > strong')].some(
          (el) => el.scrollWidth > el.clientWidth + 1,
        ),
      }));
      expect(size.document).toBeLessThanOrEqual(size.viewport);
      expect(size.cardOverflow).toBe(false);
    }
    await owl.getByRole('button', { name: 'Larger words' }).click();
    await expect(owl.locator('.word-grid')).toHaveClass(/large-words/);
    expect(
      await owl
        .locator('.word-card > strong')
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(12);
    await owl.getByRole('button', { name: 'Larger words' }).click();

    const intruderContext = await browser.newContext();
    try {
      const intruder = await intruderContext.newPage();
      await intruder.goto(`/?room=${code}`);
      await intruder.getByLabel('Your name').fill('Third');
      await intruder.getByRole('button', { name: 'Join your partner' }).click();
      await expect(intruder.getByRole('alert')).toContainText('already has two players');
    } finally {
      await intruderContext.close();
    }

    await clue(fox);
    const assassin = foxKey.find((card) => card.role === 'assassin')!;
    await guess(owl, assassin.index);
    await expect(fox.getByText('A mission worth another try.', { exact: true })).toBeVisible();
    await expect(owl.getByText('A mission worth another try.', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('found tiles show the guesser and retain original private roles on both phones', async ({
  browser,
}) => {
  const { fox, owl, errors, close } = await team(browser);
  try {
    await owl.emulateMedia({ reducedMotion: 'reduce' });
    const foxKey = await key(fox);
    const owlKey = await key(owl);
    const originalColors = await owl
      .locator('.word-card')
      .evaluateAll((cards) => cards.map((card) => getComputedStyle(card).backgroundColor));
    const icons = { agent: 'fingerprint', bystander: 'user-round', assassin: 'skull' };
    await clue(fox);
    for (const role of ['agent', 'bystander', 'assassin'] as const) {
      const target = foxKey.find((card, i) => card.role === 'agent' && owlKey[i].role === role)!;
      await guess(owl, target.index);
      const mine = owl.locator(`.word-card[data-index="${target.index}"]`);
      const partners = fox.locator(`.word-card[data-index="${target.index}"]`);
      await expect(mine.locator('.found-label')).toHaveText('YOU');
      await expect(partners.locator('.found-label')).toHaveText('PARTNER');
      await expect(mine).not.toHaveClass(/key-/);
      await owl.getByRole('button', { name: 'My secret key', exact: true }).click();
      await expect(mine).toHaveClass(new RegExp(`key-${role}`));
      await expect(mine).toHaveAccessibleName(
        `${target.word}, agent found by you, ${role} on your key`,
      );
      await expect(mine.locator(`.card-top .lucide-${icons[role]}`)).toBeVisible();
      await expect(mine).toHaveCSS('background-color', originalColors[target.index]);
      await expect(mine).toHaveAttribute('aria-disabled', 'true');
      expect(
        await mine
          .locator('.card-bottom')
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
      ).toBe(true);
    }

    await owl.getByRole('button', { name: 'End turn' }).click();
    await clue(owl);
    const reverseTarget = owlKey.find(
      (card, i) => card.role === 'agent' && foxKey[i].role === 'assassin',
    )!;
    await guess(fox, reverseTarget.index);
    await fox.reload();
    await owl.reload();
    await expect(
      fox.locator(`.word-card[data-index="${reverseTarget.index}"] .found-label`),
    ).toHaveText('YOU');
    await expect(
      owl.locator(`.word-card[data-index="${reverseTarget.index}"] .found-label`),
    ).toHaveText('PARTNER');
    await fox.getByRole('button', { name: 'My secret key', exact: true }).click();
    await expect(
      fox.locator(`.word-card[data-index="${reverseTarget.index}"]`),
    ).toHaveAccessibleName(`${reverseTarget.word}, agent found by you, assassin on your key`);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('small-phone help is keyboard accessible and the landing page works without third-party requests', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== new URL(baseURL!).hostname)
      requests.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(requests).toEqual([]);
});

test('sudden death never asks a completed guesser for more clues', async ({ browser }) => {
  const { fox, owl, errors, close } = await team(browser, { turns: 1 });
  try {
    const targets = (await key(fox)).filter((card) => card.role === 'agent');
    const otherTargets = await key(owl);
    await clue(fox);
    for (const target of targets) {
      await guess(owl, target.index);
      await expect(owl.locator(`.word-card[data-index="${target.index}"]`)).toHaveClass(/resolved/);
    }
    await expect(owl.locator('.turn-banner')).toContainText('SUDDEN DEATH');
    await expect(owl.locator('.notice')).toContainText(
      'No more clues; your partner makes the remaining guesses.',
    );
    await expect(owl.getByText('Keep giving clues for yours.')).toHaveCount(0);
    await expect(owl.getByRole('textbox', { name: 'Clue word' })).toHaveCount(0);
    for (const target of otherTargets.filter(
      (card) => card.role === 'agent' && !targets.some((t) => t.index === card.index),
    )) {
      await guess(fox, target.index);
    }
    await expect(fox.getByText('Mission accomplished.', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('board-first layout keeps the complete board, clue and budgets on a small phone', async ({
  browser,
}) => {
  const { fox, owl, errors, close } = await team(browser, { city: 'cairo' });
  try {
    for (const page of [fox, owl]) {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo(0, 0);
      });
      const board = await page.locator('.word-grid').boundingBox();
      expect(board!.y).toBeLessThan(235);
      expect(board!.y + board!.height).toBeLessThanOrEqual(667);
      await expect(page.locator('.bystander-budget')).toContainText('5');
      await expect(page.locator('.bystander-budget')).toBeInViewport();
    }
    const form = await fox.locator('.clue-form').boundingBox();
    expect(form!.y + form!.height).toBeLessThanOrEqual(667);
    await clue(fox);
    await owl.evaluate(() => window.scrollTo(0, 0));
    const signal = await owl.locator('.current-clue').boundingBox();
    const board = await owl.locator('.word-grid').boundingBox();
    expect(signal!.y + signal!.height).toBeLessThan(board!.y);
    expect(board!.y + board!.height).toBeLessThanOrEqual(667);
    await owl.getByRole('button', { name: 'Previous clues', exact: true }).click();
    await expect(owl.getByRole('dialog')).toContainText('Together');
    await owl.keyboard.press('Escape');
    await expect(owl.getByRole('button', { name: 'Previous clues', exact: true })).toBeFocused();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('mobile budgets explain the extra bystander cost and last-token risk', async ({ browser }) => {
  const { fox, owl, errors, close } = await team(browser, { turns: 3, bystanders: 0 });
  try {
    await expect(owl.locator('.budget-warning')).toContainText('costs 2 time tokens');
    const target = (await key(fox)).find((card) => card.role === 'bystander')!;
    await clue(fox);
    await guess(owl, target.index);
    await expect(fox.locator('.budget-warning')).toContainText('one more mistake ends');
    await expect(owl.locator('.budget-warning')).toContainText('one more mistake ends');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});
