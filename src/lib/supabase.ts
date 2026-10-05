import { createClient } from "@supabase/supabase-js";

const url = import.meta.env['VITE_SUPABASE_URL'] as string | undefined;
const anonKey = import.meta.env['VITE_SUPABASE_ANON_KEY'] as string | undefined;

// Если ключи не заданы — сайт продолжит работать на дефолтных (зашитых) текстах,
// просто админка и загрузка изменений будут недоступны.
export const supabaseEnabled = Boolean(url && anonKey);

export const supabase = supabaseEnabled
  ? createClient(url as string, anonKey as string)
  : null;

export const MEDIA_BUCKET = "media";

const MAX_IMAGE_SIDE = 1600; // px
const MAX_VIDEO_BYTES = 8 * 1024 * 1024; // 8 МБ

/** Уменьшает фото и пересохраняет в WebP, чтобы не тратить трафик Supabase */
async function compressImage(file: File): Promise<File> {
  const skip = !file.type.startsWith("image/") || file.type === "image/svg+xml" || file.type === "image/gif";
  if (skip) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}

/** Загружает файл (фото/видео) в Supabase Storage и возвращает публичную ссылку */
export async function uploadMedia(original: File): Promise<string> {
  if (!supabase) throw new Error("Supabase не подключён");
  if (original.type.startsWith("video/") && original.size > MAX_VIDEO_BYTES) {
    throw new Error("Видео слишком тяжёлое. Загрузите его на YouTube и вставьте ссылку.");
  }
  const file = await compressImage(original);
  const ext = file.name.split(".").pop();
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
