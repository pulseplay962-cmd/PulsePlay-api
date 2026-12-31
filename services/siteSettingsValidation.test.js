import test from "node:test";
import assert from "node:assert/strict";
import { validateSiteSettingsPayload } from "./siteSettingsValidation.js";

test("accepts supported homepage settings and trims values", () => {
  const result = validateSiteSettingsPayload({
    homepage_logo_url: " https://cdn.example.com/pulseplay.png ",
    homepage_featured_games_enabled: "true",
    homepage_featured_games_limit: "8",
    homepage_announcement_enabled: "false",
    homepage_announcement_message: " New update is live! ",
  });

  assert.equal(result.error, undefined);
  assert.equal(result.rows.length, 5);
  assert.equal(result.rows[0].value, "https://cdn.example.com/pulseplay.png");
  assert.ok(result.rows.every((row) => typeof row.update_at === "string"));
});

test("rejects unknown settings", () => {
  const result = validateSiteSettingsPayload({ admin_password: "nope" });
  assert.match(result.error, /not editable/);
});

test("rejects non-http logo URLs", () => {
  const result = validateSiteSettingsPayload({ homepage_logo_url: "javascript:alert(1)" });
  assert.match(result.error, /valid http or https URL/);
});

test("rejects invalid featured games limits", () => {
  for (const value of ["0", "13", "2.5", "many"]) {
    const result = validateSiteSettingsPayload({ homepage_featured_games_limit: value });
    assert.match(result.error, /whole number from 1 to 12/);
  }
});

test("rejects invalid toggles and long announcements", () => {
  assert.match(
    validateSiteSettingsPayload({ homepage_announcement_enabled: "yes" }).error,
    /Choose true or false/,
  );
  assert.match(
    validateSiteSettingsPayload({ homepage_announcement_message: "x".repeat(241) }).error,
    /240 characters or fewer/,
  );
});
