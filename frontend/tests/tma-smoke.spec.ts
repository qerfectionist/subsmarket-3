import { expect, test, type Locator, type Page } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";

test.use({
  deviceScaleFactor: 1,
  isMobile: true,
  viewport: { width: 390, height: 844 }
});

type SegmentPositionVariable = "--scope-position" | "--catalog-type-position" | "--family-type-position";

async function readSegmentIndicatorGeometry(
  scopeSwitch: Locator,
  segmentIndex: number,
  positionVariable: SegmentPositionVariable
) {
  return scopeSwitch.evaluate(
    (element, { index, variable }) => {
      const segments = Array.from(element.querySelectorAll("button"));
      const target = segments[index];
      if (!target) throw new Error("Scope segment is missing");

      const switchBox = element.getBoundingClientRect();
      const segmentBox = target.getBoundingClientRect();
      const switchStyle = getComputedStyle(element);
      const indicatorStyle = getComputedStyle(element, "::before");
      const indicatorWidth = Number.parseFloat(indicatorStyle.width);
      const indicatorGap = Number.parseFloat(switchStyle.gap);
      const position = Number(element.style.getPropertyValue(variable));

      return {
        position,
        indicatorWidth,
        indicatorLeft:
          switchBox.left +
          Number.parseFloat(switchStyle.borderLeftWidth) +
          Number.parseFloat(switchStyle.paddingLeft) +
          position * (indicatorWidth + indicatorGap),
        segmentWidth: segmentBox.width,
        segmentLeft: segmentBox.left
      };
    },
    { index: segmentIndex, variable: positionVariable }
  );
}

async function readScopeMotion(scopeSwitch: Locator) {
  return scopeSwitch.evaluate((element) => {
    const track = document.querySelector<HTMLElement>(".my-product-scope-swipe-track");
    const pager = document.querySelector<HTMLElement>(".my-product-scope-swipe-viewport");
    if (!track || !pager) throw new Error("My product scope motion elements are missing");

    const readTranslateX = (transform: string) =>
      transform === "none" ? 0 : new DOMMatrix(transform).m41;
    // Шаг берём из реальной раскладки сегментов, а не из магической константы:
    // иначе допуск теста съедает расхождение самой формулы.
    const segments = Array.from(element.querySelectorAll("button")).map((button) =>
      button.getBoundingClientRect()
    );
    const segmentStep =
      segments.length > 1
        ? segments[1].left - segments[0].left
        : element.getBoundingClientRect().width;
    const panes = Array.from(track.querySelectorAll<HTMLElement>(".my-product-scope-swipe-pane"));
    const contentStep =
      panes.length > 1
        ? panes[1].getBoundingClientRect().left - panes[0].getBoundingClientRect().left
        : pager.getBoundingClientRect().width;
    const indicatorX = readTranslateX(getComputedStyle(element, "::before").transform);
    const trackX = readTranslateX(getComputedStyle(track).transform);

    return {
      isMoving: element.dataset.scopeDragging === "true",
      position: Number(element.style.getPropertyValue("--scope-position")),
      indicatorPosition: indicatorX / segmentStep,
      contentPosition: -trackX / contentStep,
      transitionDuration: getComputedStyle(element, "::before").transitionDuration
    };
  });
}

async function waitForScopeSettled(scopeSwitch: Locator, targetIndex: number) {
  await expect
    .poll(async () =>
      scopeSwitch.evaluate(
        (element, index) => {
          const position = Number(element.style.getPropertyValue("--scope-position"));
          return (
            element.dataset.scopeDragging === undefined && Math.abs(position - index) < 0.001
          );
        },
        targetIndex
      )
    )
    .toBe(true);
}

test("Mini App renders market, create, my, and family details", async ({ page }) => {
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

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("market-screen")).toBeVisible();
  await expect(page.getByTestId("market-search-input")).toBeVisible();
  await expect(page.getByTestId("family-type-subscription")).toBeVisible();
  await expect(page.getByTestId("family-type-tariff")).toBeVisible();
  const bottomNav = page.getByRole("navigation", { name: "Главная навигация" });
  await expect(bottomNav).toBeVisible();
  // The default Spotify-style dock keeps "Создать" inside the nav: 4 buttons.
  await expect(bottomNav.locator("button")).toHaveCount(4);
  await expect(bottomNav).toContainText("Маркет");
  await expect(bottomNav).toContainText("Мои");
  await expect(bottomNav).toContainText("Заявки");
  await expect(page.locator(".subs-dock-create")).toContainText("Создать");

  // The profile opens from the avatar in the Market header; the dock keeps «Маркет» active.
  await page.getByTestId("market-profile-avatar-btn").click();
  await expect(page.getByTestId("profile-screen")).toBeVisible();
  const marketTab = bottomNav.getByRole("button", { name: "Маркет", exact: true });
  await expect(marketTab).toHaveAttribute("aria-current", "page");
  await marketTab.click();
  await expect(page.getByTestId("market-screen")).toBeVisible();
  await expect(page.getByTestId("profile-screen")).toHaveCount(0);

  await page.getByTestId("family-type-tariff").click({ force: true });
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-type-tariff")).toHaveAttribute("aria-pressed", "true");
  await bottomNav.getByRole("button", { name: "Маркет", exact: true }).click({
    force: true
  });
  await expect(page.getByTestId("market-screen")).toBeVisible();

  await page.getByTestId("family-type-subscription").click({ force: true });
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-type-subscription")).toHaveAttribute("aria-pressed", "true");
  await bottomNav.getByRole("button", { name: "Маркет", exact: true }).click({
    force: true
  });
  await expect(page.getByTestId("market-screen")).toBeVisible();

  await page.getByTestId("market-buy-gigabytes").click({ force: true });
  await expect(page.getByTestId("gigabytes-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Гигабайты", level: 1 })).toBeVisible();
  await expect(bottomNav.getByRole("button", { name: "Маркет", exact: true })).toHaveAttribute("aria-current", "page");
  await bottomNav.getByRole("button", { name: "Маркет", exact: true }).click({ force: true });
  await expect(page.getByTestId("market-screen")).toBeVisible();

  await page.getByTestId("market-buy-accounts").click({ force: true });
  await expect(page.getByTestId("accounts-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Аккаунты", level: 1 })).toBeVisible();
  await expect(bottomNav.getByRole("button", { name: "Маркет", exact: true })).toHaveAttribute("aria-current", "page");
  await bottomNav.getByRole("button", { name: "Маркет", exact: true }).click({ force: true });
  await expect(page.getByTestId("market-screen")).toBeVisible();

  await bottomNav.getByRole("button", { name: "Маркет", exact: true }).click({ force: true });
  await expect(page.getByTestId("market-search-input")).toBeVisible();

  await page.locator(".subs-dock-create").getByRole("button", { name: "Создать", exact: true }).click({ force: true });
  // «Создать» opens on its menu; every row opens its form with a back arrow to the menu.
  await expect(page.getByTestId("create-home")).toBeVisible();
  await expect(bottomNav.getByRole("button", { name: "Создать", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByTestId("create-kind-accounts").click({ force: true });
  await expect(page.getByTestId("accounts-screen")).toBeVisible();
  await page.getByTestId("create-form-back").click({ force: true });
  await page.getByTestId("create-kind-gigabytes").click({ force: true });
  await expect(page.getByTestId("gb-operator-tele2")).toBeVisible();
  await page.getByTestId("create-form-back").click({ force: true });
  await page.getByTestId("create-kind-tariff").click({ force: true });
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "service");
  await expect(page.getByTestId("create-service-search")).toBeVisible();
  await page.getByTestId("create-form-back").click({ force: true });
  await expect(page.getByTestId("create-home")).toBeVisible();

  await bottomNav.getByRole("button", { name: "Мои", exact: true }).click({ force: true });
  await expect(
    page.locator(".family-workspace, .empty-state, [data-testid='family-list-skeleton']").first()
  ).toBeVisible();
  await expect(page.getByTestId("my-screen")).toBeVisible();
  await expect(page.getByTestId("my-screen").locator(".my-requests-section")).toHaveCount(0);

  await bottomNav.getByRole("button", { name: "Заявки", exact: true }).click({ force: true });
  await expect(page.getByTestId("actions-screen")).toBeVisible();
  await expect(page.getByTestId("actions-summary")).toHaveCount(0);

  const relevantMessages = messages.filter(
    (message) =>
      !message.includes("telegram.org/js/telegram-web-app.js") &&
      !message.includes("not supported in version 6.0") &&
      !message.includes("net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin") &&
      !message.includes("React DevTools") &&
      !message.includes("WebSocket") &&
      !message.includes("[vite]")
  );
  expect(relevantMessages).toEqual([]);
});

test("Catalog section count matches the listed offers", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByTestId("family-type-tariff").click({ force: true });
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(page.getByTestId("family-type-tariff")).toHaveAttribute("aria-pressed", "true");

  const pane = page.locator(".sm-market-catalog-swipe-pane[data-catalog-type='tariff']");
  const cards = pane.locator(".sm-listing");
  const emptyState = pane.locator(".sm-market-empty");
  await expect(cards.or(emptyState).first()).toBeVisible();

  const count = page.locator(".sm-market-section-heading-copy .sm-market-section-count");
  const cardCount = await cards.count();
  if (cardCount === 0) {
    // Пустой каталог: рядом с заголовком цифры нет.
    await expect(count).toHaveCount(0);
    return;
  }
  await expect(count).toBeVisible();
  const countValue = Number.parseInt((await count.textContent()) ?? "", 10);
  expect(countValue).toBe(cardCount);
});

test("Family catalog switches with a horizontal swipe", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByTestId("family-type-subscription").click({ force: true });
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  // Заголовок раздела меняется по продуктовым решениям, поэтому проверяем саму
  // секцию каталога, а не её формулировку.
  await expect(page.locator(".sm-market-family-section")).toBeVisible();

  const viewport = page.locator(".sm-market-catalog-swipe-viewport");
  const box = await viewport.boundingBox();
  if (!box) throw new Error("Family catalog swipe viewport is not measurable");

  const y = box.y + Math.min(box.height / 2, 180);
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, y, { steps: 10 });
  await page.mouse.up();

  await expect(page.getByTestId("family-type-tariff")).toHaveAttribute("aria-pressed", "true");
  const tariffPane = page.locator(".sm-market-catalog-swipe-pane[data-catalog-type='tariff']");
  await expect(tariffPane).toHaveAttribute("aria-hidden", "false");
  await expect(tariffPane.getByRole("heading", { name: /Доступные|Доступных тарифов пока нет/ })).toBeVisible();

  // Swipe back: tariff -> subscription
  await page.mouse.move(box.x + box.width * 0.2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, y, { steps: 10 });
  await page.mouse.up();

  await expect(page.getByTestId("family-type-subscription")).toHaveAttribute("aria-pressed", "true");
});

test("My sections switch with a horizontal swipe", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  await expect(scopeSwitch.getByRole("button", { name: "Семьи", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    page.getByRole("group", { name: "Тип семейного предложения", exact: true })
  ).toHaveCount(0);
  const pager = page.locator(".my-product-scope-swipe-viewport");
  const box = await pager.boundingBox();
  if (!box) throw new Error("My product scope pager is not measurable");

  const y = box.y + Math.min(box.height / 2, 180);
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, y, { steps: 10 });
  await page.mouse.up();

  await expect(scopeSwitch.getByRole("button", { name: "Аккаунты", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    page.locator(".my-product-scope-swipe-pane[data-product-scope='accounts']")
  ).toHaveAttribute("aria-hidden", "false");
});

test("My sections swipe snaps back cleanly on slight gesture without freezing", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  await scopeSwitch.getByRole("button", { name: "ГБ", exact: true }).click({ force: true });
  await expect(
    page.locator(".my-product-scope-swipe-pane[data-product-scope='gigabytes']")
  ).toHaveAttribute("aria-hidden", "false");

  const pager = page.locator(".my-product-scope-swipe-viewport");
  const box = await pager.boundingBox();
  if (!box) throw new Error("My product scope pager is not measurable");

  const y = box.y + Math.min(box.height / 2, 180);
  // Slight swipe left (15px) + slight vertical movement (20px)
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 - 15, y + 20, { steps: 5 });
  await page.mouse.up();

  // Wait for spring animation to finish
  await page.waitForTimeout(350);

  // Take screenshot for visual inspection
  await page.screenshot({
    path: test.info().outputPath("screen_my_gb_slight_swipe_fixed.png")
  });

  // Verify track is not stuck / shifted: position is back at gigabytes (2), transform is correct
  await expect(scopeSwitch.getByRole("button", { name: "ГБ", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    page.locator(".my-product-scope-swipe-pane[data-product-scope='gigabytes']")
  ).toHaveAttribute("aria-hidden", "false");

  // Clicking another tab must work immediately without being locked
  await scopeSwitch.getByRole("button", { name: "Семьи", exact: true }).click({ force: true });
  await expect(scopeSwitch.getByRole("button", { name: "Семьи", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    page.locator(".my-product-scope-swipe-pane[data-product-scope='families']")
  ).toHaveAttribute("aria-hidden", "false");
});

test("My sections switch tabs via mobile touch swipe sequence", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const pager = page.locator(".my-product-scope-swipe-viewport");
  const box = await pager.boundingBox();
  if (!box) throw new Error("My product scope pager is not measurable");

  const startX = box.x + box.width * 0.8;
  const startY = box.y + 120;
  const endX = box.x + box.width * 0.2;

  await page.evaluate(async ({ startX, startY, endX }) => {
    const vp = document.querySelector(".my-product-scope-swipe-viewport") as HTMLElement;
    vp.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, cancelable: true, pointerId: 99, pointerType: "touch", clientX: startX, clientY: startY
    }));

    for (let i = 1; i <= 6; i++) {
      const curX = startX + (endX - startX) * (i / 6);
      vp.dispatchEvent(new PointerEvent("pointermove", {
        bubbles: true, cancelable: true, pointerId: 99, pointerType: "touch", clientX: curX, clientY: startY
      }));
      await new Promise((r) => setTimeout(r, 16));
    }

    vp.dispatchEvent(new PointerEvent("lostpointercapture", {
      bubbles: true, cancelable: true, pointerId: 99, pointerType: "touch", clientX: endX, clientY: startY
    }));

    vp.dispatchEvent(new PointerEvent("pointerup", {
      bubbles: true, cancelable: true, pointerId: 99, pointerType: "touch", clientX: endX, clientY: startY
    }));
  }, { startX, startY, endX });

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  await expect(scopeSwitch.getByRole("button", { name: "Аккаунты", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await page.waitForTimeout(400);
  await page.screenshot({
    path: test.info().outputPath("screen_my_swiped_to_accounts.png")
  });
});

test("My scope indicator moves to the tapped segment and content follows", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  const accountsButton = scopeSwitch.getByRole("button", { name: "Аккаунты", exact: true });
  await accountsButton.dispatchEvent("click");

  // Since the swipe rework a tap is not a drag: the capsule lands on the tapped
  // segment at once and the content pane springs after it.
  const motion = await readScopeMotion(scopeSwitch);
  expect(motion.isMoving).toBe(false);
  expect(motion.position).toBe(1);
  expect(motion.indicatorPosition).toBeCloseTo(1, 2);
  expect(motion.contentPosition).toBeGreaterThan(0);
  expect(motion.transitionDuration).toBe("0s");
  await expect(accountsButton).toHaveAttribute("aria-pressed", "true");

  await waitForScopeSettled(scopeSwitch, 1);
  // The capsule is already in place; wait for the content spring to catch up.
  await expect
    .poll(async () => {
      const settled = await readScopeMotion(scopeSwitch);
      return Math.abs(settled.indicatorPosition - settled.contentPosition);
    })
    .toBeLessThan(0.01);
  expect((await readScopeMotion(scopeSwitch)).transitionDuration).toBe("0s");
});

test("My scope switches on release, not on pointer down", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  const accountsButton = scopeSwitch.getByRole("button", { name: "Аккаунты", exact: true });
  const box = await accountsButton.boundingBox();
  if (!box) throw new Error("Accounts scope button is not measurable");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();

  // Pointer down only starts tracking a possible swipe; the segment switches on
  // release, so nothing moves while the finger is still down.
  const motion = await readScopeMotion(scopeSwitch);
  const appearance = await scopeSwitch.evaluate((element) => ({
    transitionDuration: getComputedStyle(element, "::before").transitionDuration,
    indicatorShadow: getComputedStyle(element, "::before").boxShadow,
    tokenIndicatorShadow: (() => {
      const probe = document.createElement("span");
      probe.style.boxShadow = getComputedStyle(document.documentElement)
        .getPropertyValue("--app-nav-active-shadow")
        .trim();
      document.body.appendChild(probe);
      const resolved = getComputedStyle(probe).boxShadow;
      probe.remove();
      return resolved;
    })(),
    activeButton: element.querySelector("button.ui-button-primary")
      ? (() => {
          const button = element.querySelector("button.ui-button-primary");
          if (!button) return null;
          const styles = getComputedStyle(button);
          return {
            backgroundColor: styles.backgroundColor,
            boxShadow: styles.boxShadow,
            transform: styles.transform
          };
        })()
      : null
  }));
  await page.mouse.up();
  expect(motion.isMoving).toBe(false);
  expect(motion.indicatorPosition).toBeCloseTo(0, 2);
  expect(motion.contentPosition).toBeCloseTo(0, 2);
  await expect(accountsButton).toHaveAttribute("aria-pressed", "true");
  expect(appearance.transitionDuration).toBe("0s");
  // Индикатор «Моих» выровнен с Маркетом и использует токен подсветки навигации.
  expect(appearance.indicatorShadow).toBe(appearance.tokenIndicatorShadow);
  expect(appearance.activeButton).toEqual({
    backgroundColor: "rgba(0, 0, 0, 0)",
    boxShadow: "none",
    transform: "none"
  });
  await expect(accountsButton).toHaveAttribute("aria-pressed", "true");
});

test("My scope indicator matches its segment geometry", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  const gigabytesButton = scopeSwitch.getByRole("button", { name: "ГБ", exact: true });
  await gigabytesButton.click();
  await expect(gigabytesButton).toHaveAttribute("aria-pressed", "true");
  // Индикатор доезжает анимацией, поэтому сначала ждём остановки.
  await expect
    .poll(async () =>
      scopeSwitch.evaluate((element) => Number(element.style.getPropertyValue("--scope-position")))
    )
    .toBeGreaterThan(1.99);

  const geometry = await readSegmentIndicatorGeometry(scopeSwitch, 2, "--scope-position");

  expect(geometry.position).toBeGreaterThan(1.99);
  expect(Math.abs(geometry.indicatorWidth - geometry.segmentWidth)).toBeLessThan(1);
  expect(Math.abs(geometry.indicatorLeft - geometry.segmentLeft)).toBeLessThan(1);
});

test("Market catalog indicator matches its segment geometry", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  const tariffButton = page.getByTestId("family-type-tariff");
  await tariffButton.click({ force: true });
  await expect(page.getByTestId("family-catalog-screen")).toBeVisible();
  await expect(tariffButton).toHaveAttribute("aria-pressed", "true");

  const scopeSwitch = page.locator(".sm-market-family-type-switch");
  // Капсула доезжает анимацией, поэтому сначала ждём остановки.
  await expect
    .poll(async () =>
      scopeSwitch.evaluate((element) =>
        Number(element.style.getPropertyValue("--catalog-type-position"))
      )
    )
    .toBeGreaterThan(0.99);

  const geometry = await readSegmentIndicatorGeometry(scopeSwitch, 1, "--catalog-type-position");

  expect(geometry.position).toBeGreaterThan(0.99);
  expect(Math.abs(geometry.indicatorWidth - geometry.segmentWidth)).toBeLessThan(1);
  expect(Math.abs(geometry.indicatorLeft - geometry.segmentLeft)).toBeLessThan(1);
});

test("My scope indicator follows the pointer during a swipe", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const pager = page.locator(".my-product-scope-swipe-viewport");
  const scopeSwitch = page.locator(".product-scope-switch");
  const box = await pager.boundingBox();
  if (!box) throw new Error("My product scope pager is not measurable");

  const y = box.y + Math.min(box.height / 2, 180);
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 1 });

  await expect(scopeSwitch).toHaveAttribute("data-scope-dragging", "true");
  const indicator = await scopeSwitch.evaluate((element) => ({
    position: Number(element.style.getPropertyValue("--scope-position")),
    transitionDuration: getComputedStyle(element, "::before").transitionDuration
  }));
  expect(indicator.position).toBeGreaterThan(0.1);
  expect(indicator.position).toBeLessThan(0.6);
  expect(indicator.transitionDuration).toBe("0s");

  await page.mouse.up();
  await page.waitForTimeout(40);
  const settlingMotion = await readScopeMotion(scopeSwitch);
  expect(Math.abs(settlingMotion.indicatorPosition - settlingMotion.contentPosition)).toBeLessThan(0.06);
  expect(settlingMotion.transitionDuration).toBe("0s");
  await expect(scopeSwitch).not.toHaveAttribute("data-scope-dragging", "true");

  const settledMotion = await readScopeMotion(scopeSwitch);
  expect(Math.abs(settledMotion.indicatorPosition - settledMotion.contentPosition)).toBeLessThan(0.01);
});

test("My families filter chips work in the families scope", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  const familiesButton = scopeSwitch.getByRole("button", { name: "Семьи", exact: true });
  await expect(familiesButton).toHaveAttribute("aria-pressed", "true");

  // Role chip cycles through: Участвую -> Организую -> Все роли
  const roleChip = page.getByTestId("my-family-role-chip");
  await expect(roleChip).toBeVisible();
  await expect(page.getByTestId("my-family-role-label")).toHaveText("Все роли");

  await roleChip.click({ force: true });
  await expect(page.getByTestId("my-family-role-label")).toHaveText("Участвую");

  await roleChip.click({ force: true });
  await expect(page.getByTestId("my-family-role-label")).toHaveText("Организую");

  await roleChip.click({ force: true });
  await expect(page.getByTestId("my-family-role-label")).toHaveText("Все роли");

  // Category filter cycles through: Тарифы -> Подписки -> Все
  const familyTypeFilter = page.getByTestId("my-family-filter-button");
  await expect(familyTypeFilter).toBeVisible();
  await familyTypeFilter.click();
  await expect(page.getByTestId("my-family-filter-label")).toHaveText("Тарифы");
  await familyTypeFilter.click();
  await expect(page.getByTestId("my-family-filter-label")).toHaveText("Подписки");
  await familyTypeFilter.click();
  await expect(page.getByTestId("my-family-filter-label")).toHaveText("Все");

  // Filter row must not overflow horizontally
  const filterRowMetrics = await page.locator(".my-product-scope-swipe-pane[data-product-scope=\"families\"][aria-hidden=\"false\"] .my-family-filter-row").evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth
  }));
  expect(filterRowMetrics.scrollWidth).toBeLessThanOrEqual(filterRowMetrics.clientWidth + 1);

  await page.getByRole("button", { name: "Календарь", exact: true }).click({ force: true });
  const calendarGridMetrics = await page.locator('.my-payment-calendar-hero .calendar__grid[role="grid"]').evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth
  }));
  expect(calendarGridMetrics.scrollWidth).toBeLessThanOrEqual(calendarGridMetrics.clientWidth + 1);
});

test("My accounts opens purchase orders from the header", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();

  const scopeSwitch = page.getByRole("group", { name: "Разделы", exact: true });
  const subscriptionsPagerGap = await page.evaluate(() => {
    const filters = document.querySelector<HTMLElement>(".my-screen-filters");
    const pager = document.querySelector<HTMLElement>(".my-product-scope-swipe-viewport");
    if (!filters || !pager) throw new Error("Subscriptions layout elements were not found");
    const filtersBox = filters.getBoundingClientRect();
    const pagerBox = pager.getBoundingClientRect();
    return pagerBox.top - filtersBox.bottom;
  });
  await scopeSwitch.getByRole("button", { name: "Аккаунты", exact: true }).click();
  const accountsPagerGap = await page.evaluate(() => {
    const filters = document.querySelector<HTMLElement>(".my-screen-filters");
    const pager = document.querySelector<HTMLElement>(".my-product-scope-swipe-viewport");
    if (!filters || !pager) throw new Error("Accounts layout elements were not found");
    const filtersBox = filters.getBoundingClientRect();
    const pagerBox = pager.getBoundingClientRect();
    return pagerBox.top - filtersBox.bottom;
  });
  expect(Math.abs(accountsPagerGap - subscriptionsPagerGap)).toBeLessThanOrEqual(1);
  const accountFilterChips = page.locator("[data-testid=\"my-accounts-screen\"] .sm-market-filter-chip");
  await expect(accountFilterChips).toHaveCount(1);
  await expect(accountFilterChips).toHaveText("Все");
  await expect(accountFilterChips).toHaveAttribute("aria-pressed", "false");
  const accountFilterRowMetrics = await page.locator("[data-testid=\"my-accounts-screen\"] .my-family-filter-row").evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth
  }));
  expect(accountFilterRowMetrics.scrollWidth).toBeLessThanOrEqual(accountFilterRowMetrics.clientWidth + 1);
  await accountFilterChips.click();
  await expect(accountFilterChips).toHaveText("Опубликовано");
  await expect(accountFilterChips).toHaveAttribute("aria-pressed", "true");
  await accountFilterChips.click();
  await expect(accountFilterChips).toHaveText("Приостановлено");
  await expect(accountFilterChips).toHaveAttribute("aria-pressed", "true");
  await accountFilterChips.click();
  await expect(accountFilterChips).toHaveText("Все");
  await expect(accountFilterChips).toHaveAttribute("aria-pressed", "false");

  const ordersTrigger = page.getByTestId("my-accounts-orders-trigger");
  await expect(ordersTrigger).toHaveAccessibleName("История");
  await expect(ordersTrigger.locator(".sm-system-symbol")).toHaveCount(1);
  await expect(ordersTrigger).not.toContainText("История");
  await page.screenshot({ path: test.info().outputPath("history_before_open.png") });
  await ordersTrigger.click();
  await expect(page.getByTestId("my-screen")).toBeVisible();
  await expect(page.getByTestId("accounts-screen")).toHaveCount(0);
  await expect(ordersTrigger).toHaveAttribute("aria-expanded", "true");
  const accountOrdersDisclosure = page.locator("#my-account-orders");
  await expect(accountOrdersDisclosure).toHaveAttribute("aria-hidden", "false");
  await expect(accountOrdersDisclosure.getByRole("heading", { name: "История", exact: true })).toBeVisible();
  const historyChip = accountOrdersDisclosure.getByTestId("my-history-filter-chip");
  await expect(historyChip).toBeVisible();
  await expect(historyChip).toHaveText("Покупки");
  const chipHeight = await historyChip.evaluate((el) => parseFloat(window.getComputedStyle(el).minHeight || window.getComputedStyle(el).height));
  expect(chipHeight).toBeGreaterThanOrEqual(28);

  await expect(accountOrdersDisclosure.getByText("Покупок пока нет", { exact: true })).toBeVisible();
  await expect(accountOrdersDisclosure.locator(".my-account-orders-empty-state")).toHaveCSS("border-style", "none");
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath("history_purchases.png") });

  await historyChip.click();
  await expect(historyChip).toHaveText("Продажи");
  await expect(accountOrdersDisclosure.getByText("Продаж пока нет", { exact: true })).toBeVisible();
  await page.waitForTimeout(200);
  await page.screenshot({ path: test.info().outputPath("history_sales.png") });

  await ordersTrigger.click();
  await expect(ordersTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(accountOrdersDisclosure).toHaveAttribute("aria-hidden", "true");

  await scopeSwitch.getByRole("button", { name: "ГБ", exact: true }).click();

  const gbOrdersTrigger = page.getByTestId("my-gigabytes-orders-trigger");
  await expect(gbOrdersTrigger).toHaveAccessibleName("История");
  await gbOrdersTrigger.click();
  await expect(gbOrdersTrigger).toHaveAttribute("aria-expanded", "true");
  const gbOrdersDisclosure = page.locator("#my-gigabytes-orders");
  await expect(gbOrdersDisclosure).toHaveAttribute("aria-hidden", "false");
  await expect(gbOrdersDisclosure.getByText("Покупок пока нет", { exact: true })).toBeVisible();
  await gbOrdersTrigger.click();
  await expect(gbOrdersTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(gbOrdersDisclosure).toHaveAttribute("aria-hidden", "true");

  const statusChip = page.getByTestId("my-gigabytes-status-chip");
  await expect(statusChip).toHaveText("Все");
  await statusChip.click();
  await expect(statusChip).toHaveText("Опубликовано");
});

test("My accounts history renders orders list without horizontal overflow", async ({ page }) => {
  await page.route("**/api/marketplace/accounts/requests/me?role=buyer*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "req-1",
            listing_id: "list-1",
            title: "Canva Pro годовая подписка",
            service_slug: "canva",
            service_name: "Canva",
            price_kzt: 2490,
            status: "pending",
            buyer_user_id: 1,
            seller_user_id: 2,
            counterparty_username: null,
            can_remind: false,
            created_at: "2026-09-18T22:32:00Z",
            updated_at: "2026-09-18T22:32:00Z"
          },
          {
            id: "req-2",
            listing_id: "list-2",
            title: "Gemini Advanced на 1 месяц",
            service_slug: "gemini",
            service_name: "Gemini",
            price_kzt: 1890,
            status: "accepted",
            buyer_user_id: 1,
            seller_user_id: 2,
            counterparty_username: "demo_owner",
            telegram_url: "https://t.me/demo_owner",
            created_at: "2026-09-18T20:17:00Z",
            updated_at: "2026-09-18T20:17:00Z"
          },
          {
            id: "req-3",
            listing_id: "list-3",
            title: "ChatGPT Plus",
            service_slug: "chatgpt",
            service_name: "ChatGPT",
            price_kzt: 990,
            status: "closed",
            buyer_user_id: 1,
            seller_user_id: 2,
            counterparty_username: "demo_owner",
            created_at: "2026-09-17T23:17:00Z",
            updated_at: "2026-09-17T23:17:00Z"
          }
        ],
        next_cursor: null
      })
    });
  });

  await page.route("**/api/marketplace/accounts/listings/me*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "acc-1",
            title: "ChatGPT Plus",
            description: "Готовый аккаунт",
            price_kzt: 1090,
            status: "active",
            service: {
              slug: "chatgpt",
              name: "ChatGPT"
            },
            owner: {
              id: 1,
              avatar_name: "lunarsalamander"
            },
            created_at: "2026-09-18T20:00:00Z"
          }
        ],
        next_cursor: null
      })
    });
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.getByRole("group", { name: "Разделы", exact: true }).getByRole("button", { name: "Аккаунты", exact: true }).click();
  const ordersTrigger = page.getByTestId("my-accounts-orders-trigger");
  await ordersTrigger.click();

  const accountOrdersDisclosure = page.locator("#my-account-orders");
  await expect(accountOrdersDisclosure.getByRole("heading", { name: "История", exact: true })).toBeVisible();
  await expect(accountOrdersDisclosure.locator(".my-family-section-count")).toHaveText("3");
  const historyChip = accountOrdersDisclosure.getByTestId("my-history-filter-chip");
  await expect(historyChip).toHaveText("Покупки");
  // The list shows short names: the term stays on the order itself.
  await expect(accountOrdersDisclosure.getByText("Canva Pro", { exact: true })).toBeVisible();
  await expect(accountOrdersDisclosure.getByText("Gemini Advanced", { exact: true })).toBeVisible();
  await expect(accountOrdersDisclosure.getByText("ChatGPT Plus")).toBeVisible();

  const notifyBtn = accountOrdersDisclosure.getByRole("button", { name: "Уведомить", exact: true });
  await expect(notifyBtn).toBeVisible();

  await notifyBtn.click();
  const toast = page.locator("[data-sileo-toast]");
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("Повторить можно через 1 час");

  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath("toast_at_top.png") });

  await expect(toast).toHaveCount(0, { timeout: 8000 });

  await page.waitForTimeout(200);
  await page.screenshot({ path: test.info().outputPath("history_with_3_orders.png") });
});

test("Mini App keeps readable surfaces with legacy Telegram dark theme params", async ({
  page
}) => {
  await page.route("https://telegram.org/js/telegram-web-app.js*", (route) => route.abort());
  await page.addInitScript(() => {
    Object.defineProperty(window, "Telegram", {
      configurable: true,
      value: {
        WebApp: {
          colorScheme: "dark",
          themeParams: {
            bg_color: "#212121",
            text_color: "#ffffff",
            hint_color: "#aaaaaa",
            button_color: "#8774e1",
            button_text_color: "#ffffff"
          },
          version: "8.0",
          ready: () => undefined,
          expand: () => undefined,
          isVersionAtLeast: () => true,
          setHeaderColor: () => undefined,
          setBackgroundColor: () => undefined,
          setBottomBarColor: () => undefined,
          disableVerticalSwipes: () => undefined,
          enableVerticalSwipes: () => undefined,
          onEvent: () => undefined,
          offEvent: () => undefined
        }
      }
    });
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("market-screen")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/tma-dark/);
  await expect(page.locator("html")).toHaveClass(/dark/);

  const colors = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) throw new Error(`Missing element: ${selector}`);
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, color: style.color };
    };

    return {
      market: read("[data-testid='market-screen']"),
      title: read("[data-testid='family-type-subscription']"),
      avatar: read(".sm-market-avatar-button"),
      bottomNav: read("nav[aria-label='Главная навигация']")
    };
  });

    expect(colors.market.background).not.toBe("rgb(255, 255, 255)");
    expect(colors.market.background).toBe("rgb(8, 8, 10)");
    expect(colors.avatar.background).toBe("rgba(0, 0, 0, 0)");
  expect(colors.title.color).not.toBe(colors.market.background);
  expect(colors.bottomNav.background).not.toBe("rgb(255, 255, 255)");
});
