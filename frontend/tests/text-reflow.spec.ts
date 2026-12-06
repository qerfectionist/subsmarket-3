import { expect, test } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";
const VIEWPORTS = [
  { width: 280, height: 760 },
  { width: 320, height: 760 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 480, height: 844 },
  { width: 768, height: 900 }
];

test.use({ isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.request.post(`${apiUrl}/api/catalog/import-family-services`);
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200001");
  });
});

test("Адаптивный перенос текста сохраняет порядок, размер шрифта и не обрезает элементы на 280-768px", async ({
  page
}) => {
  await page.goto(appUrl);
  await expect(page.getByTestId("market-screen")).toBeVisible();

  const expectedMarketTitleSize = await page
    .locator(".sm-market-heading-copy h1")
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    const marketAudit = await page.evaluate(() => {
      const h1 = document.querySelector(".sm-market-heading-copy h1");
      const h1Style = h1 ? getComputedStyle(h1) : null;
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>(".sm-listing-copy strong, .sm-market-service-copy strong")
      ).filter((el) => el.getBoundingClientRect().width > 0);
      const clipped = cards
        .filter((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
        .map((el) => el.textContent?.trim());
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        h1FontSize: h1Style ? parseFloat(h1Style.fontSize) : 0,
        h1Wrap: h1Style?.overflowWrap,
        clipped
      };
    });

    expect(marketAudit.docOverflow, `market overflow at ${vp.width}px`).toBeLessThanOrEqual(1);
    expect(marketAudit.h1FontSize, `h1 font size at ${vp.width}px`).toBe(expectedMarketTitleSize);
    expect(marketAudit.h1Wrap).not.toBe("anywhere");
    expect(marketAudit.clipped, `market clipped at ${vp.width}px`).toEqual([]);
  }

  // Profile hero, merit pills & inline explain card across all widths
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("market-profile-avatar-btn").first().click();
  await expect(page.getByTestId("profile-merit-pills")).toBeVisible();
  await page.getByTestId("profile-merit-pill-top_rating").click();
  await expect(page.getByTestId("profile-merit-explain")).toBeVisible();

  let baselineTexts: string[] = [];
  let baselineExplainFont = 0;

  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    const profileAudit = await page.evaluate(() => {
      const pills = Array.from(document.querySelectorAll<HTMLElement>(".sm-profile-merit-pill"));
      const pillLabels = pills.map((p) => p.textContent?.trim() ?? "");
      const pillClipped = pills
        .filter((p) => p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2)
        .map((p) => p.textContent?.trim());
      const explain = document.querySelector<HTMLElement>("[data-testid='profile-merit-explain']");
      const desc = explain?.querySelector<HTMLElement>(".sm-profile-merit-explain-desc");
      const descStyle = desc ? getComputedStyle(desc) : null;
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        pillLabels,
        pillClipped,
        explainOverflow: explain ? explain.scrollHeight - explain.clientHeight : 0,
        descFontSize: descStyle ? parseFloat(descStyle.fontSize) : 0,
        descWordBreak: descStyle?.wordBreak,
        descOverflowWrap: descStyle?.overflowWrap
      };
    });

    if (baselineTexts.length === 0) {
      baselineTexts = profileAudit.pillLabels;
      baselineExplainFont = profileAudit.descFontSize;
    }

    expect(profileAudit.docOverflow, `profile overflow at ${vp.width}px`).toBeLessThanOrEqual(1);
    expect(profileAudit.pillLabels).toEqual(baselineTexts);
    expect(profileAudit.pillClipped, `pill clipped at ${vp.width}px`).toEqual([]);
    expect(profileAudit.explainOverflow, `explain vertical clip at ${vp.width}px`).toBeLessThanOrEqual(2);
    expect(profileAudit.descFontSize, `explain font size at ${vp.width}px`).toBe(baselineExplainFont);
    expect(profileAudit.descWordBreak).not.toBe("break-all");
    expect(profileAudit.descOverflowWrap).not.toBe("anywhere");
  }
});
