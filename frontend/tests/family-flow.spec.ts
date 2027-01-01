import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  openCreateKind,
  fillCreateField,
  goToCreateStep,
  pickCreateService,
  pressCreateFamily,
  finishCreatedFamily,
  fillJoinRequest
} from "./create-family-helpers";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";
/** The group that the create-family helper links. */
const WHATSAPP_CHAT_URL = "https://chat.whatsapp.com/AbCdEfGhIj12345";
const ownerHeaders = {
  "X-Dev-Telegram-User-Id": "200001",
  "X-Dev-Telegram-Username": "demo_owner",
  "X-Dev-Telegram-First-Name": "Demo Owner"
};

test.use({
  deviceScaleFactor: 1,
  isMobile: true,
  viewport: { width: 390, height: 844 }
});

// Two people take turns here, and some actions wait out a five-second undo.
test.describe.configure({ timeout: 60_000 });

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

test("owner and member complete the first payment family flow", async ({ page }) => {
  const messages: string[] = [];
  page.on("console", (message) => {
    // Full Chrome asks for an icon the dev server does not have; headless shell does not.
    if (message.location().url.endsWith("/favicon.ico")) return;
    if (["error", "warning", "warn"].includes(message.type())) {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    messages.push(`pageerror: ${error.message}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      messages.push(`${response.status()}: ${response.url()}`);
    }
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("market-screen")).toBeVisible();
  await expect(page.getByTestId("market-search-input")).toBeVisible();
  await expect(page.getByTestId("family-type-subscription")).toBeVisible();
  await expect(page.getByTestId("family-type-tariff")).toBeVisible();
  await expect(page.getByTestId("market-buy-gigabytes")).toBeVisible();
  await expect(page.getByTestId("market-buy-accounts")).toBeVisible();
  // The default Spotify-style dock keeps "Создать" inside the nav: 5 buttons with «Профиль».
  await expect(page.locator('nav[aria-label="Главная навигация"] button')).toHaveCount(5);

  await openCreate(page);
  await expect(page.getByTestId("create-family-form")).toBeVisible();
  // Nothing is preselected: «Далее» waits for the person to pick; this flow checks Google One's Gmail invite.
  await expect(page.getByTestId("create-service-option-youtube-premium")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("create-family-next")).toBeDisabled();
  await pickCreateService(page, "google-one");
  await goToCreateStep(page, "terms");
  await expect(page.getByTestId("create-share-preview")).toContainText("650 ₸");
  await fillCreateField(page, "create-total-price-input", "3990");
  await fillCreateField(page, "create-max-members-input", "4");
  await expect(page.getByTestId("create-share-preview")).toContainText("1 000 ₸");
  await fillCreateField(page, "create-payment-phone-input", "+77001234567");
  await submitCreateFamily(page);
  await expect(page.getByTestId("family-workspace")).toHaveCount(1);
  await openFamilyFromMine(page);

  await page.getByTestId("owner-settings-toggle").click();
  await expect(page.getByTestId("family-edit-screen")).toBeVisible();
  await page.getByTestId("owner-description-input").fill("Updated owner description");
  await page.getByTestId("owner-price-input").fill("4200");
  await page.getByTestId("owner-payment-day-increase").click();
  await clickAndWait(page, "family-edit-save");
  await expect(page.getByTestId("family-edit-screen")).toHaveCount(0);
  await expect(familyScreen(page)).toContainText("Списание 16-го числа");
  await page.getByTestId("owner-settings-toggle").click();
  await expect(page.getByTestId("owner-description-input")).toHaveValue(
    "Updated owner description"
  );
  await expect(page.getByTestId("owner-price-input")).toHaveValue(/^4\s200$/);
  await page.getByTestId("create-form-back").click();
  await expect(page.getByTestId("family-edit-screen")).toHaveCount(0);

  await expect(page.getByTestId("family-chat-button")).toHaveAttribute("data-chat-url", WHATSAPP_CHAT_URL);
  await expect(page.getByTestId("owner-invite-code")).toBeVisible();
  const inviteCode = (await page.getByTestId("owner-invite-code").innerText()).replace(
    /\s/g,
    ""
  );
  expect(inviteCode).toMatch(/^\d{6}$/);
  await clickAndWait(page, "toggle-family-visibility-button");

  await switchDevUser(page, "200002");
  await openNav(page, 0);
  await expect(page.getByTestId("family-card")).toHaveCount(0);
  await page.getByTestId("market-search-input").fill(inviteCode);
  await page.getByRole("button", { name: `Открыть семью по коду ${inviteCode}` }).click({
    force: true
  });
  await expect(page.getByTestId("detail-send-request-button")).toBeVisible();
  await expect(page.getByTestId("family-chat-button")).toHaveCount(0);
  // Non-members do not see the member list, nor any invite contact / checkbox gating; rules live inside (!).
  await expect(page.getByTestId("join-contact-input")).toHaveCount(0);
  await expect(page.getByTestId("join-confirm-checkbox")).toHaveCount(0);
  await expect(page.locator(".members-list-section")).toHaveCount(0);
  await expect(page.getByTestId("detail-send-request-button")).toBeEnabled();
  await expect(page.getByTestId("join-request-rules")).toBeHidden();
  await page.getByTestId("family-rules-toggle").click();
  await expect(page.getByTestId("join-request-rules")).toBeVisible();
  await expect(page.getByTestId("join-request-rules")).toContainText("12 месяцев");
  await fillJoinRequest(page);
  await page.getByTestId("detail-send-request-button").evaluate(el => el.scrollIntoView({ block: "center" }));
  await page.getByTestId("detail-send-request-button").click();
  await waitForNetworkQuiet(page);
  await expect(page.getByText("Заявка отправлена", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("owner-chat-button")).toHaveCount(0);
  await openNav(page, 3);
  await expect(page.getByTestId("request-card")).toContainText("Google One");
  await expect(page.getByTestId("request-owner-chat-button")).toHaveCount(0);

  await switchDevUser(page, "200001");
  const notificationsButton = page.getByTestId("market-notifications");
  await expect(notificationsButton).toBeVisible();
  await notificationsButton.click({ force: true });
  await waitForNetworkQuiet(page);
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await expect(approveButton(page)).toBeVisible();
  await expect(page.getByTestId("owner-join-contact-copy")).toHaveCount(0);
  await clickAndWait(page, approveButton(page));
  await expect(page.getByTestId("access-provided-button")).toBeVisible();
  await clickAndWait(page, "access-provided-button");
  await expect(page.getByTestId("access-provided-button")).toHaveCount(0);
  await expect(page.getByTestId("remind-access-button")).toBeVisible();
  await clickAndWait(page, "remind-access-button");

  await switchDevUser(page, "200002");
  await expect(page.getByTestId("market-notifications")).toHaveAttribute(
    "aria-label",
    /Заявка принята|Проверьте доступ/
  );
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await expect(page.getByTestId("owner-chat-button").first()).toBeVisible();
  await clickAndWait(page, "detail-confirm-access-button");
  await expect(page.locator(".requisite-box")).toBeVisible();
  await clickAndWait(page, "detail-report-payment-button");
  await expect(page.getByTestId("detail-cancel-payment-report-button")).toBeVisible();

  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  // The owner has five seconds to undo, so the request leaves after the countdown.
  await pressWithUndo(page, page.getByTestId("confirm-payment-button"), /\/payments\/[^/]+\/confirm/);
  await expect(page.getByTestId("confirm-payment-button")).toHaveCount(0);

  await switchDevUser(page, "200002");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await expect(page.locator(".family-payment-amount")).toContainText("Оплачен");

  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await chooseRemovalReason(page, "Нет связи");
  await pressWithUndo(page, page.getByTestId("remove-member-button"), /\/members\/[^/]+\/remove$/);
  await expect(page.getByRole("tab", { name: "Свободное место" })).toHaveCount(3);

  await switchDevUser(page, "200002");
  await openNav(page, 1);
  await expect(page.getByTestId("family-workspace")).toHaveCount(0);

  const relevantMessages = messages.filter(
    (message) =>
      !message.includes("telegram.org/js/telegram-web-app.js") &&
      !message.includes("not supported in version 6.0") &&
      !message.includes("net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin") &&
      !message.includes("React DevTools") &&
      !message.includes("WebSocket") &&
      !message.includes("[vite]") &&
      !message.includes("Vite server")
  );
  expect(relevantMessages).toEqual([]);
});

test("subscription and tariff families stay in separate storefronts", async ({
  page
}) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await pickCreateService(page, "tele2-family-tariff", "operators");
  await fillCreateField(page, "create-plan-name-input", "Семейный 4");
  if ((await page.getByTestId("create-full-speed-input").count()) > 0) {
    await fillCreateField(page, "create-full-speed-input", "250");
  }
  await fillCreateField(page, "create-total-price-input", "12000");
  await fillCreateField(page, "create-max-members-input", "4");
  // The last step sums the family up with the tariff's name.
  await goToCreateStep(page, "payout");
  await expect(page.getByTestId("create-terms-summary")).toContainText("Семейный 4");
  await submitCreateFamily(page);

  await expect(page.getByTestId("family-workspace")).toHaveCount(1);
  await expect(page.getByTestId("family-card")).toContainText("Семейный 4");

  await switchDevUser(page, "200002");
  await openNav(page, 0);
  await selectMarketTariffs(page);
  await expect(page.getByTestId("family-card")).toHaveCount(1);
  await expect(page.locator('[data-family-type="tariff"] [data-testid="family-card"]')).toHaveCount(1);

  // Счётчик рядом с заголовком раздела совпадает с количеством предложений.
  const sectionCount = page.locator(".sm-market-section-heading-copy .sm-market-section-count");
  await expect(sectionCount).toContainText("1");

  await selectMarketSubscriptions(page);
  await expect(
    page.locator(
      '[data-catalog-type="subscription"][aria-hidden="false"] [data-testid="family-card"]'
    )
  ).toHaveCount(0);
});

test("«Не работает» returns the member to waiting and tells the owner", async ({ page }) => {
  await createOwnerPendingRequest(page);
  await clickAndWait(page, approveButton(page));
  await clickAndWait(page, "access-provided-button");

  await switchDevUser(page, "200002");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await clickAndWait(page, "detail-access-issue-button");
  await expect(page.getByText("Владелец получил уведомление").first()).toBeVisible();
  await expect(page.getByTestId("detail-confirm-access-button")).toHaveCount(0);
  // Payment details stay closed.
  await expect(page.getByTestId("show-requisite-button")).toHaveCount(0);

  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await expect(page.getByText("Сообщил о проблеме с доступом", { exact: false }).first()).toBeVisible();
  await expect(page.getByTestId("access-provided-button")).toBeVisible();
});

test("a family without a connected chat cannot accept members yet", async ({ page }) => {
  // The form does not let such a family through any more, but older ones may still wait for the bot.
  const services = await (await page.request.get(`${apiUrl}/api/catalog/family-services`)).json();
  const created = await page.request.post(`${apiUrl}/api/families`, {
    headers: ownerHeaders,
    data: {
      service_id: services.find((item: { slug: string }) => item.slug === "youtube-premium").id,
      period: "monthly",
      max_members: 4,
      total_price_kzt: 4000,
      payment_day: 15,
      next_payment_date: futureDateISO(20),
      payment_bank: "kaspi",
      payment_phone: "+77001234567",
      chat_kind: "telegram"
    }
  });
  expect(created.status(), await created.text()).toBe(201);
  const familyId = (await created.json()).family.id;

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await switchDevUser(page, "200002");
  await openNav(page, 0);
  await openFirstFamilyAndRequest(page);
  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await clickAndWait(page, approveButton(page));
  await expect(page.getByText("Сначала подключите чат семьи", { exact: false }).first()).toBeVisible();
  await expect(approveButton(page)).toBeVisible();

  const connected = await page.request.post(`${apiUrl}/api/families/${familyId}/chat/whatsapp`, {
    headers: ownerHeaders,
    data: { url: "https://chat.whatsapp.com/AbCdEfGhIj12345" }
  });
  expect(connected.ok(), await connected.text()).toBeTruthy();
  await clickAndWait(page, approveButton(page));
  await expect(page.getByTestId("access-provided-button")).toBeVisible();
});

test("requisite phone is masked until revealed", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await fillCreateField(page, "create-payment-phone-input", "+77001234567");
  await submitCreateFamily(page);
  await expect(page.getByTestId("family-workspace")).toHaveCount(1);

  await switchDevUser(page, "200002");
  await openNav(page, 0);
  await expect(page.getByTestId("family-card")).toHaveCount(1);
  await openFirstFamilyAndRequest(page);

  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await clickAndWait(page, approveButton(page));
  await clickAndWait(page, "access-provided-button");

  await switchDevUser(page, "200002");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await clickAndWait(page, "detail-confirm-access-button");
  await expect(page.locator(".requisite-box")).toBeVisible();
  await expect(page.locator(".requisite-box")).toContainText("***");
  await expect(page.locator(".requisite-box")).not.toContainText("+77001234567");
});

test("owner switches between seats: own place and free place with the invite", async ({ page }) => {
  await createFamilyForOwner(page);

  // Without members the free place comes first, with the code to share.
  const seats = page.getByRole("tablist", { name: "Участники семьи" });
  await expect(seats.getByRole("tab", { name: "Свободное место" }).first()).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("owner-invite-code")).toBeVisible();
  await expect(approveButton(page)).toHaveCount(0);

  await seats.getByRole("tab", { name: /^Вы/ }).click();
  await expect(page.getByTestId("owner-invite-code")).toHaveCount(0);
  await expect(page.getByRole("tabpanel")).toContainText("Организатор семьи");
});

test("owner removes a member with a reason after the undo countdown", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await fillCreateField(page, "create-payment-phone-input", "+77001234567");
  await submitCreateFamily(page);
  await expect(page.getByTestId("family-workspace")).toHaveCount(1);

  await switchDevUser(page, "200002");
  await openNav(page, 0);
  await openFirstFamilyAndRequest(page);

  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await clickAndWait(page, approveButton(page));
  await clickAndWait(page, "access-provided-button");

  await chooseRemovalReason(page, "Нет связи");
  const removal = await pressWithUndo(
    page,
    page.getByTestId("remove-member-button"),
    /\/members\/[^/]+\/remove$/
  );
  expect(removal.postDataJSON()).toMatchObject({ reason: "no_response" });
  await expect(page.getByText("Участник удалён", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("remove-member-button")).toHaveCount(0);
});

test("cancelling family closure does not call the mutation or show success", async ({
  page
}) => {
  await createFamilyForOwner(page);
  await page.getByTestId("owner-settings-toggle").click();
  await page.getByTestId("edit-close-family-button").click();
  const dialog = page.getByRole("dialog", { name: "Закрыть семью" });
  await dialog.getByTestId("close-family-date-input").fill(futureDateISO(30));

  const closeRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && /\/api\/families\/[^/]+\/close$/.test(path)) {
      closeRequests.push(path);
    }
  });
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(dialog).toHaveCount(0);
  await waitForNetworkQuiet(page);

  expect(closeRequests).toHaveLength(0);
  await expect(page.getByText("Семья закрывается", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("edit-close-family-button")).toBeVisible();
});

test("cancelling leaving a family does not call the mutation or show success", async ({
  page
}) => {
  await createFamilyWithActiveMember(page);

  const leaveRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && /\/api\/families\/members\/[^/]+\/leave$/.test(path)) {
      leaveRequests.push(path);
    }
  });
  dismissNextDialog(page);
  await page.getByTestId("leave-family-button").click({ force: true });
  await waitForNetworkQuiet(page);

  expect(leaveRequests).toHaveLength(0);
  await expect(page.getByText("Вы вышли из семьи", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("leave-family-button")).toBeVisible();
});

test("cancelling member removal does not call the mutation or show success", async ({
  page
}) => {
  await createFamilyWithActiveMember(page);
  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await chooseRemovalReason(page, "Нет связи");

  const removeRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && /\/api\/families\/members\/[^/]+\/remove$/.test(path)) {
      removeRequests.push(path);
    }
  });
  await page.getByTestId("remove-member-button").click();
  await page.getByRole("button", { name: /Удаление через/ }).click();
  // Longer than the countdown: an undone removal must never be sent.
  await page.waitForTimeout(5_500);

  expect(removeRequests).toHaveLength(0);
  await expect(page.getByText("Участник удалён", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("remove-member-button")).toBeVisible();
});

test("mutation errors stay visible and do not trigger owner detail reload", async ({
  page
}) => {
  await createOwnerPendingRequest(page);

  const approveRequests: string[] = [];
  const ownerDetailRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && /\/api\/families\/requests\/[^/]+\/approve$/.test(path)) {
      approveRequests.push(path);
    }
    if (
      request.method() === "GET" &&
      (/\/api\/families\/[^/]+\/requests\/page$/.test(path) ||
        /\/api\/families\/[^/]+\/members\/page$/.test(path) ||
        /\/api\/families\/[^/]+\/payments$/.test(path))
    ) {
      ownerDetailRequests.push(path);
    }
  });
  await page.route(/\/api\/families\/requests\/[^/]+\/approve$/, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Тестовая ошибка мутации" })
    })
  );

  await clickAndWait(page, approveButton(page));

  expect(approveRequests).toHaveLength(1);
  expect(ownerDetailRequests).toHaveLength(0);
  await expect(page.locator(".inline-error")).toHaveText("Тестовая ошибка мутации");
  await expect(approveButton(page)).toBeVisible();
});

test("successful mutation shows success and refreshes owner details once", async ({ page }) => {
  await createOwnerPendingRequest(page);

  const approveRequests: string[] = [];
  const ownerDetailRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && /\/api\/families\/requests\/[^/]+\/approve$/.test(path)) {
      approveRequests.push(path);
    }
    if (
      request.method() === "GET" &&
      (/\/api\/families\/[^/]+\/requests\/page$/.test(path) ||
        /\/api\/families\/[^/]+\/members\/page$/.test(path) ||
        /\/api\/families\/[^/]+\/payments$/.test(path))
    ) {
      ownerDetailRequests.push(path);
    }
  });

  await clickAndWait(page, approveButton(page));

  expect(approveRequests).toHaveLength(1);
  expect(ownerDetailRequests.length).toBeGreaterThan(0);
  await expect(page.getByText("Заявка принята", { exact: true })).toBeVisible();
  await expect(page.getByTestId("access-provided-button")).toBeVisible();
});

async function submitCreateFamily(page: Page) {
  await pressCreateFamily(page);
  await waitForNetworkQuiet(page);
  await finishCreatedFamily(page);
  await waitForNetworkQuiet(page);
}

async function createFamilyForOwner(page: Page) {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await openCreate(page);
  await fillCreateField(page, "create-payment-phone-input", "+77001234567");
  await submitCreateFamily(page);
  await expect(page.getByTestId("family-workspace")).toHaveCount(1);
  await openFamilyFromMine(page);
  await expect(page.getByTestId("owner-settings-toggle")).toBeVisible();
}

async function createOwnerPendingRequest(page: Page) {
  await createFamilyForOwner(page);
  await switchDevUser(page, "200002");
  await openNav(page, 0);
  await openFirstFamilyAndRequest(page);
  await switchDevUser(page, "200001");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  await expect(approveButton(page)).toBeVisible();
}

async function createFamilyWithActiveMember(page: Page) {
  await createOwnerPendingRequest(page);
  await clickAndWait(page, approveButton(page));
  await expect(page.getByTestId("access-provided-button")).toBeVisible();
  await clickAndWait(page, "access-provided-button");
  await switchDevUser(page, "200002");
  await openNav(page, 1);
  await openFamilyFromMine(page);
  // An added member gets the family chat link, even before the payment.
  await expect(page.getByTestId("family-chat-button")).toHaveAttribute("data-chat-url", WHATSAPP_CHAT_URL);
  await clickAndWait(page, "detail-confirm-access-button");
  await expect(page.getByTestId("leave-family-button")).toBeVisible();
}

function dismissNextDialog(page: Page) {
  page.removeAllListeners("dialog");
  page.once("dialog", (dialog) => void dialog.dismiss());
}

const familyScreen = (page: Page) => page.locator(".family-details-container");

const approveButton = (page: Page) =>
  familyScreen(page).getByRole("button", { name: "Одобрить заявку" });

/** «Убрать» in the member's place, then the reason; the last button stays for the test. */
async function chooseRemovalReason(page: Page, reason: string) {
  await familyScreen(page).getByRole("button", { name: "Убрать", exact: true }).click();
  await page.getByRole("radio", { name: reason }).click();
  await expect(page.getByTestId("remove-member-button")).toBeEnabled();
}

/** Presses an action with a five-second undo and waits for its request to be answered. */
async function pressWithUndo(page: Page, button: Locator, path: RegExp) {
  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST" && path.test(new URL(response.url()).pathname)
  );
  await button.click();
  const response = await answered;
  expect(response.ok(), await response.text()).toBeTruthy();
  await waitForNetworkQuiet(page);
  return response.request();
}

/** The family screen covers the dock, so a person leaves it with «Назад». */
async function leaveFamilyScreen(page: Page) {
  if ((await familyScreen(page).count()) === 0) return;
  await familyScreen(page).getByRole("button", { name: "Назад" }).click();
  await expect(familyScreen(page)).toHaveCount(0);
}

async function switchDevUser(page: Page, userId: string) {
  await waitForNetworkQuiet(page);
  await leaveFamilyScreen(page);
  const select = page.getByTestId("dev-user-select");
  let returnedToMarket = false;
  if (!(await select.isVisible())) {
    const nav = page.getByRole("navigation", { name: "Главная навигация" });
    await nav.getByRole("button", { name: "Мои", exact: true }).click({ force: true });
    const toggleBtn = page.getByTestId("dev-controls-toggle");
    if (await toggleBtn.isVisible()) {
      await toggleBtn.click();
    }
    await expect(select).toBeVisible();
    returnedToMarket = true;
  }
  const label = userId === "200001" ? "Owner · @demo_owner" : "Member · @demo_member";
  await selectOptionByLabel(page, "dev-user-select", label);
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.localStorage.getItem("subsmarket.devTelegramUser")
      )
    )
    .toBe(userId);
  await expect(page.getByTestId("market-screen")).toBeVisible();
  await waitForNetworkQuiet(page);
  if (returnedToMarket) {
    const nav = page.getByRole("navigation", { name: "Главная навигация" });
    await nav.getByRole("button", { name: "Маркет", exact: true }).click({ force: true });
    await expect(page.getByTestId("market-screen")).toBeVisible();
  }
}

async function selectOptionByLabel(page: Page, testId: string, optionName: string) {
  const select = page.getByTestId(testId).locator("select");
  await select.selectOption({ label: optionName });
  await waitForNetworkQuiet(page);
}

async function openCreate(page: Page) {
  await openNav(page, 2);
  await openCreateKind(page, "subscription");
}

async function selectMarketSubscriptions(page: Page) {
  if ((await page.getByTestId("market-screen").count()) === 0) {
    if ((await page.getByTestId("family-catalog-screen").count()) > 0) {
      await page.getByRole("navigation").getByRole("button", { name: "Маркет", exact: true }).click({
        force: true
      });
    } else {
      await page
        .getByRole("navigation")
        .getByRole("button", { name: "Маркет", exact: true })
        .click({ force: true });
    }
    await expect(page.getByTestId("market-screen")).toBeVisible();
  }
  await page
    .getByTestId("family-type-subscription")
    .evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-type-subscription")).toHaveAttribute("aria-pressed", "true");
  await waitForNetworkQuiet(page);
}

async function selectMarketTariffs(page: Page) {
  if ((await page.getByTestId("market-screen").count()) === 0) {
    if ((await page.getByTestId("family-catalog-screen").count()) > 0) {
      await page.getByRole("navigation").getByRole("button", { name: "Маркет", exact: true }).click({
        force: true
      });
    } else {
      await page
        .getByRole("navigation")
        .getByRole("button", { name: "Маркет", exact: true })
        .click({ force: true });
    }
    await expect(page.getByTestId("market-screen")).toBeVisible();
  }
  await page
    .getByTestId("family-type-tariff")
    .evaluate((element) => (element as HTMLElement).click());
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-type-tariff")).toHaveAttribute("aria-pressed", "true");
  await waitForNetworkQuiet(page);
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

/** In «Мои» a family card opens the family on its own screen. */
async function openFamilyFromMine(page: Page) {
  await page.getByTestId("family-card").first().click();
  await expect(familyScreen(page)).toBeVisible();
  await waitForNetworkQuiet(page);
}

async function openFirstFamilyAndRequest(page: Page) {
  const familyCard = page.getByTestId("family-card").first();
  await familyCard.click({ force: true });
  await expect(page.getByTestId("detail-send-request-button")).toBeVisible();
  await fillJoinRequest(page);
  await clickAndWait(page, "detail-send-request-button");
  await expect(page.getByText("Заявка отправлена", { exact: true }).first()).toBeVisible();
}

async function clickAndWait(page: Page, testIdOrLocator: string | Locator) {
  const target =
    typeof testIdOrLocator === "string" ? page.getByTestId(testIdOrLocator) : testIdOrLocator;
  await expect(target).toBeEnabled();
  await target.scrollIntoViewIfNeeded();
  // DOM click keeps the flow deterministic when a mobile overlay intercepts pointer events.
  await target.evaluate((element) => (element as HTMLElement).click());
  await waitForNetworkQuiet(page);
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

function futureDateISO(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}
