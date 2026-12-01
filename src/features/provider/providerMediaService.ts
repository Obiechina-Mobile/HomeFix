import { File } from "expo-file-system";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import { createBookingRequestId } from "../bookings/bookingDomain";
import type {
  ProviderPortfolioMedia,
  ProviderPortfolioProject,
} from "../../types/provider";

const providerMediaBucket = "homefix-provider-media";
const signedUrlLifetimeSeconds = 60 * 60;
const maxProfileImageBytes = 10 * 1024 * 1024;
const maxPortfolioMediaBytes = 50 * 1024 * 1024;

type PortfolioProjectRow = {
  id: string;
  title: string;
  category_id: string;
  description: string;
  provider_portfolio_media: {
    id: string;
    storage_path: string;
    media_type: "image" | "video";
    sort_order: number;
  }[];
};

function messageFrom(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message || fallback;
  }
  return fallback;
}

function inferContentType(asset: {
  mimeType?: string | null;
  fileName?: string | null;
  uri: string;
}) {
  const explicit = asset.mimeType?.toLowerCase();
  const extension =
    asset.fileName?.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toLowerCase() ??
    asset.uri.match(/\.([a-z0-9]{1,10})(?:[?#].*)?$/i)?.[1]?.toLowerCase();
  const supported = new Map([
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["video/mp4", "mp4"],
    ["video/quicktime", "mov"],
  ]);
  if (explicit && supported.has(explicit)) return explicit;
  const contentTypeByExtension: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    mp4: "video/mp4",
    mov: "video/quicktime",
  };
  const inferred = extension ? contentTypeByExtension[extension] : undefined;
  if (inferred) return inferred;
  throw new Error("Choose a JPEG, PNG, WebP, MP4, or MOV file.");
}

async function uploadMedia(
  userId: string,
  folder: "profile" | "portfolio",
  asset: {
    uri: string;
    mimeType?: string | null;
    fileName?: string | null;
    fileSize?: number | null;
  },
  maxBytes: number,
  expectedMediaType: "image" | "video",
) {
  const contentType = inferContentType(asset);
  if (!contentType.startsWith(`${expectedMediaType}/`)) {
    throw new Error(`Choose a valid ${expectedMediaType} file.`);
  }
  const extension =
    contentType === "image/jpeg"
      ? "jpg"
      : contentType === "video/quicktime"
        ? "mov"
        : contentType.split("/")[1];
  const file = new File(asset.uri);
  const fileSize = asset.fileSize ?? file.size;
  if (fileSize === null || fileSize === undefined || fileSize <= 0) {
    throw new Error("The selected file size could not be verified.");
  }
  if (fileSize > maxBytes) {
    throw new Error(`The selected file exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MB limit.`);
  }

  const storagePath = `${userId}/${folder}/${Date.now()}-${createBookingRequestId()}.${extension}`;
  const { error } = await supabase.storage
    .from(providerMediaBucket)
    .upload(storagePath, await file.arrayBuffer(), {
      contentType,
      upsert: false,
    });
  if (error) {
    const message = messageFrom(error, "Storage service rejected the upload.");
    throw new Error(
      folder === "portfolio"
        ? `Portfolio media upload failed: ${message}`
        : message,
    );
  }
  return storagePath;
}

export async function uploadProviderProfileImage(
  providerId: string,
  asset: {
    uri: string;
    mimeType?: string | null;
    fileName?: string | null;
    fileSize?: number | null;
  },
) {
  const storagePath = await uploadMedia(
    providerId,
    "profile",
    asset,
    maxProfileImageBytes,
    "image",
  );
  const url = await signedProviderMediaUrl(storagePath);
  return { storagePath, url };
}

export async function signedProviderMediaUrl(storagePath: string) {
  const { data, error } = await supabase.storage
    .from(providerMediaBucket)
    .createSignedUrl(storagePath, signedUrlLifetimeSeconds);
  if (error) {
    throw new Error(messageFrom(error, "Provider media could not be loaded."));
  }
  return data.signedUrl;
}

export async function deleteProviderProfileImage(storagePath: string) {
  const { error } = await supabase.storage
    .from(providerMediaBucket)
    .remove([storagePath]);
  if (error) {
    throw new Error(messageFrom(error, "Previous provider image could not be removed."));
  }
}

export async function listProviderPortfolio(
  providerId: string,
): Promise<ProviderPortfolioProject[]> {
  const { data, error } = await supabase
    .from("provider_portfolio_projects")
    .select(
      "id,title,category_id,description,provider_portfolio_media(id,storage_path,media_type,sort_order)",
    )
    .eq("provider_id", providerId)
    .order("created_at", { ascending: false });
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Provider portfolio could not be loaded."),
    );
  }

  const projects = (data ?? []) as PortfolioProjectRow[];
  return Promise.all(
    projects.map(async (project) => {
      const sortedMedia = [...(project.provider_portfolio_media ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order,
      );
      const mediaItems = await Promise.all(
        sortedMedia.map(async (media): Promise<ProviderPortfolioMedia> => ({
          id: media.id,
          uri: await signedProviderMediaUrl(media.storage_path),
          storagePath: media.storage_path,
          mediaType: media.media_type,
          source: "gallery",
          isPersistedLocally: true,
        })),
      );
      return {
        id: project.id,
        title: project.title,
        categoryId: project.category_id,
        description: project.description,
        imageUrl: mediaItems.find((item) => item.mediaType === "image")?.uri ?? "",
        mediaItems,
      };
    }),
  );
}

export async function saveRemoteProviderProject(
  providerId: string,
  project: Omit<ProviderPortfolioProject, "id">,
  projectId?: string,
) {
  const mediaItems = project.mediaItems ?? [];
  if (
    !project.title.trim() ||
    !project.categoryId.trim() ||
    project.description.trim().length < 8
  ) {
    throw new Error(
      "Enter a title, choose a service category, and provide a description of at least 8 characters.",
    );
  }
  if (!mediaItems.length) {
    throw new Error("Select at least one picture or video from your device gallery.");
  }
  if (mediaItems.some((item) => item.source !== "gallery")) {
    throw new Error(
      "Remove sample media. Real provider portfolios accept only pictures or videos selected from your device.",
    );
  }

  const oldPaths = projectId ? await getProjectStoragePaths(projectId) : [];
  const uploadedPaths: string[] = [];
  let projectRecordId: string;
  try {
    const media = [];
    for (const [sortOrder, item] of mediaItems.entries()) {
      const storagePath =
        item.storagePath ??
        (await uploadMedia(
          providerId,
          "portfolio",
          {
            uri: item.uri,
            mimeType: item.mimeType,
            fileName: item.fileName,
            fileSize: item.fileSizeBytes,
          },
          maxPortfolioMediaBytes,
          item.mediaType,
        ));
      if (!item.storagePath) uploadedPaths.push(storagePath);
      media.push({
        storage_path: storagePath,
        media_type: item.mediaType,
        sort_order: sortOrder,
      });
    }

    const { data, error } = await supabase.rpc(
      "save_provider_portfolio_project",
      {
        p_project_id: projectId ?? null,
        p_title: project.title.trim(),
        p_category_id: project.categoryId.trim(),
        p_description: project.description.trim(),
        p_media: media,
      },
    );
    if (error) {
      throw new Error(
        `Portfolio project save failed: ${messageFrom(
          error,
          "the server rejected the project.",
        )}`,
      );
    }
    if (typeof data !== "string") {
      throw new Error("Portfolio was not saved: the server returned no project ID.");
    }
    projectRecordId = data;
  } catch (error) {
    if (uploadedPaths.length) {
      const { error: cleanupError } = await supabase.storage
        .from(providerMediaBucket)
        .remove(uploadedPaths);
      if (cleanupError) {
        console.error("Uploaded portfolio media cleanup failed.", cleanupError);
      }
    }
    throw error;
  }

  const retainedPaths = new Set(mediaItems.map((item) => item.storagePath));
  const removedPaths = oldPaths.filter((path) => !retainedPaths.has(path));
  if (removedPaths.length) {
    const { error: cleanupError } = await supabase.storage
      .from(providerMediaBucket)
      .remove(removedPaths);
    if (cleanupError) {
      console.error("Portfolio was saved but removed media cleanup failed.", cleanupError);
    }
  }
  return projectRecordId;
}

async function getProjectStoragePaths(projectId: string) {
  const { data, error } = await supabase
    .from("provider_portfolio_media")
    .select("storage_path")
    .eq("project_id", projectId);
  if (error) {
    throw new Error(messageFrom(error, "Existing portfolio media could not be loaded."));
  }
  return (data ?? []).map((row) => row.storage_path as string);
}

export async function deleteRemoteProviderProject(projectId: string) {
  const { data, error } = await supabase.rpc(
    "delete_provider_portfolio_project",
    { p_project_id: projectId },
  );
  if (error) {
    throw new Error(messageFrom(error, "Portfolio project could not be deleted."));
  }
  const paths = (data ?? []) as string[];
  if (paths.length) {
    const { error: cleanupError } = await supabase.storage
      .from(providerMediaBucket)
      .remove(paths);
    if (cleanupError) {
      throw new Error(
        `Project was deleted, but its stored media could not be cleaned up: ${cleanupError.message}`,
      );
    }
  }
}
