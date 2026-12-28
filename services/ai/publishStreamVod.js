import { supabase } from "../../lib/supabase.js";

function normalizeTwitchThumbnail(url, width = 640, height = 360) {
  if (!url) return null;
  return String(url)
    .replace(/%\\{width\\}/g, String(width))
    .replace(/%\\{height\\}/g, String(height));
}

/**
 * Load a discovered Twitch VOD into the public videos table without inserting
 * another row when the same Twitch recording has already been loaded.
 *
 * Existing duplicate rows are intentionally left untouched. Cleanup requires
 * a separate reviewed operation so no historical video records are discarded.
 */
export async function publishStreamVod(vodId, db = supabase) {
  const { data: vod, error: vodError } = await db
    .from("ai_stream_vods")
    .select("*")
    .eq("id", vodId)
    .single();

  if (vodError || !vod) throw new Error("Stream VOD not found.");

  const twitchId = String(vod.twitch_id || "").trim();
  const videoRow = {
    title: vod.title || "Veiltactician VOD",
    description: vod.description || "",
    thumbnail: normalizeTwitchThumbnail(vod.thumbnail_url),
    thumbnail_url: normalizeTwitchThumbnail(vod.thumbnail_url),
    url: vod.url || null,
    featured: false,
    twitch_id: twitchId || null,
    published_at: vod.published_at || null,
    duration: vod.duration || null,
    view_count: Number(vod.view_count) || 0,
    user_login: vod.channel || process.env.TWITCH_CHANNEL || "Veiltactician"
  };

  let existingQuery = db.from("videos").select("id").order("created_at", { ascending: true }).limit(1000);
  if (twitchId) {
    existingQuery = existingQuery.eq("twitch_id", twitchId);
  } else if (videoRow.url) {
    existingQuery = existingQuery.eq("url", videoRow.url);
  } else {
    throw new Error("This VOD has neither a Twitch ID nor a URL; refusing to create an unidentifiable archive entry.");
  }

  const { data: existingRows, error: existingError } = await existingQuery;
  if (existingError) throw existingError;

  const existing = existingRows?.[0];
  if ((existingRows || []).length > 1) {
    console.warn("Duplicate video archive rows already exist for Twitch VOD:", {
      twitchId,
      duplicateRows: existingRows.length
    });
  }

  let saved;
  if (existing?.id) {
    const { data, error } = await db
      .from("videos")
      .update(videoRow)
      .eq("id", existing.id)
      .select()
      .single();
    if (error) throw error;
    saved = data;
  } else {
    const { data, error } = await db
      .from("videos")
      .insert(videoRow)
      .select()
      .single();
    if (error) throw error;
    saved = data;
  }

  const { error: statusError } = await db
    .from("ai_stream_vods")
    .update({ status: "loaded_to_site" })
    .eq("id", vod.id);
  if (statusError) throw statusError;

  return saved;
}
