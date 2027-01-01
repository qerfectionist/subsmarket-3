import { expect, test } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";

const ownerHeaders = {
  "X-Dev-Telegram-User-Id": "200001",
  "X-Dev-Telegram-Username": "demo_owner",
  "X-Dev-Telegram-First-Name": "Demo Owner",
  // A free owner may recruit in one family at a time; these tests need two.
  "X-Dev-Pro-Mode": "1"
};

test.use({ isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.request.post(`${apiUrl}/api/catalog/import-family-services`);
});

test.afterEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
});

test("Карточка семьи: правила в (!), без Apple ID до доступа и без чужих участников", async ({
  page
}) => {
  const services = await (
    await page.request.get(`${apiUrl}/api/catalog/family-services`)
  ).json();
  const appleMusic = services.find((item: { slug: string }) => item.slug === "apple-music");
  expect(appleMusic).toBeTruthy();

  const nextPaymentDate = new Date(Date.now() + 20 * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);

  const created = await page.request.post(`${apiUrl}/api/families`, {
    headers: ownerHeaders,
    data: {
      service_id: appleMusic.id,
      period: "monthly",
      max_members: 4,
      total_price_kzt: 3600,
      payment_day: 20,
      next_payment_date: nextPaymentDate,
      payment_bank: "kaspi",
      payment_phone: "+77001234567"
    }
  });
  expect(created.status()).toBe(201);
  const { family, invite } = await created.json();
  expect(invite?.code).toBeTruthy();

  // Guest opens Apple Music family via invite link
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200002");
  });

  await page.goto(`${appUrl}?tgWebAppStartParam=invite_${invite.code}`, {
    waitUntil: "domcontentloaded"
  });

  const familyCard = page.locator(".family-sub-card");
  await expect(familyCard).toBeVisible();
  await expect(familyCard).toContainText("Apple Music");

  // 1. No Apple ID input and no gating confirmation checkbox cell
  await expect(page.getByTestId("join-contact-input")).toHaveCount(0);
  await expect(page.getByTestId("join-confirm-checkbox")).toHaveCount(0);
  await expect(page.getByText("Ваш Apple ID")).toHaveCount(0);
  await expect(page.getByText("Я не менял(а) семью Apple за последний год")).toHaveCount(0);

  // 2. No members list or family audit history for non-members
  await expect(page.locator(".members-list-section")).toHaveCount(0);
  await expect(page.getByLabel("История семьи")).toHaveCount(0);

  // 3. Service rules live inside (!) in the family card (border-free, smoothly disclosed)
  const rulesTrigger = familyCard.getByTestId("family-rules-toggle");
  await expect(rulesTrigger).toBeVisible();
  expect(
    await rulesTrigger.evaluate((el) => getComputedStyle(el).borderTopWidth)
  ).toBe("0px");

  const rulesBox = page.getByTestId("join-request-rules");
  await expect(rulesBox).toBeHidden();
  await rulesTrigger.click();
  await expect(rulesBox).toBeVisible();
  await expect(rulesBox).toContainText("Правила сервиса");
  await expect(rulesBox).toContainText("Перейти в другую семью Apple можно раз в год");
  expect(
    await rulesBox.evaluate((el) => getComputedStyle(el).borderTopWidth)
  ).toBe("0px");

  await rulesTrigger.click();
  await expect(rulesBox).toBeHidden();

  // 4. Candidate sends request immediately with no checkbox gating; still not a member -> no members list
  const sendButton = page.getByTestId("detail-send-request-button");
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  await expect(page.getByText("Заявка отправлена", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".members-list-section")).toHaveCount(0);

  // 5. Once owner approves, request has no contact leaked and approved member now sees members/history
  const ownerReqs = await (
    await page.request.get(`${apiUrl}/api/families/${family.id}/requests`, {
      headers: ownerHeaders
    })
  ).json();
  expect(ownerReqs).toHaveLength(1);
  expect(ownerReqs[0].join_contact).toBeNull();
  expect(ownerReqs[0].join_contact_kind).toBeNull();

  const approved = await page.request.post(
    `${apiUrl}/api/families/requests/${ownerReqs[0].id}/approve`,
    { headers: ownerHeaders }
  );
  expect(approved.status()).toBe(200);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".members-list-section")).toBeVisible();
  await expect(page.getByLabel("История семьи")).toBeVisible();
});

test("Чужая семья в Маркете и Профиле раскрывается инлайн без отдельного окна", async ({
  page
}) => {
  const services = await (
    await page.request.get(`${apiUrl}/api/catalog/family-services`)
  ).json();
  const appleMusic = services.find((item: { slug: string }) => item.slug === "apple-music");
  expect(appleMusic).toBeTruthy();

  const nextPaymentDate = new Date(Date.now() + 20 * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);

  const created = await page.request.post(`${apiUrl}/api/families`, {
    headers: ownerHeaders,
    data: {
      service_id: appleMusic.id,
      period: "monthly",
      max_members: 4,
      total_price_kzt: 3600,
      payment_day: 20,
      next_payment_date: nextPaymentDate,
      payment_bank: "kaspi",
      payment_phone: "+77001234567"
    }
  });
  expect(created.status()).toBe(201);

  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200002");
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("market-screen")).toBeVisible();

  // Open Подписки catalog (market home redirects family cards into their own catalog before expanding)
  await page.getByTestId("family-type-subscription").click();
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();

  const expandCard = page
    .locator(".sm-listing.sm-family-expandable-card")
    .filter({ hasText: "Apple Music" })
    .first();
  await expect(expandCard).toBeVisible();

  const toggleBtn = expandCard.getByTestId("family-card");
  await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

  // Collapsed .sm-listing geometry invariant: 20px radius and card.bottom === footer.bottom
  const collapsedBox = await expandCard.evaluate((card) => {
    const footer = card.querySelector(".sm-sq-foot, .sm-listing-footer");
    if (!footer) return null;
    const cs = getComputedStyle(card);
    return {
      radius: cs.borderRadius,
      cardBottom: Math.round(card.getBoundingClientRect().bottom),
      footerBottom: Math.round(footer.getBoundingClientRect().bottom)
    };
  });
  expect(collapsedBox).not.toBeNull();
  expect(collapsedBox!.radius).toBe("20px");
  expect(collapsedBox!.cardBottom).toBe(collapsedBox!.footerBottom);

  // Tap expands inline inside Подписки catalog (never opens FamilyDetailsScreen)
  await toggleBtn.click();
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-details-screen")).toHaveCount(0);
  await expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
  await expect(expandCard).toHaveClass(/is-expanded/);

  // (!) Rules live next to title inside the expanded card and toggle smoothly
  const marketRulesBtn = expandCard.getByTestId("family-rules-toggle");
  await expect(marketRulesBtn).toBeVisible();
  const marketRulesBox = page.getByTestId("join-request-rules");
  await expect(marketRulesBox).toBeHidden();
  await marketRulesBtn.click();
  await expect(marketRulesBox).toBeVisible();
  await expect(marketRulesBox).toContainText("Перейти в другую семью Apple можно раз в год");
  await marketRulesBtn.click();
  await expect(marketRulesBox).toBeHidden();

  // No Apple ID input, no confirmation checkbox, no payment note, no member list for non-member
  await expect(page.getByTestId("join-contact-input")).toHaveCount(0);
  await expect(page.getByTestId("join-confirm-checkbox")).toHaveCount(0);
  await expect(expandCard.getByText(/Платить сейчас не нужно/)).toHaveCount(0);
  await expect(page.locator(".members-list-section")).toHaveCount(0);

  // Send join request inline (uses obsidian tactile pill style + icon matching «Мои»)
  const sendBtn = expandCard.getByTestId("detail-send-request-button");
  await expect(sendBtn).toBeEnabled();
  await expect(sendBtn.locator("svg")).toHaveCount(1);
  const btnStyle = await sendBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      bg: cs.backgroundColor,
      color: cs.color,
      height: Math.round(el.getBoundingClientRect().height)
    };
  });
  expect(btnStyle.bg).toBe("rgb(44, 44, 46)");
  expect(btnStyle.color).toBe("rgb(245, 245, 247)");
  expect(btnStyle.height).toBe(40);
  await sendBtn.click();
  await expect(expandCard.getByTestId("cancel-request-button")).toBeVisible();
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();

  // Navigate to organizer's public profile from expanded card (soft pill chip in subheader)
  const organizerBtn = expandCard.getByTestId("family-owner-profile-btn");
  await expect(organizerBtn).toBeVisible();
  const orgChipStyle = await organizerBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      bg: cs.backgroundColor,
      radius: cs.borderRadius,
      borderTop: cs.borderTopWidth
    };
  });
  expect(orgChipStyle.bg).toBe("rgba(255, 255, 255, 0.08)");
  expect(orgChipStyle.radius).toBe("999px");
  expect(orgChipStyle.borderTop).toBe("0px");
  await organizerBtn.click();
  await expect(page.getByTestId("profile-screen")).toBeVisible();

  // In organizer's public profile, tapping a family card also expands inline
  const profileFamilyCard = page
    .getByTestId("profile-screen")
    .locator(".sm-listing.sm-family-expandable-card")
    .filter({ hasText: "Apple Music" })
    .first();
  await expect(profileFamilyCard).toBeVisible();
  const profileToggle = profileFamilyCard.getByTestId("profile-offer-row");
  await expect(profileToggle).toHaveAttribute("aria-expanded", "false");

  const profileCollapsedBox = await profileFamilyCard.evaluate((card) => {
    const footer = card.querySelector(".sm-sq-foot, .sm-listing-footer");
    if (!footer) return null;
    return {
      cardBottom: Math.round(card.getBoundingClientRect().bottom),
      footerBottom: Math.round(footer.getBoundingClientRect().bottom)
    };
  });
  expect(profileCollapsedBox).not.toBeNull();
  expect(profileCollapsedBox!.cardBottom).toBe(profileCollapsedBox!.footerBottom);

  await profileToggle.click();
  await expect(page.getByTestId("profile-screen")).toBeVisible();
  await expect(page.getByTestId("family-details-screen")).toHaveCount(0);
  await expect(profileToggle).toHaveAttribute("aria-expanded", "true");
  await expect(profileFamilyCard).toHaveClass(/is-expanded/);

  const profileRulesBtn = profileFamilyCard.getByTestId("family-rules-toggle");
  await expect(profileRulesBtn).toBeVisible();
  const profileRulesBox = page.getByTestId("join-request-rules");
  await profileRulesBtn.click();
  await expect(profileRulesBox).toBeVisible();
  await expect(profileRulesBox).toContainText("Перейти в другую семью Apple можно раз в год");

  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1
  );
  expect(noHorizontalOverflow).toBe(true);

  // Catalog heading «Семейные подписки» stays single-line on 390px and 360px
  await page.getByRole("navigation", { name: "Главная навигация" }).getByRole("button", { name: "Маркет", exact: true }).click({ force: true });
  await expect(page.getByTestId("family-type-subscription")).toBeVisible();
  await page.getByTestId("family-type-subscription").click();
  const catalogHeading = page.locator(".sm-market-catalog-header h1");
  await expect(catalogHeading).toHaveText("Семейные подписки");

  const headingMetrics390 = await catalogHeading.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(cs.lineHeight),
      overflows: el.scrollWidth > el.clientWidth + 1
    };
  });
  expect(headingMetrics390.overflows).toBe(false);
  expect(headingMetrics390.height).toBeLessThanOrEqual(headingMetrics390.lineHeight * 1.35);

  const catalogBackBtn = page.getByTestId("catalog-back-btn");
  await expect(catalogBackBtn).toBeVisible();
  const backStyle = await catalogBackBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      bg: cs.backgroundColor,
      shadow: cs.boxShadow,
      borderTop: cs.borderTopWidth
    };
  });
  expect(backStyle.bg).toBe("rgb(28, 28, 30)");
  expect(backStyle.shadow).toBe("none");
  expect(backStyle.borderTop).toBe("0px");
  const [backBox, titleBox] = await Promise.all([
    catalogBackBtn.boundingBox(),
    catalogHeading.boundingBox()
  ]);
  expect(backBox).not.toBeNull();
  expect(titleBox).not.toBeNull();
  expect(backBox!.x + backBox!.width).toBeLessThan(titleBox!.x);

  await catalogBackBtn.click();
  await expect(page.getByTestId("market-screen")).toBeVisible();
});

test("Своя подписка и тариф в каталоге раскрываются инлайн без перехода в Мои", async ({
  page
}) => {
  const services = await (
    await page.request.get(`${apiUrl}/api/catalog/family-services`)
  ).json();
  const appleMusic = services.find((item: { slug: string }) => item.slug === "apple-music");
  const tariffService = services.find(
    (item: { family_type: string }) => item.family_type === "tariff"
  );
  expect(appleMusic).toBeTruthy();
  expect(tariffService).toBeTruthy();

  const nextPaymentDate = new Date(Date.now() + 20 * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);

  for (const service of [appleMusic, tariffService]) {
    const isTariff = service.family_type === "tariff";
    const created = await page.request.post(`${apiUrl}/api/families`, {
      headers: ownerHeaders,
      data: {
        service_id: service.id,
        period: "monthly",
        max_members: Math.min(4, service.max_members ?? 4),
        total_price_kzt: 4000,
        payment_day: 20,
        next_payment_date: nextPaymentDate,
        payment_bank: "kaspi",
        payment_phone: "+77001234567",
        ...(isTariff ? { plan_name: "Семейный L" } : {})
      }
    });
    expect(created.status()).toBe(201);
  }

  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200001");
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("market-screen")).toBeVisible();

  // 1. Own subscription expands inline in «Семейные подписки» catalog
  await page.getByTestId("family-type-subscription").click();
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();

  const ownSubCard = page
    .locator(".sm-listing.sm-family-expandable-card")
    .filter({ hasText: "Apple Music" })
    .first();
  await expect(ownSubCard).toBeVisible();
  const ownSubToggle = ownSubCard.getByTestId("family-card");
  await ownSubToggle.click();

  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-details-screen")).toHaveCount(0);
  await expect(ownSubToggle).toHaveAttribute("aria-expanded", "true");
  await expect(ownSubCard.getByTestId("family-owner-status")).toContainText("В поиске");
  await expect(ownSubCard.getByTestId("catalog-own-open-family")).toBeVisible();
  await expect(ownSubCard.getByTestId("catalog-own-toggle-visibility")).toBeVisible();
  await expect(ownSubCard.getByTestId("family-owner-profile-btn")).toHaveCount(0);
  await expect(ownSubCard.getByTestId("detail-send-request-button")).toHaveCount(0);

  // Hiding own subscription removes it from the public catalog in-place
  await ownSubCard.getByTestId("catalog-own-toggle-visibility").click();
  await expect(ownSubCard).toHaveCount(0);

  // 2. Own tariff expands inline in «Семейные тарифы» catalog
  await page.getByTestId("family-type-tariff").click();
  const ownTariffCard = page
    .locator(".sm-listing.sm-family-expandable-card")
    .filter({ hasText: "Семейный L" })
    .first();
  await expect(ownTariffCard).toBeVisible();
  const ownTariffToggle = ownTariffCard.getByTestId("family-card");
  await ownTariffToggle.click();

  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-details-screen")).toHaveCount(0);
  await expect(ownTariffToggle).toHaveAttribute("aria-expanded", "true");
  await expect(ownTariffCard.getByTestId("family-owner-status")).toContainText("В поиске");
  await expect(ownTariffCard.getByTestId("catalog-own-open-family")).toBeVisible();
  await expect(ownTariffCard.getByTestId("catalog-own-toggle-visibility")).toBeVisible();
});
