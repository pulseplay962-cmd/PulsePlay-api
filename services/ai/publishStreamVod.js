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

  if (!twitchId && !videoRow.url) {
    throw new Error("This VOD has neither a Twitch ID nor a URL; refusing to create an unidentifiable archive entry.");
  }

  // Search both identifiers when available. Older rows may have a URL but no
  // twitch_id, so a successful Twitch-ID lookup must not suppress URL matching.
  const lookupResults = await Promise.all([
    twitchId
      ? db.from("videos").select("id,created_at").eq("twitch_id", twitchId).limit(1000)
      : Promise.resolve({ data: [], error: null }),
    videoRow.url
      ? db.from("videos").select("id,created_at").eq("url", videoRow.url).limit(1000)
      : Promise.resolve({ data: [], error: null })
  ]);

  for (const result of lookupResults) {
    if (result.error) throw result.error;
  }

  const existingRows = [
    ...new Map(
      lookupResults.flatMap(result => result.data || []).map(row => [row.id, row])
    ).values()
  ].sort((a, b) => {
    const timeA = new Date(a.created_at || 0).getTime() || 0;
    const timeB = new Date(b.created_at || 0).getTime() || 0;
    return timeA - timeB;
  });

  const existing = existingRows[0];
  if (existingRows.length > 1) {
    console.warn("Duplicate video archive rows already exist for Twitch VOD:", {
      twitchId: twitchId || null,
      url: videoRow.url,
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
