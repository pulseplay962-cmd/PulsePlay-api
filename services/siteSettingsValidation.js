const ALLOWED_SETTINGS = new Set([
  "hero_title",
  "hero_subtitle",
  "website_url",
  "twitch_channel",
  "discord_url",
  "youtube_url",
  "amazon_url",
  "throne_url",
  "homepage_logo_url",
  "homepage_featured_games_enabled",
  "homepage_featured_games_limit",
  "homepage_announcement_enabled",
  "homepage_announcement_message",
]);

const URL_SETTINGS = new Set([
  "website_url",
  "discord_url",
  "youtube_url",
  "amazon_url",
  "throne_url",
  "homepage_logo_url",
]);

export function validateSiteSettingsPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "Settings must be provided as an object." };
  }

  const entries = Object.entries(payload);
  if (entries.length === 0 || entries.length > ALLOWED_SETTINGS.size) {
    return { error: "Provide at least one valid setting." };
  }

  const rows = [];
  for (const [key, rawValue] of entries) {
    if (!ALLOWED_SETTINGS.has(key)) {
      return { error: `Setting is not editable: ${key}` };
    }

    if (typeof rawValue !== "string" || rawValue.length > 2000) {
      return { error: `Invalid value for ${key}.` };
    }

    const value = rawValue.trim();
    if (URL_SETTINGS.has(key) && value) {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          throw new Error("Unsupported URL protocol");
        }
      } catch {
        return { error: `Enter a valid http or https URL for ${key}.` };
      }
    }

    if (key === "homepage_featured_games_enabled" || key === "homepage_announcement_enabled") {
      if (value !== "true" && value !== "false") {
        return { error: `Choose true or false for ${key}.` };
      }
    }

    if (key === "homepage_featured_games_limit") {
      const limit = Number(value);
      if (!Number.isInteger(limit) || limit < 1 || limit > 12) {
        return { error: "Featured games limit must be a whole number from 1 to 12." };
      }
    }

    if (key === "homepage_announcement_message" && value.length > 240) {
      return { error: "Announcement messages must be 240 characters or fewer." };
    }

    rows.push({ key, value, update_at: new Date().toISOString() });
  }

  return { rows };
}
