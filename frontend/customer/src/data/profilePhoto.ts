import * as ImagePicker from "expo-image-picker";
import type { ImagePickerAsset } from "expo-image-picker";
import { apiRequest } from "../../../shared/api";
import { getSupabaseClient } from "../../../shared/supabase";

const bucketName = "customer-avatars";
const maximumPhotoBytes = 5 * 1024 * 1024;
const supportedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();
const signedUrlRequests = new Map<string, Promise<string | null>>();

export type CustomerPhotoSource = "gallery" | "camera";

function getPhotoMimeType(asset: ImagePickerAsset): string | null {
  const mimeType = asset.mimeType?.toLowerCase();
  if (mimeType) {
    return supportedMimeTypes.has(mimeType) ? mimeType : null;
  }
  const extension = asset.fileName?.split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return null;
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/png") return "png";
  return "webp";
}

export async function pickCustomerProfilePhoto(
  source: CustomerPhotoSource,
): Promise<ImagePickerAsset | null> {
  const permission = source === "gallery"
    ? await ImagePicker.requestMediaLibraryPermissionsAsync()
    : await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(source === "gallery"
      ? "Allow photo library access to choose a profile photo."
      : "Allow camera access to take a profile photo.");
  }

  const options: NonNullable<Parameters<typeof ImagePicker.launchImageLibraryAsync>[0]> = {
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1] as [number, number],
    quality: 0.8,
  };
  const result = source === "gallery"
    ? await ImagePicker.launchImageLibraryAsync(options)
    : await ImagePicker.launchCameraAsync(options);
  if (result.canceled) return null;

  const asset = result.assets[0];
  if (!asset || !getPhotoMimeType(asset)) {
    throw new Error("Profile photos must be JPG, PNG, or WebP images.");
  }
  if (asset.fileSize !== undefined && asset.fileSize > maximumPhotoBytes) {
    throw new Error("Profile photos must be 5 MB or smaller.");
  }
  return asset;
}

export async function uploadCustomerProfilePhoto(
  accountId: string,
  asset: ImagePickerAsset,
): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) {
    throw new Error("Could not identify your account. Please sign in again.");
  }
  const mimeType = getPhotoMimeType(asset);
  if (!mimeType) {
    throw new Error("Profile photos must be JPG, PNG, or WebP images.");
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Profile photo storage is temporarily unavailable. Please try again later.");
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session) {
    console.error("Customer photo upload has no active Supabase session:", {
      code: sessionError?.code ?? null,
    });
    throw new Error("Your secure sign-in session has expired. Please log in again.");
  }

  let image: Blob;
  try {
    const response = await fetch(asset.uri);
    if (!response.ok) {
      throw new Error("Could not read the selected photo.");
    }
    image = await response.blob();
  } catch {
    throw new Error("Could not read the selected photo. Please choose it again.");
  }
  if (image.size > maximumPhotoBytes) {
    throw new Error("Profile photos must be 5 MB or smaller.");
  }

  const path =
    `customer-${accountId}/avatar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.${extensionForMimeType(mimeType)}`;
  const { error } = await supabase.storage
    .from(bucketName)
    .upload(path, image, { contentType: mimeType, upsert: false });
  if (error) {
    console.error("Customer profile photo upload failed:", { code: error.name });
    throw new Error("Could not upload your profile photo. Please try again.");
  }
  return path;
}

export async function getCustomerProfilePhotoUrl(customerToken: string): Promise<string | null> {
  const cached = signedUrlCache.get(customerToken);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }
  const pending = signedUrlRequests.get(customerToken);
  if (pending) return pending;
  const request = fetchCustomerProfilePhotoUrl(customerToken);
  signedUrlRequests.set(customerToken, request);
  try {
    return await request;
  } finally {
    signedUrlRequests.delete(customerToken);
  }
}

async function fetchCustomerProfilePhotoUrl(customerToken: string): Promise<string | null> {
  const payload = await apiRequest<{ photoUrl?: string | null }>("/customer/account/photo-url", {
    headers: { authorization: `Bearer ${customerToken}` },
  }, {
    operation: "load customer profile photo",
    fallback: "Could not load your profile photo. Please try again.",
  });
  if (typeof payload.photoUrl !== "string" || !payload.photoUrl) {
    signedUrlCache.delete(customerToken);
    return null;
  }
  signedUrlCache.set(customerToken, {
    url: payload.photoUrl,
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  });
  return payload.photoUrl;
}

export function clearCustomerProfilePhotoCache(customerToken?: string): void {
  if (customerToken) {
    signedUrlCache.delete(customerToken);
    signedUrlRequests.delete(customerToken);
  } else {
    signedUrlCache.clear();
    signedUrlRequests.clear();
  }
}

export async function removeCustomerProfilePhoto(accountId: string, photoPath: string): Promise<void> {
  if (!photoPath.startsWith(`customer-${accountId}/`)) {
    throw new Error("The profile photo does not belong to your account.");
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Profile photo storage is temporarily unavailable. Please try again later.");
  }
  const { error } = await supabase.storage.from(bucketName).remove([photoPath]);
  if (error) {
    console.error("Previous customer profile photo could not be removed:", { code: error.name });
    throw new Error("Could not remove the previous profile photo. Please try again later.");
  }
}
