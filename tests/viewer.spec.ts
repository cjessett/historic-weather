import { test, expect } from "@playwright/test";
// Both dates have packaged height grids. A later metadata date than the
// original demo makes a hardcoded startup date fail without live downloads.
async function mockArchive(page: import("@playwright/test").Page) {
  await page.route("https://storage.googleapis.com/**", (route) =>
    route.fulfill({
      json: {
        metadata: {
          ".zattrs": {
            valid_time_stop: "2023-01-09",
            valid_time_stop_era5t: "2023-01-10",
          },
        },
      },
    }),
  );
}

test("an existing shared view survives the archive lookup and reload", async ({
  page,
}) => {
  await mockArchive(page);
  const query =
    "?t=2023-01-09T18%3A00Z&layer=wind&x=-119.750&y=34.500&z=3.00&units=metric";
  await page.goto("./" + query);
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(page.getByLabel("UTC date")).toHaveAttribute(
    "max",
    "2023-01-10",
  );
  await expect(page.getByLabel("UTC date")).toHaveValue("2023-01-09");
  await expect(page.locator(".layer")).toContainText("10 m wind");
  await expect(page.getByLabel("Switch units")).toContainText("mm");
  await page.getByLabel("Switch units").click();
  await expect(page).toHaveURL(
    (url) => url.search === query.replace("metric", "us"),
  );
  await page.reload();
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(page.getByLabel("UTC date")).toHaveValue("2023-01-09");
  await expect(page.locator(".layer")).toContainText("10 m wind");
});

for (const width of [390, 1280]) {
  test(
    "latest opens with a clean address at " + width,
    async ({ page, context }) => {
      await page.setViewportSize({ width, height: 820 });
      await mockArchive(page);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto("./");
      await expect(page.locator(".status")).toHaveCount(0);
      await expect(page.getByLabel("UTC date")).toHaveValue("2023-01-10");
      await expect(page.getByLabel("UTC time")).toHaveValue("18");
      await expect(page.getByLabel("Next six hours")).toBeDisabled();
      await page.getByLabel("Copy link").click();
      await expect(page.getByLabel("Copy link").locator("span")).toHaveText(
        "Copied",
      );
      const link = new URL(
        await page.evaluate(() => navigator.clipboard.readText()),
      );
      expect(link.searchParams.get("t")).toBe("2023-01-10T18:00Z");
      expect(link.searchParams.get("layer")).toBe("height");
      expect(new URL(page.url()).search).toBe("");
      await page.getByLabel("Previous six hours").click();
      await expect(page).toHaveURL(
        (url) => url.searchParams.get("t") === "2023-01-10T12:00Z",
      );
      await page.getByText("Latest", { exact: true }).click();
      await expect(page).toHaveURL(link.href);
    },
  );
  test("offline replay, navigation and units at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.route("https://storage.googleapis.com/**", (r) => r.abort());
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./");
    await expect(page.locator(".status")).toContainText("Frame unavailable");
    expect(new URL(page.url()).search).toBe("");
    await page.getByText("Open Jan 2023 replay").click();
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

test("preload setting persists and ready neighbors survive an archive outage", async ({
  page,
}) => {
  await mockArchive(page);
  await page.goto("./?t=2023-01-09T18:00Z");
  await expect(page.locator(".cached .ready")).toHaveCount(8);
  await page.getByLabel("About the data").click();
  await page.getByLabel("Preload nearby frames").selectOption("low");
  await page.getByLabel("Close").click();
  await page.route("**/storm/**", (r) => r.abort());
  await page.getByLabel("Previous six hours").click();
  await expect(page.getByLabel("UTC time")).toHaveValue("12");
  await expect(page.locator(".status")).toHaveCount(0);
  await page.unroute("**/storm/**");
  await page.reload();
  await expect(page.locator(".cached .ready")).toHaveCount(1);
  await expect(page.getByLabel("Preload nearby frames")).toHaveValue("low");
});

test("all ERA5 preloads wind and both precipitation totals before switching", async ({
  page,
}) => {
  await mockArchive(page);
  await page.addInitScript(() => localStorage.setItem("isobar-buffer", "all"));
  await page.goto("./?t=2023-01-09T18:00Z");
  await expect(page.locator(".cached .ready")).toHaveCount(8);
  await page.route("**/storm/**", (r) => r.abort());
  for (const name of [
    /10 m wind/,
    /6-hour precipitation/,
    /24-hour precipitation/,
  ]) {
    await page.locator(".layer").click();
    await page.locator(".options").getByRole("button", { name }).click();
    await expect(page.locator(".status")).toHaveCount(0);
    await expect(page.locator(".layer")).toContainText(name);
  }
});

test("HRRR profile, altitude links, calendar rollover and mixing top", async ({
  page,
}) => {
  await mockArchive(page);
  await page.addInitScript(() => localStorage.setItem("isobar-buffer", "low"));
  let requests = 0;
  const blocks = new Map<number, Buffer>();
  await page.route("https://hrrrzarr.s3.amazonaws.com/**", (route) => {
    requests++;
    const url = route.request().url();
    const mb = Number(url.match(/\/(\d+)mb\//)?.[1]);
    const value = url.includes("/HPBL/")
      ? 700
      : url.includes("/HGT/")
        ? mb
          ? (1000 - mb) * 10
          : 100
        : url.includes("/UGRD/")
          ? 3
          : 4;
    if (!blocks.has(value)) {
      const tile = Buffer.alloc(90016);
      tile.set([2, 1, 2, 4]);
      tile.writeUInt32LE(90000, 4);
      tile.writeUInt32LE(90000, 8);
      tile.writeUInt32LE(90016, 12);
      new Float32Array(tile.buffer, tile.byteOffset + 16, 22500).fill(value);
      blocks.set(value, tile);
    }
    return route.fulfill({
      body: blocks.get(value),
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?layer=ridge&t=2023-01-09T23:00Z&alt=5000");
  await expect(page.locator(".cached .ready")).toHaveCount(1, {
    timeout: 12000,
  });
  await expect(page.getByLabel("Wind altitude")).toHaveValue("5000");
  const first = requests;
  await page.getByLabel("Wind altitude").selectOption("4000");
  await expect(page).toHaveURL(/alt=4000/);
  await page.locator("canvas").click({ position: { x: 180, y: 275 } });
  await expect(page.locator(".profile b")).toHaveCount(6);
  await expect(page.locator(".profile .chosen")).toContainText("11.2 mph");
  expect(requests).toBe(first);
  await page.getByLabel("Next hour").click();
  await expect(page.getByLabel("UTC date")).toHaveValue("2023-01-10");
  await expect(page.getByLabel("UTC time")).toHaveValue("0");
  await page.locator(".layer").click();
  await page.locator(".options").getByText("Boundary layer top").click();
  await expect(page.locator(".status")).toHaveCount(0);
  await page.locator("canvas").click({ position: { x: 180, y: 275 } });
  await expect(page.locator(".reading")).toContainText("2625 ft");
  await page.getByLabel("UTC time").selectOption("13");
  await page.locator(".layer").click();
  await page.locator(".options").getByText("500 mb height anomaly").click();
  await expect(page.getByLabel("UTC time")).toHaveValue("12");
  await expect(page.getByLabel("Six-hour timeline")).toBeVisible();
});
