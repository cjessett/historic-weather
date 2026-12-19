import { test, expect } from "@playwright/test";
for (const width of [390, 1280]) {
  test("offline replay, navigation and units at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.route("https://storage.googleapis.com/**", (r) => r.abort());
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./");
    await expect(page.locator(".status")).toHaveCount(0);
    await expect(page.locator("canvas")).toBeVisible();
    await expect
      .poll(() =>
        page.locator("canvas").evaluate((el) => {
          const c = (el as HTMLCanvasElement).getContext("2d")!;
          return new Set(
            c.getImageData(
              0,
              Math.floor(c.canvas.height / 2),
              c.canvas.width,
              1,
            ).data,
          ).size;
        }),
      )
      .toBeGreaterThan(20);
    await page.locator("canvas").click({ position: { x: width / 2, y: 300 } });
    await expect(page.locator(".reading")).toContainText("m height");
    await page.getByLabel("Zoom in").click();
    await expect(page).toHaveURL(/z=1.50/);
    await page.getByLabel("Reset map").click();
    await page.getByLabel("Next six hours").click();
    await expect(page.getByLabel("UTC date")).toHaveValue("2023-01-10");
    await expect(page.getByLabel("UTC time")).toHaveValue("0");
    await page.getByLabel("Previous six hours").click();
    for (const name of [
      /6-hour precipitation/,
      /24-hour precipitation/,
      /10 m wind/,
      /500 mb height anomaly/,
    ]) {
      await page.locator(".layer").click();
      await page.locator(".options").getByRole("button", { name }).click();
      await expect(page.locator(".status")).toHaveCount(0);
      await expect(page.locator(".layer")).toContainText(name);
    }
    await page.getByLabel("Switch units").click();
    await expect(page).toHaveURL(/units=metric/);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByLabel("UTC date")).toHaveValue("2023-01-10");
    await page.getByLabel("Pause").click();
    await page.getByLabel("About the data").click();
    await expect(page.getByRole("dialog")).toContainText("WeatherBench");
    await page.getByLabel("Close").click();
    await page.getByLabel("UTC date").fill("2016-02-29");
    await expect(page.locator(".status")).toContainText("Frame unavailable", {
      timeout: 15000,
    });
    await page.getByText("Open Jan 2023 replay").click();
    await expect(page.locator(".status")).toHaveCount(0);
    await expect(page.getByLabel("UTC time")).toHaveValue("18");
    expect(errors).toEqual([]);
  });
}
