import * as ImagePicker from "expo-image-picker";
import type { ImagePickerAsset } from "expo-image-picker";

const supportedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export function getShopPhotoMimeType(asset: ImagePickerAsset): string | null {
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

export async function pickShopPhotoAssets(currentCount: number): Promise<ImagePickerAsset[]> {
  const remaining = 4 - currentCount;
  if (remaining <= 0) {
    throw new Error("You can upload up to four shop photos.");
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Allow photo library access to choose shop photos.");
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    selectionLimit: remaining,
    quality: 0.9,
  });
  if (result.canceled) return [];
  if (result.assets.length > remaining) {
    throw new Error("You can upload up to four shop photos.");
  }

  for (const asset of result.assets) {
    if (!getShopPhotoMimeType(asset)) {
      throw new Error("Shop photos must be JPG, PNG, or WebP images.");
    }
    const size = asset.fileSize ?? (await (await fetch(asset.uri)).blob()).size;
    if (size > 10 * 1024 * 1024) {
      throw new Error("Each shop photo must be 10 MB or smaller.");
    }
  }

  return result.assets;
}
