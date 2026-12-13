import { CONFIG } from "./config.js";

// Initialize Supabase client from the CDN global
export const isConfigured =
  CONFIG.SUPABASE_URL.startsWith("https://") &&
  !CONFIG.SUPABASE_URL.includes("YOUR_PROJECT_ID") &&
  !CONFIG.SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY");

const supabaseClient = isConfigured
  ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
  : null;

function ensureClient() {
  if (!supabaseClient) {
    throw new Error("Please add your Supabase URL and Anon Key in js/config.js");
  }
  return supabaseClient;
}

// Fetch app settings (passwords, default WhatsApp, auto-hide sold hours)
export async function fetchSettings() {
  const client = ensureClient();
  const { data, error } = await client
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error) throw error;
  return data;
}

// Update app settings (Super Admin only)
export async function updateSettings(updates) {
  const client = ensureClient();
  const { data, error } = await client
    .from("app_settings")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// Fetch vehicles (Viewers see approved only; Admins also receive pending items)
export async function fetchVehicles(autoDeleteSoldHours = 24, includePending = false) {
  const client = ensureClient();
  const { data, error } = await client
    .from("vehicles")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;

  const now = Date.now();
  const maxSoldMs = autoDeleteSoldHours > 0 ? autoDeleteSoldHours * 3600 * 1000 : null;

  const activeList = (data || []).filter((v) => {
    if (!includePending && v.status === "pending") return false;
    if (!v.is_sold || !maxSoldMs || !v.sold_at) return true;
    const soldAge = now - new Date(v.sold_at).getTime();
    return soldAge < maxSoldMs;
  });

  // Available items at top (newest first), Sold items at bottom (newest first)
  activeList.sort((a, b) => {
    if (a.is_sold !== b.is_sold) return a.is_sold ? 1 : -1;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  return activeList;
}

// Compress an image file on canvas before uploading to save mobile data & storage
function compressImage(file, maxWidth = 1000, quality = 0.78) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(file);
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => resolve(file);
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", quality);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// Upload up to 4 photos in parallel to Supabase Storage and return their public URLs
export async function uploadVehiclePhotos(files) {
  const client = ensureClient();

  const uploadOne = async (file) => {
    const compressed = await compressImage(file);
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

    const { error: uploadError } = await client.storage
      .from(CONFIG.STORAGE_BUCKET)
      .upload(fileName, compressed, { contentType: "image/jpeg" });

    if (uploadError) throw uploadError;

    const { data } = client.storage
      .from(CONFIG.STORAGE_BUCKET)
      .getPublicUrl(fileName);

    return data.publicUrl;
  };

  return Promise.all(files.map(uploadOne));
}

export async function createVehicle(vehicleData) {
  const client = ensureClient();
  const { data, error } = await client
    .from("vehicles")
    .insert([vehicleData])
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateVehicle(id, vehicleData) {
  const client = ensureClient();
  const { data, error } = await client
    .from("vehicles")
    .update(vehicleData)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function approveVehicle(id) {
  const client = ensureClient();
  const { data, error } = await client
    .from("vehicles")
    .update({ status: "approved" })
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function toggleSoldStatus(id, isSold) {
  const client = ensureClient();
  const { data, error } = await client
    .from("vehicles")
    .update({
      is_sold: isSold,
      sold_at: isSold ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// Delete vehicle record AND automatically remove its photos from Supabase Storage
export async function deleteVehicle(id, photoUrls = []) {
  const client = ensureClient();

  if (Array.isArray(photoUrls) && photoUrls.length) {
    const bucketMarker = `/storage/v1/object/public/${CONFIG.STORAGE_BUCKET}/`;
    const fileNames = photoUrls
      .map((url) => {
        const idx = String(url).indexOf(bucketMarker);
        return idx !== -1 ? decodeURIComponent(url.slice(idx + bucketMarker.length)) : null;
      })
      .filter(Boolean);

    if (fileNames.length) {
      await client.storage.from(CONFIG.STORAGE_BUCKET).remove(fileNames);
    }
  }

  const { error } = await client.from("vehicles").delete().eq("id", id);
  if (error) throw error;
}
