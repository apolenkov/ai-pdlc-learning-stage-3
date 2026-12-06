import { expect, test } from "@playwright/test";

// The built page in real Chrome: the CSP meta from the build, the bundled module and the browser's
// own number inputs, which the happy-dom tests in test/ only imitate.
test("the built page calculates, reports an empty rate and sends nothing", async ({
  page,
  baseURL
}) => {
  const requests: string[] = [];
  const problems: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));

  await page.goto("/");
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    "content",
    /connect-src 'none'/u
  );
  const payment = page.locator("#monthly-payment");
  await expect(payment).toHaveText(/^41\s738\s₽$/u);

  // exact: the error text must stay out of the field's accessible name.
  const rate = page.getByLabel("Ставка, % годовых", { exact: true });
  const submit = page.getByRole("button", { name: "Рассчитать платёж" });
  await rate.fill("");
  await submit.click();
  await expect(rate).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#annual-rate-error")).not.toBeEmpty();
  await expect(page.locator("#error-summary")).toBeFocused();
  await expect(payment).toHaveText("—");

  await rate.fill("0");
  await submit.click();
  await expect(payment).toHaveText(/^12\s500\s₽$/u);
  await expect(page.locator("#total-payment")).toHaveText(/^3\s000\s000\s₽$/u);

  expect(problems).toEqual([]);
  expect(requests.filter((url) => !url.startsWith(baseURL ?? "-"))).toEqual([]);

  // The browser itself refuses a request from page scripts: the CSP, not only privacy:scan.
  const outcome = await page.evaluate(() =>
    fetch("/collect").then(
      () => "sent",
      () => "blocked"
    )
  );
  expect(outcome).toBe("blocked");
});
