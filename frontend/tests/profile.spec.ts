import { expect, test } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";

const ownerHeaders = {
  "X-Dev-Telegram-User-Id": "200001",
  "X-Dev-Telegram-Username": "demo_owner",
  "X-Dev-Telegram-First-Name": "Owner",
  "Idempotency-Key": "profile-e2e-owner"
};

const buyerHeaders = {
  "X-Dev-Telegram-User-Id": "200002",
  "X-Dev-Telegram-Username": "demo_buyer",
  "X-Dev-Telegram-First-Name": "Buyer",
  "Idempotency-Key": "profile-e2e-buyer"
};

test.use({ isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.request.post(`${apiUrl}/api/catalog/import-family-services`);
});

test("Мой профиль: редактирование описания, реквизитов по умолчанию и превью глазами других", async ({
  page
}) => {
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200001");
  });

  await page.goto(appUrl);
  await page.getByTestId("market-profile-avatar-btn").first().click();

  const screen = page.getByTestId("profile-screen");
  await expect(screen).toBeVisible();
  await expect(screen).toHaveAttribute("data-profile-mode", "owner");

  const heroBox = await page.locator(".sm-profile-hero").boundingBox();
  expect(heroBox).not.toBeNull();
  expect(heroBox?.x).toBe(0);
  expect(heroBox?.y).toBe(0);
  expect(heroBox?.width).toBe(390);
  expect(heroBox?.height ?? 0).toBeGreaterThanOrEqual(270);

  const metricsBox = await page.locator(".viewport-metrics-bar").boundingBox();
  const settingsBox = await page.getByTestId("profile-settings-btn").boundingBox();
  expect(settingsBox).not.toBeNull();
  if (metricsBox && settingsBox) {
    expect(settingsBox.y).toBeGreaterThanOrEqual(metricsBox.y + metricsBox.height + 2);
  }

  // Zero borders on profile cards/podlozhki
  const newbieBorder = await page
    .getByTestId("profile-newbie-banner")
    .evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(newbieBorder).toBe("0px");

  // Merit pills under tenure open 5-level ladder in owner mode and collapse on second tap
  await expect(page.getByTestId("profile-merit-pills")).toBeVisible();
  await expect(page.getByTestId("profile-merit-pill-early_adopter")).toBeVisible();
  await page.getByTestId("profile-merit-pill-fast_reply").click();
  await expect(page.getByTestId("profile-merit-explain")).toContainText("Быстрый ответ");
  await expect(page.getByTestId("profile-merit-ladder")).toBeVisible();
  await page.getByTestId("profile-merit-pill-fast_reply").click();
  await expect(page.getByTestId("profile-merit-explain")).toHaveCount(0);

  // Compact personal tracks strip stays collapsed by default and opens drawer on tap
  await expect(page.getByTestId("profile-personal-tracks")).toBeVisible();
  await page.getByTestId("profile-track-pill-seller").click();
  await expect(page.getByTestId("profile-track-drawer")).toContainText("ГБ и аккаунты");
  await page.getByTestId("profile-track-pill-seller").click();
  await expect(page.getByTestId("profile-track-drawer")).toHaveCount(0);

  // Open settings sheet via gear button, edit bio & payout
  await page.getByTestId("profile-settings-btn").click();
  await expect(page.getByTestId("profile-settings-sheet")).toBeVisible();
  await page.getByTestId("profile-settings-bio-btn").click();
  await expect(page.getByTestId("profile-bio-sheet")).toBeVisible();
  await page.getByTestId("profile-bio-input").fill("Делю подписки и лишние ГБ вовремя.");
  await page.getByTestId("profile-bio-save").click();
  await expect(page.getByTestId("profile-bio-card")).toContainText("Делю подписки и лишние ГБ вовремя.");

  // Configure default payout from gear sheet
  await page.getByTestId("profile-settings-btn").click();
  await page.getByTestId("profile-payout-btn").click();
  await expect(page.getByTestId("profile-payout-sheet")).toBeVisible();
  await page.getByTestId("profile-payout-phone").fill("7001234567");
  await page.getByTestId("profile-payout-recipient").fill("денис п.");
  await page.getByTestId("profile-payout-save").click();

  await page.getByTestId("profile-settings-btn").click();
  await expect(page.getByTestId("profile-payout-btn")).toContainText("Kaspi · +7 700 ••• 45 67");

  // Toggle "Как меня видят другие"
  await page.getByTestId("profile-preview-public-btn").click();
  await expect(screen).toHaveAttribute("data-profile-mode", "public");
  await expect(page.getByTestId("profile-personal-tracks")).toHaveCount(0);
  await page.getByTestId("profile-merit-pill-early_adopter").click();
  await expect(page.getByTestId("profile-merit-explain")).toContainText("Один из первых");
  await expect(page.getByTestId("profile-merit-ladder")).toHaveCount(0);
  await expect(page.getByTestId("profile-offers-list").or(page.getByText("Сейчас нет открытых предложений"))).toBeVisible();

  // Swipe/wheel up collapses hero photo so cards lift up
  await page.locator(".sm-profile-top-gesture").dispatchEvent("wheel", { deltaY: 80 });
  await expect(page.locator(".sm-profile-hero-collapsible")).toHaveClass(/is-collapsed/);
  await page.locator(".sm-profile-top-gesture").dispatchEvent("wheel", { deltaY: -80 });
  await expect(page.locator(".sm-profile-hero-collapsible")).not.toHaveClass(/is-collapsed/);

  // Back to owner profile, then back to Market
  await page.getByTestId("profile-back-btn").click();
  await expect(screen).toHaveAttribute("data-profile-mode", "owner");
  await page.getByTestId("profile-back-btn").click();
  await expect(page.getByTestId("market-screen")).toBeVisible();
});

test("Публичный профиль автора из карточки товара и оценка завершённой сделки", async ({
  page
}) => {
  // Ensure owner & buyer exist and create a GB listing + closed sold request
  await page.request.get(`${apiUrl}/api/me`, { headers: ownerHeaders });
  await page.request.get(`${apiUrl}/api/me`, { headers: buyerHeaders });

  const listingRes = await page.request.post(`${apiUrl}/api/marketplace/listings`, {
    headers: { ...ownerHeaders, "Idempotency-Key": `gb-${Date.now()}` },
    data: {
      operator_slug: "beeline",
      sale_mode: "per_gb",
      price_per_gb_kzt: 180,
      max_gb: 15
    }
  });
  expect(listingRes.status()).toBe(201);
  const listing = await listingRes.json();

  const reqRes = await page.request.post(`${apiUrl}/api/marketplace/listings/${listing.id}/requests`, {
    headers: { ...buyerHeaders, "Idempotency-Key": `gb-req-${Date.now()}` },
    data: { amount_gb: 5 }
  });
  expect(reqRes.status()).toBe(201);
  const tradeReq = await reqRes.json();

  await page.request.post(`${apiUrl}/api/marketplace/requests/${tradeReq.id}/accept`, {
    headers: { ...ownerHeaders, "Idempotency-Key": `gb-acc-${Date.now()}` }
  });
  await page.request.post(`${apiUrl}/api/marketplace/requests/${tradeReq.id}/close`, {
    headers: { ...ownerHeaders, "Idempotency-Key": `gb-close-${Date.now()}` },
    data: { outcome: "sold" }
  });

  // Buyer opens listing detail and navigates to seller's public profile
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200002");
  });

  await page.goto(appUrl);
  await page.locator(".sm-listing", { hasText: "Beeline" }).first().click();
  await expect(page.getByTestId("gigabytes-detail-card")).toBeVisible();
  await page.getByTestId("listing-author-profile-btn").click();

  const profileScreen = page.getByTestId("profile-screen");
  await expect(profileScreen).toBeVisible();
  await expect(profileScreen).toHaveAttribute("data-profile-mode", "public");

  // Privacy check: real telegram username must never appear in public profile
  await expect(profileScreen).not.toContainText("demo_owner");

  // Shows completed deal and rating control
  await expect(page.getByTestId("profile-deals-tile")).toContainText("1");
  const rateRow = page.getByTestId("profile-rate-row").first();
  await expect(rateRow).toBeVisible();
  await rateRow.getByRole("button", { name: "Поставить 5" }).click();

  await expect(page.getByTestId("profile-rating-tile")).toContainText("5.0");
  await expect(page.getByTestId("profile-rating-tile")).toContainText("1 оценка");

  // Slider switches across Подписки / Аккаунты / ГБ without borders
  await expect(page.getByTestId("product-scope-gigabytes")).toHaveAttribute("aria-pressed", "true");
  const switchBorder = await page
    .locator(".sm-profile-screen .product-scope-switch")
    .evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(switchBorder).toBe("0px");
  await page.getByTestId("product-scope-accounts").click();
  await expect(page.getByTestId("product-scope-accounts")).toHaveAttribute("aria-pressed", "true");
});
