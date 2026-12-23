import { test, expect } from "@playwright/test";

const ENDPOINT = "https://api.web3forms.com/submit";
const missingKeyTest = process.env.CONTACT_FORM_MISSING_KEY_TEST === "1";

async function fillForm(page) {
  const form = page.locator("#contact form");
  await form.getByLabel("Name", { exact: true }).fill("Test Visitor");
  await form.getByLabel("Email", { exact: true }).fill("visitor@example.test");
  await form.getByLabel("Subject", { exact: true }).fill("Portfolio inquiry");
  await form.getByLabel("Message", { exact: true }).fill("A test message for the contact form.");
}

test.describe("Contact form", () => {
  test("required fields prevent submission", async ({ page }) => {
    let requests = 0;
    await page.route(ENDPOINT, async (route) => {
      requests += 1;
      await route.fulfill({ json: { success: true } });
    });
    await page.goto("/");
    await fillForm(page);

    for (const field of ["Name", "Email", "Subject", "Message"]) {
      await page.locator("#contact form").getByLabel(field, { exact: true }).fill("");
      expect(await page.locator("#contact form").evaluate((form) => form.checkValidity())).toBe(false);
      await page.getByRole("button", { name: "Send Message" }).click();
      expect(requests).toBe(0);
      await page.locator("#contact form").getByLabel(field, { exact: true }).fill(
        field === "Email" ? "visitor@example.test" : "Valid test value",
      );
    }

    await page.locator("#contact form").getByLabel("Name", { exact: true }).fill("   ");
    await page.getByRole("button", { name: "Send Message" }).click();
    await expect(page.locator("#contact .contact-form-status")).toContainText("complete all required fields");
    expect(requests).toBe(0);
  });

  test("invalid email prevents submission", async ({ page }) => {
    let requests = 0;
    await page.route(ENDPOINT, async (route) => {
      requests += 1;
      await route.fulfill({ json: { success: true } });
    });
    await page.goto("/");
    await fillForm(page);
    await page.locator("#contact form").getByLabel("Email", { exact: true }).fill("not-an-email");

    expect(await page.locator("#contact form").evaluate((form) => form.checkValidity())).toBe(false);
    await page.getByRole("button", { name: "Send Message" }).click();
    expect(requests).toBe(0);
  });

  test("missing access key shows a configuration error and sends no request", async ({ page }) => {
    test.skip(!missingKeyTest, "Run this case with CONTACT_FORM_MISSING_KEY_TEST=1 and an empty VITE_WEB3FORMS_ACCESS_KEY.");
    let requests = 0;
    await page.route(ENDPOINT, async (route) => {
      requests += 1;
      await route.fulfill({ json: { success: true } });
    });
    await page.goto("/");
    await fillForm(page);
    await page.getByRole("button", { name: "Send Message" }).click();

    await expect(page.locator("#contact .contact-form-status")).toContainText("not configured");
    expect(requests).toBe(0);
  });

  test("unchecked honeypot allows submission and reports pending and success states", async ({ page }) => {
    let requestBody;
    let releaseResponse;
    const responseGate = new Promise((resolve) => { releaseResponse = resolve; });
    await page.route(ENDPOINT, async (route) => {
      requestBody = route.request().postDataJSON();
      await responseGate;
      await route.fulfill({ json: { success: true, body: { message: "Email sent successfully!" } } });
    });
    await page.goto("/");
    await fillForm(page);
    await page.getByRole("button", { name: "Send Message" }).click();

    const submit = page.getByRole("button", { name: "Sending…" });
    await expect(submit).toBeDisabled();
    await expect(page.locator("#contact form")).toHaveAttribute("aria-busy", "true");
    expect(await page.locator("#contact form").evaluate((form) => form.checkValidity())).toBe(true);

    releaseResponse();
    await expect(page.locator("#contact .contact-form-status")).toContainText("sent successfully");
    expect(requestBody.name).toBe("Test Visitor");
    expect(requestBody.email).toBe("visitor@example.test");
    expect(requestBody.subject).toBe("Portfolio inquiry");
    expect(requestBody.message).toBe("A test message for the contact form.");
    expect(requestBody.submission_source).toBe("human");
    expect(requestBody.botcheck).toBeUndefined();
    expect(typeof requestBody.access_key === "string" && requestBody.access_key.length > 0).toBe(true);
  });

  test("provider error is not reported as success", async ({ page }) => {
    await page.route(ENDPOINT, (route) => route.fulfill({
      status: 400,
      json: { success: false, body: { message: "Invalid access key" } },
    }));
    await page.goto("/");
    await fillForm(page);
    await page.getByRole("button", { name: "Send Message" }).click();

    await expect(page.locator("#contact .contact-form-status")).toContainText("couldn't send");
    await expect(page.locator("#contact .contact-form-status")).not.toContainText("sent successfully");
  });

  test("prevents duplicate submissions while the provider request is pending", async ({ page }) => {
    let requests = 0;
    let releaseResponse;
    const responseGate = new Promise((resolve) => { releaseResponse = resolve; });
    await page.route(ENDPOINT, async (route) => {
      requests += 1;
      await responseGate;
      await route.fulfill({ json: { success: true } });
    });
    await page.goto("/");
    await fillForm(page);
    await page.getByRole("button", { name: "Send Message" }).click();
    await expect(page.getByRole("button", { name: "Sending…" })).toBeDisabled();
    await page.locator("#contact form").evaluate((form) => form.requestSubmit());
    await expect.poll(() => requests).toBe(1);

    releaseResponse();
    await expect(page.locator("#contact .contact-form-status")).toContainText("sent successfully");
  });

  test("honeypot checkbox stays inaccessible and outside keyboard navigation", async ({ page }) => {
    await page.goto("/");
    const honeypot = page.locator("#contact [name='botcheck']");

    await expect(honeypot).toHaveAttribute("type", "checkbox");
    await expect(honeypot).toHaveAttribute("tabindex", "-1");
    await expect(honeypot.locator("xpath=..")).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByRole("checkbox", { name: "Leave this field blank" })).toHaveCount(0);
    expect(await honeypot.evaluate((input) => {
      const wrapper = input.parentElement;
      const style = getComputedStyle(wrapper);
      return style.position === "absolute"
        && style.clipPath === "inset(50%)"
        && style.overflow === "hidden"
        && wrapper.getBoundingClientRect().width <= 1
        && wrapper.getBoundingClientRect().height <= 1;
    })).toBe(true);

    await page.locator("#contact form").getByLabel("Message", { exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Send Message" })).toBeFocused();
  });

  test("checked honeypot uses Web3Forms checkbox value and prevents the request", async ({ page }) => {
    let requests = 0;
    await page.route(ENDPOINT, async (route) => {
      requests += 1;
      await route.fulfill({ json: { success: true } });
    });
    await page.goto("/");
    await fillForm(page);
    const honeypot = page.locator("#contact [name='botcheck']");
    await honeypot.evaluate((input) => { input.checked = true; });
    expect(await page.locator("#contact form").evaluate((form) => new FormData(form).get("botcheck"))).toBe("on");
    await page.getByRole("button", { name: "Send Message" }).click();

    await expect(page.locator("#contact .contact-form-status")).toContainText("couldn't send");
    expect(requests).toBe(0);
  });

  test("preserves existing direct contact and CV links", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator('#contact a[href^="mailto:"]')).toHaveCount(1);
    await expect(page.locator('#contact a[href^="tel:"]')).toHaveCount(1);
    await expect(page.locator("#contact a[download]")).toHaveCount(1);
    await expect(page.locator('#contact a[href*="linkedin.com"]')).toHaveCount(1);
    await expect(page.locator('#contact a[href*="github.com"]')).toHaveCount(1);
  });

  test("consolidates Contact content and reflows from columns to a mobile stack", async ({ page, isMobile }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Contact", level: 2 })).toHaveCount(1);
    await expect(page.locator("#contact .contact-intro")).toContainText(
      "Available for full-stack development, AI integration, and automation opportunities.",
    );
    await expect(page.locator("#contact .contact-intro")).toContainText(
      "Have a role, project, or collaboration in mind? Send a message.",
    );
    await expect(page.locator("#contact .contact-actions a")).toHaveCount(5);
    await expect(page.locator("#contact .contact-list, #contact .language-grid")).toHaveCount(0);
    await expect(page.locator("#contact")).not.toContainText("Best fit");
    await expect(page.locator("#contact")).not.toContainText("Location");
    await expect(page.locator("#contact")).not.toContainText("Languages");

    const intro = await page.locator("#contact .contact-copy").boundingBox();
    const form = await page.locator("#contact .contact-form-shell").boundingBox();
    expect(intro).not.toBeNull();
    expect(form).not.toBeNull();
    if (isMobile) {
      expect(form.y).toBeGreaterThan(intro.y);
    } else {
      expect(form.x).toBeGreaterThan(intro.x);
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
