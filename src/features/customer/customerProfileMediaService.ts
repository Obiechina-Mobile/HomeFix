import { File } from "expo-file-system";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import { createBookingRequestId } from "../bookings/bookingDomain";

const customerProfileMediaBucket = "homefix-customer-profile-media";
const signedUrlLifetimeSeconds = 60 * 60;
const maxProfileImageBytes = 10 * 1024 * 1024;

export type CustomerProfileImageAsset = {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

function inferImageContentType(asset: CustomerProfileImageAsset) {
  const explicit = asset.mimeType?.toLowerCase();
  const extension = (asset.fileName ?? asset.uri)
    .split(/[?#]/, 1)[0]
    .split(".")
    .pop()
    ?.toLowerCase();
  const supported: Record<string, { contentType: string; extension: string }> = {
    "image/jpeg": { contentType: "image/jpeg", extension: "jpg" },
    "image/jpg": { contentType: "image/jpeg", extension: "jpg" },
    "image/png": { contentType: "image/png", extension: "png" },
    "image/webp": { contentType: "image/webp", extension: "webp" },
  };
  const byExtension: Record<
    string,
    { contentType: string; extension: string }
  > = {
    jpg: supported["image/jpeg"],
    jpeg: supported["image/jpeg"],
    png: supported["image/png"],
    webp: supported["image/webp"],
  };
  const inferred = (explicit && supported[explicit]) ||
    (extension && byExtension[extension]);
  if (!inferred) {
    throw new Error("Choose a JPEG, PNG, or WebP profile photo.");
  }
  return inferred;
}

export async function uploadCustomerProfileImage(
  userId: string,
  asset: CustomerProfileImageAsset,
) {
  const { contentType, extension } = inferImageContentType(asset);
  const file = new File(asset.uri);
  const fileSize = asset.fileSize ?? file.size;
  if (fileSize === null || fileSize === undefined || fileSize <= 0) {
    throw new Error("The selected photo size could not be verified.");
  }
  if (fileSize > maxProfileImageBytes) {
    throw new Error("The selected photo exceeds the 10 MB limit.");
  }

  const storagePath = `${userId}/profile/${createBookingRequestId()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from(customerProfileMediaBucket)
    .upload(storagePath, await file.arrayBuffer(), {
      contentType,
      upsert: false,
    });
  if (uploadError) {
    throw new Error(
      getFriendlyBackendError(uploadError, "Your profile photo could not be uploaded."),
    );
  }

  try {
    return {
      storagePath,
      url: await signedCustomerProfileImageUrl(storagePath),
    };
  } catch (error) {
    const { error: cleanupError } = await supabase.storage
      .from(customerProfileMediaBucket)
      .remove([storagePath]);
    if (cleanupError) {
      console.error("Uncommitted customer profile photo cleanup failed.", cleanupError);
    }
    throw error;
  }
}

export async function signedCustomerProfileImageUrl(storagePath: string) {
  const { data, error } = await supabase.storage
    .from(customerProfileMediaBucket)
    .createSignedUrl(storagePath, signedUrlLifetimeSeconds);
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Your profile photo could not be loaded."),
    );
  }
  return data.signedUrl;
}

export async function deleteCustomerProfileImage(storagePath: string) {
  const { error } = await supabase.storage
    .from(customerProfileMediaBucket)
    .remove([storagePath]);
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Your previous profile photo could not be removed."),
    );
  }
}
