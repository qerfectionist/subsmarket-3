import { expect, test, type Page, type Route } from "@playwright/test";
import {
  openCreateKind,
  fillCreateField,
  goToCreateStep,
  revealPayout,
} from "./create-family-helpers";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";

test.use({
  deviceScaleFactor: 1,
  isMobile: true,
  viewport: { width: 390, height: 844 }
});

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.request.post(`${apiUrl}/api/catalog/import-family-services`);
  await page.addInitScript(() => {
    window.localStorage.clear();
    const trackedWindow = window as typeof window & { __pendingFetches?: number };
    trackedWindow.__pendingFetches = 0;
    const originalFetch = window.fetch.bind(window);
    window.fetch = (...args) => {
      trackedWindow.__pendingFetches = (trackedWindow.__pendingFetches ?? 0) + 1;
      return originalFetch(...args).finally(() => {
        trackedWindow.__pendingFetches = Math.max(
          0,
          (trackedWindow.__pendingFetches ?? 1) - 1
        );
      });
    };
  });
  page.on("dialog", (dialog) => dialog.accept());
});

test.afterEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
});

async function openCreate(page: Page) {
  await openNav(page, 2);
  await openCreateKind(page, "subscription");
}

async function openNav(page: Page, index: number) {
  const labels = ["Маркет", "Мои", "Создать", "Заявки"] as const;
  const nav = page.getByRole("navigation", { name: "Главная навигация" });
  const button = index === 2
    ? page.locator(".subs-dock-create").getByRole("button", { name: labels[index], exact: true })
    : nav.getByRole("button", { name: labels[index], exact: true });
  await button.evaluate((element) => (element as HTMLElement).click());
  await waitForNetworkQuiet(page);
  await expect(navScreenLocator(page, index)).toBeVisible();
}

function navScreenLocator(page: Page, index: number) {
  switch (index) {
    case 0:
      return page.getByTestId("market-screen");
    case 1:
      return page.getByTestId("my-screen");
    case 3:
      return page.getByTestId("actions-screen");
    case 2:
      return page.getByTestId("create-home");
    default:
      return page.locator(".native-screen, .home-page");
  }
}

async function waitForNetworkQuiet(page: Page) {
  for (let index = 0; index < 30; index += 1) {
    const pending = await page.evaluate(
      () => (window as typeof window & { __pendingFetches?: number }).__pendingFetches ?? 0
    );
    if (pending === 0) {
      await page.waitForTimeout(100);
      const stillPending = await page.evaluate(
        () =>
          (window as typeof window & { __pendingFetches?: number })
            .__pendingFetches ?? 0
      );
      if (stillPending === 0) {
        return;
      }
    }
    await page.waitForTimeout(50);
  }
}

test("payout step leads one question at a time: bank, phone, name, chat", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await goToCreateStep(page, "payout");
  const phone = page.getByTestId("create-payment-phone-input");
  const name = page.getByTestId("create-recipient-name-input");
  const chat = page.getByTestId("create-chat-telegram");
  const submit = page.getByTestId("create-family-submit");

  // Kaspi and Telegram are selected by default so phone and chat are immediately active; name stays locked.
  await expect(page.getByTestId("create-bank-kaspi")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("create-bank-kaspi")).toBeEnabled();
  await expect(phone).toBeEnabled();
  await expect(name).toBeDisabled();
  await expect(chat).toBeEnabled();
  await expect(chat).toHaveAttribute("aria-checked", "true");

  // Swiping horizontally across the bank segmented control switches the active bank cleanly.
  // Telegram is preselected but not linked yet, so only the bank counts as answered.
  const payoutBar = page.getByTestId("create-progress-payout");
  await expect(payoutBar).toHaveAttribute("data-fill", "1");
  const bankSegment = page.locator('div[aria-label="Банк"]');
  await bankSegment.scrollIntoViewIfNeeded();
  const bankBox = await bankSegment.boundingBox();
  if (!bankBox) throw new Error("Bank segmented control has no bounding box");
  await page.mouse.move(bankBox.x + bankBox.width * 0.16, bankBox.y + bankBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(bankBox.x + bankBox.width * 0.84, bankBox.y + bankBox.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("create-bank-freedom")).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("create-bank-halyk").evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("create-bank-halyk")).toHaveAttribute("aria-checked", "true");
  await expect(payoutBar).toHaveAttribute("data-fill", "1");
  await expect(phone).toBeEnabled();
  await expect(name).toBeDisabled();

  // The name wakes up once the ten digits are in.
  await phone.fill("+77001234567");
  await expect(name).toBeEnabled();

  // «(!) Зачем указывать имя» by the «Получатель» caption opens its answer in a tooltip.
  const nameInfo = page.getByTestId("create-name-info-panel");
  await expect(nameInfo).toHaveCount(0);
  await page.getByTestId("create-name-info").click();
  await expect(nameInfo).toBeVisible();
  await expect(page.getByTestId("create-name-info-text")).toContainText("уверен, что платит именно вам");
  await page.getByTestId("create-name-info").click();
  await expect(nameInfo).toHaveCount(0);

  // Swiping across the chat segmented control switches from Telegram to «Без чата» cleanly.
  const chatSegment = page.locator('div[aria-label="Чат семьи"]');
  await chatSegment.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const chatBox = await chatSegment.boundingBox();
  if (!chatBox) throw new Error("Chat segmented control has no bounding box");
  await page.mouse.move(chatBox.x + chatBox.width * 0.16, chatBox.y + chatBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(chatBox.x + chatBox.width * 0.84, chatBox.y + chatBox.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("create-chat-none")).toHaveAttribute("aria-checked", "true");
  await expect(submit).toBeEnabled();
  await expect(payoutBar).toHaveAttribute("data-fill", "3");
  // Back to Telegram: the group has to be linked first, so the button waits again.
  await chat.evaluate((element) => (element as HTMLElement).click());
  await expect(chat).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("create-payout-connect-telegram")).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.getByTestId("create-chat-none").evaluate((element) => (element as HTMLElement).click());
  await expect(submit).toBeEnabled();

  // Under the chat: whether the Market shows the family.
  const visibility = page.getByTestId("create-visibility-switch");
  await expect(visibility).toHaveAttribute("aria-checked", "true");
  await visibility.evaluate((element) => (element as HTMLElement).click());
  await expect(visibility).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("create-terms-summary")).toContainText("Так увидят по приглашению");
  await visibility.evaluate((element) => (element as HTMLElement).click());

  // Going back to the terms and forward again keeps everything that was woken up.
  await goToCreateStep(page, "terms");
  await goToCreateStep(page, "payout");
  await expect(page.getByTestId("create-bank-halyk")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("create-chat-none")).toHaveAttribute("aria-checked", "true");
  await expect(submit).toBeEnabled();
});

test("a family can be created without a chat, and the hint explains what the chat is for", async ({ page }) => {
  // Creates the family and edits it twice, so it needs more than the default time.
  test.setTimeout(60_000);
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await fillCreateField(page, "create-payment-phone-input", "+77001234567");
  await revealPayout(page, "chat");

  const panel = page.getByTestId("create-chat-info-panel");
  await expect(panel).toHaveCount(0);
  await page.getByTestId("create-chat-info").evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("create-chat-info-text")).toContainText("будет напоминать об оплате");
  await expect(page.getByTestId("create-chat-info-text")).toBeVisible();
  await page.getByTestId("create-chat-info").evaluate((element) => (element as HTMLElement).click());
  await expect(panel).toHaveCount(0);

  await page.getByTestId("create-chat-none").evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("create-chat-none")).toHaveAttribute("aria-checked", "true");
  // Hidden from the Market: reachable only by the invite link.
  await page.getByTestId("create-visibility-switch").evaluate((element) => (element as HTMLElement).click());
  const submit = page.getByTestId("create-family-submit");
  await expect(submit).toBeEnabled();
  const request = page.waitForRequest((item) => item.method() === "POST" && /\/api\/families$/.test(item.url()));
  await submit.evaluate((element) => (element as HTMLElement).click());
  const sent = (await request).postDataJSON();
  expect(sent.chat_kind).toBeNull();
  expect(sent.is_search_visible).toBe(false);
  await expect(page.getByTestId("family-created-screen")).toBeVisible();
  await expect(page.getByTestId("family-created-invite")).toBeVisible();
  const inviteCodeEl = page.getByTestId("family-created-invite-code");
  await expect(inviteCodeEl).toBeVisible();
  const displayedCode = (await inviteCodeEl.innerText()).replace(/\s/g, "");
  expect(displayedCode).toMatch(/^\d{6}$/);

  // Owner can immediately open the dedicated «Редактировать» screen right from «Семья создана».
  await page.getByTestId("family-created-edit").click({ force: true });
  await expect(page.getByTestId("family-edit-screen")).toBeVisible();
  await page.getByTestId("owner-price-input").fill("6000");
  await page.getByTestId("family-edit-save").click();
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("family-edit-screen")).toHaveCount(0);
  await expect(page.getByTestId("family-created-screen")).toContainText("1 000 ₸");

  // Done takes owner to «Мои» -> opening the family -> the pencil opens «Редактировать».
  await page.getByTestId("family-created-done").click();
  await expect(page.getByTestId("my-screen")).toBeVisible();
  await page.getByTestId("family-card").first().click();
  await expect(page.getByTestId("owner-settings-toggle")).toBeVisible();
  await page.getByTestId("owner-settings-toggle").click();
  await expect(page.getByTestId("family-edit-screen")).toBeVisible();
  await expect(page.getByTestId("owner-price-input")).toBeDisabled();
  await expect(page.getByTestId("family-edit-screen")).toContainText("Цену уже меняли в этом месяце");
  await page.getByTestId("owner-description-input").fill("Правила для участников");
  await page.getByTestId("owner-payment-day-increase").click();
  await page.getByTestId("family-edit-save").click();
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("family-edit-screen")).toHaveCount(0);
  const familyScreen = page.locator(".family-details-container");
  await expect(familyScreen.getByTestId("family-card")).toContainText("1 000 ₸");
  await expect(familyScreen.getByTestId("family-card")).toContainText("Списание 16-го числа");
  await page.getByTestId("owner-settings-toggle").click();
  await expect(page.getByTestId("owner-description-input")).toHaveValue("Правила для участников");
});

test("half-made families survive leaving the app and resume from their kind", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await revealPayout(page, "phone");
  await page.getByTestId("create-bank-halyk").evaluate((element) => (element as HTMLElement).click());
  await page.getByTestId("create-payment-phone-input").fill("+77001234567");

  // An accidental exit: the Mini App is opened again from scratch. The test setup
  // clears storage on every load, so the saved drafts are put back after it.
  const saved = await page.evaluate(() =>
    Object.entries(window.localStorage).filter(([key]) => key.startsWith("subsmarket.createFamilyDrafts."))
  );
  expect(saved).toHaveLength(1);
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), saved[0]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNav(page, 2);

  // The kind shows a pencil and the count; tapping it asks: the draft, or a new one.
  await expect(page.getByTestId("create-kind-subscription").getByTestId("create-drafts-count")).toHaveText("1");
  await page.getByTestId("create-kind-subscription").evaluate((element) => (element as HTMLElement).click());
  const sheet = page.getByTestId("create-drafts-sheet");
  await expect(sheet).toContainText("Нужны реквизиты");
  await page.getByTestId("create-draft-resume").evaluate((element) => (element as HTMLElement).click());

  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "payout");
  await expect(page.getByTestId("create-bank-halyk")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("create-payment-phone-input")).toHaveValue("700 123 45 67");
  await expect(page.getByTestId("create-recipient-name-input")).toBeEnabled();

  // Back on the menu: «Удалить» (behind a swipe) deletes it immediately with no undo prompt.
  for (let step = 0; step < 3; step += 1) {
    await page.getByTestId("create-form-back").evaluate((element) => (element as HTMLElement).click());
  }
  await page.getByTestId("create-kind-subscription").evaluate((element) => (element as HTMLElement).click());
  await expect(sheet).toContainText("6 мест");
  await page.getByTestId("create-draft-discard").evaluate((element) => (element as HTMLElement).click());
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("create-drafts-count")).toHaveCount(0);
  await expect(page.locator("[data-sileo-toast]")).toHaveCount(0);
  const remaining = await page.evaluate(() =>
    Object.entries(window.localStorage).filter(([key]) => key.startsWith("subsmarket.createFamilyDrafts."))
  );
  expect(remaining).toHaveLength(0);
});

test("create family form validates payout fields in real time", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await goToCreateStep(page, "payout");

  // Empty phone and name: the button waits, and nothing nags before a try.
  await expect(page.getByTestId("create-family-submit")).toBeDisabled();
  await expect(page.getByTestId("create-fix-hint")).toHaveCount(0);

  await fillCreateField(page, "create-payment-phone-input", "123");
  await page.getByTestId("create-payment-phone-input").blur();
  // It says exactly how many digits are still missing: 3 of 10 typed.
  await expect(page.locator(".field-error")).toContainText("Номер неполный: осталось 7 цифр");

  await fillCreateField(page, "create-payment-phone-input", "+77001234567");
  await fillCreateField(page, "create-recipient-name-input", "Айгерим 4400");
  await page.getByTestId("create-recipient-name-input").blur();
  await expect(page.locator(".field-error")).toContainText("без цифр");

  await fillCreateField(page, "create-recipient-name-input", "айгерим б.");
  await expect(page.getByTestId("create-recipient-name-input")).toHaveValue("Айгерим Б.");
  await expect(page.locator(".field-error")).toHaveCount(0);
  await expect(page.getByTestId("create-fix-hint")).toHaveCount(0);
  // Telegram is selected by default and has to be linked; without a chat the form is ready.
  await expect(page.getByTestId("create-family-submit")).toBeDisabled();
  await page.getByTestId("create-chat-none").evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("create-family-submit")).toBeEnabled();

  await fillCreateField(page, "create-total-price-input", "0");
  await expect(page.locator(".field-error")).toContainText("больше нуля");
  await expect(page.getByTestId("create-family-next")).toBeDisabled();
  await expect(page.getByTestId("create-fix-hint")).toHaveCount(0);
});

test("create family picks a service from the logo grid and moves on", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "service");
  const options = page.locator('[data-testid^="create-service-option-"]');
  await expect(options.first()).toBeVisible();
  const second = options.nth(1);
  const name = (await second.locator("strong").innerText()).trim();
  await second.evaluate((element) => (element as HTMLElement).click());
  await expect(second).toHaveAttribute("aria-checked", "true");
  // The picked tile is ringed and the others dim; the button only says «Далее».
  await expect(page.getByTestId("create-family-next")).toHaveText("Далее");
  await expect(page.getByTestId("create-family-next")).toBeEnabled();
  await expect
    .poll(() => options.first().evaluate((element) => getComputedStyle(element).opacity))
    .toBe("0.38");

  // A second tap on the picked tile takes it back: nothing picked, nothing dim.
  await second.evaluate((element) => (element as HTMLElement).click());
  await expect(second).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("create-family-next")).toBeDisabled();
  await expect
    .poll(() => options.first().evaluate((element) => getComputedStyle(element).opacity))
    .toBe("1");
  await second.evaluate((element) => (element as HTMLElement).click());
  await expect(second).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("create-family-next").evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "terms");
  await expect(page.getByTestId("create-progress-service")).toHaveAttribute("data-state", "done");
  // Step 2 opens with the family as the Market will show it; the header arrow leads back to step 1.
  await expect(page.getByTestId("create-preview-card")).toContainText(name);
  await expect(page.getByTestId("create-preview-card").locator(".service-logo")).toHaveCount(1);
  await expect(page.getByTestId("create-family-back")).toHaveCount(0);
  await page.getByTestId("create-form-back").click();
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "service");
  await page.getByTestId("create-family-next").evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "terms");

  // Search narrows the grid and says when nothing matches.
  await goToCreateStep(page, "service");
  await page.getByTestId("create-service-search").fill("zzzz");
  await expect(page.getByTestId("create-service-empty")).toContainText("zzzz");
});

test("create family enter key moves to the next step, not the family", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await fillCreateField(page, "create-total-price-input", "4500");
  await page.getByTestId("create-total-price-input").press("Enter");
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "payout");
  await expect(page.getByTestId("family-workspace")).toHaveCount(0);
});

test("inside Telegram the native main button drives family creation", async ({ page }) => {
  await page.route("https://telegram.org/js/telegram-web-app.js*", (route) => route.abort());
  // The fake initData switches the app into Telegram mode; API calls keep using dev auth.
  const devHeaders = (route: Route) => {
    const headers = { ...route.request().headers() };
    delete headers["x-telegram-init-data"];
    return {
      ...headers,
      "X-Dev-Telegram-User-Id": "200001",
      "X-Dev-Telegram-Username": "demo_owner",
      "X-Dev-Telegram-First-Name": "Demo Owner"
    };
  };
  await page.route(`${apiUrl}/**`, (route) => route.continue({ headers: devHeaders(route) }));
  await page.addInitScript(() => {
    const noop = () => {};
    const state = { text: "", visible: false, enabled: true, handlers: [] as (() => void)[] };
    (window as unknown as { __mainButton: typeof state }).__mainButton = state;
    (window as unknown as { Telegram: unknown }).Telegram = {
      WebApp: {
        initData: "query_id=e2e",
        initDataUnsafe: {},
        colorScheme: "dark",
        version: "8.0",
        viewportHeight: 844,
        viewportStableHeight: 844,
        themeParams: {},
        isVersionAtLeast: () => true,
        ready: noop,
        expand: noop,
        setHeaderColor: noop,
        setBackgroundColor: noop,
        setBottomBarColor: noop,
        disableVerticalSwipes: noop,
        enableVerticalSwipes: noop,
        enableClosingConfirmation: noop,
        disableClosingConfirmation: noop,
        onEvent: noop,
        offEvent: noop,
        BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop },
        MainButton: {
          setText: (text: string) => { state.text = text; },
          setParams: noop,
          show: () => { state.visible = true; },
          hide: () => { state.visible = false; },
          enable: () => { state.enabled = true; },
          disable: () => { state.enabled = false; },
          showProgress: noop,
          hideProgress: noop,
          onClick: (fn: () => void) => { state.handlers.push(fn); },
          offClick: (fn: () => void) => { state.handlers = state.handlers.filter((h) => h !== fn); }
        }
      }
    };
  });
  const mainButton = () =>
    page.evaluate(() => {
      const s = (window as unknown as { __mainButton: { text: string; visible: boolean; enabled: boolean; handlers: unknown[] } }).__mainButton;
      return { text: s.text, visible: s.visible, enabled: s.enabled, handlers: s.handlers.length };
    });
  const pressMainButton = () =>
    page.evaluate(() => {
      const s = (window as unknown as { __mainButton: { handlers: (() => void)[] } }).__mainButton;
      s.handlers.forEach((fn) => fn());
    });

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  // Nothing is preselected, so the native button waits for a service.
  await expect.poll(mainButton).toMatchObject({ text: "Далее", visible: true, enabled: false, handlers: 1 });
  await page.getByTestId("create-service-option-youtube-premium").evaluate((element) => (element as HTMLElement).click());
  await expect
    .poll(mainButton)
    .toMatchObject({ text: "Далее", visible: true, enabled: true, handlers: 1 });
  await expect(page.getByTestId("create-family-next")).toHaveCount(0);

  await pressMainButton();
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "terms");
  await expect.poll(mainButton).toMatchObject({ text: "Далее", visible: true, handlers: 1 });

  await pressMainButton();
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "payout");
  await expect.poll(mainButton).toMatchObject({ text: "Создать семью", enabled: false });
  await revealPayout(page, "name");
  await page.getByTestId("create-payment-phone-input").fill("+77001234567");
  await page.getByTestId("create-recipient-name-input").fill("Айгерим Б.");
  // Telegram is selected by default: the native button waits until the group is linked.
  await revealPayout(page, "chat");
  await expect.poll(mainButton).toMatchObject({ text: "Создать семью", enabled: false });
  // The bot is not part of this test: the next status check answers that the group is linked.
  await page.route("**/api/families/pending-chats/*", async (route) => {
    const response = await route.fetch({ headers: devHeaders(route) });
    await route.fulfill({ response, json: { ...(await response.json()), status: "connected" } });
  });
  await page.getByTestId("create-payout-connect-telegram").click();
  await expect(page.getByTestId("create-payout-telegram-connected")).toBeVisible({ timeout: 10_000 });
  await expect.poll(mainButton).toMatchObject({ text: "Создать семью", enabled: true, handlers: 1 });
  await pressMainButton();
  await waitForNetworkQuiet(page);
  // «Семья создана»: the Telegram chat waits for the bot; the main button can postpone it.
  await expect(page.getByTestId("family-created-screen")).toBeVisible();
  await expect(page.getByTestId("family-chat-panel")).toHaveAttribute("data-chat-kind", "telegram");
  await expect(page.getByTestId("family-chat-create-telegram")).toBeVisible();
  await expect(page.getByTestId("family-created-done")).toHaveCount(0);
  await expect.poll(mainButton).toMatchObject({ text: "Подключить позже", visible: true, handlers: 1 });
  await pressMainButton();
  await expect(page.getByTestId("family-workspace")).toHaveCount(1);
  await expect.poll(mainButton).toMatchObject({ visible: false, handlers: 0 });
});

test("saved payout requisites prefill on next family and can be forgotten", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await goToCreateStep(page, "payout");

  await page.getByTestId("create-bank-halyk").evaluate((el) => (el as HTMLElement).click());
  await page.getByTestId("create-payment-phone-input").fill("+77005554433");
  await page.getByTestId("create-recipient-name-input").fill("Кайрат Н.");

  await expect(page.getByTestId("create-clear-name")).toBeVisible();
  await page.getByTestId("create-clear-name").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("create-recipient-name-input")).toHaveValue("");

  await page.getByTestId("create-recipient-name-input").fill("Кайрат Н.");
  await expect(page.getByTestId("create-payout-save-btn")).toHaveCount(0);
  await expect(page.getByTestId("create-payout-clear-saved")).toHaveCount(0);

  await revealPayout(page, "chat");
  const submit = page.getByTestId("create-family-submit");
  // Telegram is selected by default and not linked yet -> submit stays disabled.
  await expect(submit).toBeDisabled();
  // WhatsApp without a link -> still disabled; pasting a valid link enables submit.
  await page.getByTestId("create-chat-whatsapp").evaluate((el) => (el as HTMLElement).click());
  await expect(submit).toBeDisabled();
  await page.getByTestId("create-whatsapp-url-input").fill("https://chat.whatsapp.com/BqB25WcbFNl0pmgeHvG77w");
  await expect(submit).toBeEnabled();
  // «Без чата» also enables submit directly.
  await page.getByTestId("create-chat-none").evaluate((el) => (el as HTMLElement).click());
  await expect(submit).toBeEnabled();
  await submit.evaluate((el) => (el as HTMLElement).click());
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("family-created-screen")).toBeVisible();
  await page.getByTestId("family-created-done").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("my-screen")).toBeVisible();

  await openCreate(page);
  await goToCreateStep(page, "payout");

  const summary = page.getByTestId("create-payout-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("Halyk");
  await expect(summary).toContainText("+7 700 555 44 33");
  await expect(summary).toContainText("Кайрат Н.");
  await expect(page.getByTestId("create-payout-clear-saved")).toHaveCount(0);
  await expect(page.getByTestId("create-chat-telegram")).toBeEnabled();

  await summary.evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("create-payment-phone-input")).toHaveValue("700 555 44 33");
  await expect(page.getByTestId("create-recipient-name-input")).toHaveValue("Кайрат Н.");

  await page.getByTestId("create-clear-phone").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("create-payment-phone-input")).toHaveValue("");
  await expect(page.getByTestId("create-payout-save-btn")).toHaveCount(0);

  // First 3 creations show full question labels; from creation #4 onward only «!» is shown.
  await expect(page.getByTestId("create-name-info")).toContainText("Зачем указывать имя");
  await expect(page.getByTestId("create-chat-info")).toContainText("Зачем нужен чат");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith("subsmarket.createdFamilyCount."));
    if (!key) throw new Error("createdFamilyCount key not found");
    if (localStorage.getItem(key) !== "1") throw new Error(`Expected count 1, got ${localStorage.getItem(key)}`);
    localStorage.setItem(key, "3");
  });
  await openNav(page, 1);
  await openNav(page, 2);
  await page.getByTestId("create-kind-subscription").evaluate((el) => (el as HTMLElement).click());
  await page
    .getByRole("dialog", { name: "Черновики" })
    .getByRole("button", { name: /Нужны реквизиты/ })
    .first()
    .evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "payout");
  await expect(page.getByTestId("create-name-info")).toHaveAttribute("data-icon-only", "true");
  await expect(page.getByTestId("create-name-info")).toHaveText("!");
  await expect(page.getByTestId("create-chat-info")).toHaveAttribute("data-icon-only", "true");
  await expect(page.getByTestId("create-chat-info")).toHaveText("!");
  await page.getByTestId("create-name-info").click();
  await expect(page.getByTestId("create-name-info-panel")).toHaveAttribute("data-open", "true");
  await page.getByTestId("create-chat-info").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("create-chat-info-panel")).toHaveAttribute("data-open", "true");
});
