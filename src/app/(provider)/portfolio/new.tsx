import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PortfolioMediaPreview } from "../../../components/common/PortfolioMediaPreview";
import { TextArea } from "../../../components/common/TextArea";
import { TextField } from "../../../components/common/TextField";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { demoPortfolio } from "../../../data/customer-demo";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";
import {
  createBookingRequestId,
  formatBookingCategoryId,
} from "../../../features/bookings/bookingDomain";
import type { ProviderPortfolioMedia } from "../../../types/provider";
import { getProviderPortfolioMedia } from "../../../utils/provider-portfolio";

const MAX_IMAGES = 20;
const MAX_VIDEOS = 5;
const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_DURATION_MS = 60 * 1000;

export default function ProviderPortfolioEditorScreen() {
  const params = useLocalSearchParams<{ projectId?: string }>();
  const projectId = typeof params.projectId === "string" ? params.projectId : "";
  const {
    portfolio,
    portfolioError,
    saveProject,
    deleteProject,
    isRemoteProviderAccount,
  } = useProviderDemo();
  const {
    categories: serviceCategories,
    error: serviceCategoriesError,
  } = useServiceCategories(!isRemoteProviderAccount);
  const project = portfolio.find((item) => item.id === projectId);
  const { width: screenWidth } = useWindowDimensions();
  const [title, setTitle] = useState(project?.title ?? "");
  const [categoryId, setCategoryId] = useState(project?.categoryId ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [mediaItems, setMediaItems] = useState<ProviderPortfolioMedia[]>(() =>
    project ? getProviderPortfolioMedia(project) : [],
  );
  const [error, setError] = useState("");
  const [pickerFeedback, setPickerFeedback] = useState("");
  const [isPickingMedia, setIsPickingMedia] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const otherMediaItems = portfolio
    .filter((item) => item.id !== project?.id)
    .flatMap(getProviderPortfolioMedia);
  const selectedImageCount = mediaItems.filter(
    (item) => item.mediaType === "image",
  ).length;
  const selectedVideoCount = mediaItems.filter(
    (item) => item.mediaType === "video",
  ).length;
  const imageCount =
    otherMediaItems.filter((item) => item.mediaType === "image").length +
    selectedImageCount;
  const videoCount =
    otherMediaItems.filter((item) => item.mediaType === "video").length +
    selectedVideoCount;
  const previewWidth = Math.min(screenWidth - 64, 420);

  async function pickGalleryMedia(mediaType: "image" | "video") {
    if (isPickingMedia) {
      return;
    }

    const remaining =
      mediaType === "image" ? MAX_IMAGES - imageCount : MAX_VIDEOS - videoCount;
    if (remaining <= 0) {
      setError(
        mediaType === "image"
          ? "This provider already has the maximum of 20 pictures."
          : "This provider already has the maximum of 5 videos.",
      );
      return;
    }

    setError("");
    setPickerFeedback("");
    setIsPickingMedia(true);
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync(false);
      if (!permission.granted) {
        setPickerFeedback(
          permission.canAskAgain
            ? "Gallery access was denied. Allow photo and video access to select portfolio media."
            : "Gallery access is disabled. Enable photo and video access in your device settings to select media.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: mediaType === "image" ? ["images"] : ["videos"],
        allowsMultipleSelection: mediaType === "image",
        selectionLimit: mediaType === "image" ? remaining : 1,
        allowsEditing: false,
        quality: 1,
      });

      if (result.canceled) {
        setPickerFeedback(
          "Selection canceled. Your current portfolio media was not changed.",
        );
        return;
      }

      const accepted: ProviderPortfolioMedia[] = [];
      const warnings: string[] = [];
      const maxSize =
        mediaType === "image"
          ? MAX_IMAGE_SIZE_BYTES
          : MAX_VIDEO_SIZE_BYTES;

      for (const [index, asset] of result.assets.entries()) {
        const selectedType =
          asset.type === "video" ? "video" : asset.type === "image" ? "image" : mediaType;
        if (selectedType !== mediaType) {
          warnings.push("An unsupported gallery item was skipped.");
          continue;
        }
        if (
          mediaItems.some((item) => item.uri === asset.uri) ||
          accepted.some((item) => item.uri === asset.uri)
        ) {
          warnings.push("A duplicate selection was skipped.");
          continue;
        }
        if (imageCount + accepted.filter((item) => item.mediaType === "image").length >= MAX_IMAGES &&
          mediaType === "image"
        ) {
          warnings.push("The provider picture limit of 20 was reached.");
          continue;
        }
        if (videoCount + accepted.filter((item) => item.mediaType === "video").length >= MAX_VIDEOS &&
          mediaType === "video"
        ) {
          warnings.push("The provider video limit of 5 was reached.");
          continue;
        }

        let fileSizeBytes = asset.fileSize;
        if (fileSizeBytes === undefined) {
          try {
            fileSizeBytes = new File(asset.uri).size ?? undefined;
          } catch {
            warnings.push(
              `Couldn't read the size of ${asset.fileName ?? "a selected file"}; it was skipped.`,
            );
            continue;
          }
        }
        if (fileSizeBytes === undefined) {
          warnings.push(
            `Couldn't verify the size of ${asset.fileName ?? "a selected file"}; it was skipped.`,
          );
          continue;
        }
        if (fileSizeBytes > maxSize) {
          warnings.push(
            `${asset.fileName ?? "A selected file"} exceeds the ${
              mediaType === "image" ? "10 MB picture" : "50 MB video"
            } limit and was skipped.`,
          );
          continue;
        }

        const durationMs = mediaType === "video" ? asset.duration : undefined;
        if (mediaType === "video" && typeof durationMs !== "number") {
          warnings.push(
            `Couldn't verify the duration of ${asset.fileName ?? "a selected video"}; it was skipped.`,
          );
          continue;
        }
        if (
          mediaType === "video" &&
          typeof durationMs === "number" &&
          durationMs > MAX_VIDEO_DURATION_MS
        ) {
          warnings.push(
            `${asset.fileName ?? "A selected video"} is longer than 60 seconds and was skipped.`,
          );
          continue;
        }

        accepted.push({
          id: `gallery-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
          uri: asset.uri,
          mediaType,
          source: "gallery",
          fileName: asset.fileName ?? undefined,
          mimeType: asset.mimeType ?? undefined,
          fileSizeBytes,
          durationMs: typeof durationMs === "number" ? durationMs : undefined,
          isPersistedLocally: false,
        });
      }

      if (accepted.length) {
        setMediaItems((current) => [...current, ...accepted]);
      }
      setPickerFeedback(
        [
          accepted.length
            ? `Added ${accepted.length} ${mediaType === "image" ? "picture" : "video"}${accepted.length === 1 ? "" : "s"}.`
            : "",
          ...warnings,
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (pickerError) {
      console.error("Could not select portfolio media:", pickerError);
      setPickerFeedback("Could not open the gallery. Your current selection was kept.");
    } finally {
      setIsPickingMedia(false);
    }
  }

  function addSampleImage(sample: (typeof demoPortfolio)[number]) {
    if (isRemoteProviderAccount) {
      return;
    }
    setError("");
    setPickerFeedback("");
    if (mediaItems.some((item) => item.uri === sample.imageUrl)) {
      setPickerFeedback("That sample picture is already selected.");
      return;
    }
    if (imageCount >= MAX_IMAGES) {
      setError("This provider already has the maximum of 20 pictures.");
      return;
    }
    setMediaItems((current) => [
      ...current,
      {
        id: `sample-${sample.id}`,
        uri: sample.imageUrl,
        mediaType: "image",
        source: "sample",
      },
    ]);
  }

  function persistMediaItems(items: ProviderPortfolioMedia[]) {
    const directory = new Directory(Paths.document, "homefix-provider-portfolio");
    directory.create({ idempotent: true, intermediates: true });
    const savedItems: ProviderPortfolioMedia[] = [];
    const copiedFileUris: string[] = [];

    return (async () => {
      try {
        for (const item of items) {
          if (item.source !== "gallery" || item.isPersistedLocally) {
            savedItems.push(item);
            continue;
          }

          const extension =
            item.fileName?.match(/\.([a-z0-9]{1,10})$/i)?.[1] ??
            item.uri.match(/\.([a-z0-9]{1,10})(?:[?#].*)?$/i)?.[1];
          const extensionByMimeType: Record<string, string> = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
            "video/mp4": "mp4",
            "video/quicktime": "mov",
          };
          const safeExtension =
            extension && /^[a-z0-9]{1,10}$/.test(extension)
              ? extension
              : extensionByMimeType[item.mimeType ?? ""] ??
                (item.mediaType === "image" ? "jpg" : "mp4");
          const destination = new File(
            directory,
            `${createBookingRequestId()}.${safeExtension}`,
          );
          await new File(item.uri).copy(destination);
          copiedFileUris.push(destination.uri);
          savedItems.push({
            ...item,
            uri: destination.uri,
            isPersistedLocally: true,
          });
        }
        return { items: savedItems, copiedFileUris };
      } catch (copyError) {
        const cleanupFailures = deleteLocalFiles(copiedFileUris);
        const cleanupMessage = cleanupFailures.length
          ? " Some temporary copies could not be removed."
          : "";
        throw new Error(
          `${copyError instanceof Error ? copyError.message : "The file could not be copied."}${cleanupMessage}`,
        );
      }
    })();
  }

  function deleteLocalFiles(uris: string[]) {
    const failedUris: string[] = [];
    for (const uri of uris) {
      try {
        const file = new File(uri);
        if (file.exists) {
          file.delete();
        }
      } catch {
        failedUris.push(uri);
      }
    }
    return failedUris;
  }

  async function submitProject() {
    setError("");
    const selectedImages = mediaItems.filter((item) => item.mediaType === "image").length;
    const selectedVideos = mediaItems.filter((item) => item.mediaType === "video").length;
    const otherImages = otherMediaItems.filter((item) => item.mediaType === "image").length;
    const otherVideos = otherMediaItems.filter((item) => item.mediaType === "video").length;
    if (!title.trim() || !categoryId || description.trim().length < 8 || !mediaItems.length) {
      setError("Add a title, service category, description, and at least one picture or video.");
      return;
    }
    if (
      otherImages + selectedImages > MAX_IMAGES ||
      otherVideos + selectedVideos > MAX_VIDEOS
    ) {
      setError("The provider portfolio exceeds the picture or video limit. Remove media before saving.");
      return;
    }

    let copiedFileUris: string[] = [];
    try {
      const { items: persistedItems, copiedFileUris: newFileUris } =
        await persistMediaItems(mediaItems);
      copiedFileUris = newFileUris;
      const savedToDevice = await saveProject(
        {
          title: title.trim(),
          categoryId,
          description: description.trim(),
          imageUrl:
            persistedItems.find((item) => item.mediaType === "image")?.uri ?? "",
          mediaItems: persistedItems,
        },
        projectId || undefined,
      );
      if (!savedToDevice) {
        const cleanupFailures = deleteLocalFiles(copiedFileUris);
        setError(
          cleanupFailures.length
            ? "Portfolio changes could not be saved, and some temporary media copies could not be removed."
            : "Portfolio changes could not be saved to this device. Please try again.",
        );
        return;
      }

      const retainedIds = new Set(persistedItems.map((item) => item.id));
      const removedFiles = project
        ? getProviderPortfolioMedia(project)
            .filter(
              (item) =>
                item.source === "gallery" &&
                item.isPersistedLocally &&
                !retainedIds.has(item.id),
            )
            .map((item) => item.uri)
        : [];
      const cleanupFailures = deleteLocalFiles(removedFiles);
      if (cleanupFailures.length) {
        Alert.alert(
          "Portfolio saved",
          "Some removed media could not be deleted from this device.",
        );
      }
      router.replace("/(provider)/(tabs)/portfolio");
    } catch (saveError) {
      const cleanupFailures = deleteLocalFiles(copiedFileUris);
      setError(
        cleanupFailures.length
          ? `Portfolio changes could not be saved and some temporary copies could not be removed. ${
              saveError instanceof Error ? saveError.message : ""
            }`
          : saveError instanceof Error
            ? `Portfolio changes could not be saved: ${saveError.message}`
            : "Portfolio changes could not be saved. Please try again.",
      );
    }
  }

  async function removeProject() {
    if (project) {
      const savedToDevice = await deleteProject(project.id);
      if (!savedToDevice) {
        setError("Portfolio changes could not be saved to this device. Please try again.");
        return;
      }
      const cleanupFailures = deleteLocalFiles(
        getProviderPortfolioMedia(project)
          .filter(
            (item) =>
              item.source === "gallery" && item.isPersistedLocally,
          )
          .map((item) => item.uri),
      );
      if (cleanupFailures.length) {
        Alert.alert(
          "Project removed",
          "Some portfolio media could not be deleted from this device.",
        );
      }
      router.replace("/(provider)/(tabs)/portfolio");
    }
  }

  return (
    <ProviderScreen
      title={project ? "Edit portfolio project" : "Add portfolio project"}
      subtitle={
        isRemoteProviderAccount
          ? "Save this project to your portfolio. Customers can see it after your provider profile is published."
          : "Preview your project before saving it in this demo."
      }
      onBack={() => router.back()}
    >
      <ProviderDemoBanner
        message={
          isRemoteProviderAccount
            ? "Portfolio projects and gallery media are uploaded to your private HomeFix storage. Customers can view them only while your profile is published."
            : "Portfolio edits are saved locally on this device and shared with the Customer demo. Sample pictures are available."
        }
      />
      {portfolioError ? (
        <Text accessibilityRole="alert" className="mb-3 text-xs text-homefix-error">
          {portfolioError}
        </Text>
      ) : null}
      {serviceCategoriesError ? (
        <Text accessibilityRole="alert" className="mb-3 text-xs text-homefix-error">
          Service categories could not be loaded: {serviceCategoriesError}
        </Text>
      ) : null}
      <TextField
        label="Project title"
        placeholder="e.g. Living room refresh"
        value={title}
        onChangeText={setTitle}
      />
      <Text className="mb-2 text-sm font-bold text-homefix-navy">
        Service category
      </Text>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {serviceCategories.map((category) => (
          <Pressable
            key={category.id}
            accessibilityRole="button"
            accessibilityState={{ selected: categoryId === category.id }}
            onPress={() => setCategoryId(category.id)}
            className={`min-h-[38px] justify-center rounded-full border px-3 ${
              categoryId === category.id
                ? "border-homefix-primary bg-homefix-primary-soft"
                : "border-homefix-border bg-homefix-surface"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                categoryId === category.id
                  ? "text-homefix-primary"
                  : "text-homefix-muted"
              }`}
            >
              {category.name}
            </Text>
          </Pressable>
        ))}
        {categoryId &&
        !serviceCategories.some((category) => category.id === categoryId) ? (
          <Text className="self-center text-xs text-homefix-muted">
            Current category: {formatBookingCategoryId(categoryId)}
          </Text>
        ) : null}
      </View>
      <TextArea
        label="Project description"
        placeholder="Describe the work and outcome"
        value={description}
        onChangeText={setDescription}
      />
      <Text className="mb-2 text-sm font-bold text-homefix-navy">
        Add media from your gallery
      </Text>
      <Text className="mb-2 text-xs text-homefix-muted">
        {imageCount}/{MAX_IMAGES} pictures · {videoCount}/{MAX_VIDEOS} videos.
        Pictures are limited to 10 MB each; videos to 60 seconds and 50 MB each.
      </Text>
      <View className="mb-3 gap-2">
        <PrimaryButton
          title="Choose pictures"
          onPress={() => void pickGalleryMedia("image")}
          loading={isPickingMedia}
          disabled={imageCount >= MAX_IMAGES}
        />
        <PrimaryButton
          title="Choose a video"
          variant="outline"
          onPress={() => void pickGalleryMedia("video")}
          loading={isPickingMedia}
          disabled={videoCount >= MAX_VIDEOS}
        />
      </View>
      {!isRemoteProviderAccount ? (
        <>
          <Text className="mb-2 text-sm font-bold text-homefix-navy">
            Or add a sample picture
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 pb-3"
          >
            {demoPortfolio.map((sample) => (
              <Pressable
                key={sample.id}
                accessibilityRole="button"
                accessibilityState={{
                  selected: mediaItems.some((item) => item.uri === sample.imageUrl),
                }}
                onPress={() => addSampleImage(sample)}
                className={`w-[120px] rounded-homefix-md border p-1 ${
                  mediaItems.some((item) => item.uri === sample.imageUrl)
                    ? "border-homefix-primary"
                    : "border-homefix-border"
                }`}
              >
                <Image
                  source={{ uri: sample.imageUrl }}
                  className="h-20 w-full rounded-homefix-sm bg-homefix-primary-soft"
                />
                <Text numberOfLines={1} className="mt-1 text-[10px] text-homefix-navy">
                  {sample.title}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : null}

      <Text className="mb-2 mt-2 text-sm font-bold text-homefix-navy">
        Selected media
      </Text>
      {mediaItems.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-3"
        >
          {mediaItems.map((item) => (
            <View
              key={item.id}
              className="w-[150px] overflow-hidden rounded-homefix-md border border-homefix-border bg-homefix-surface p-1"
            >
              <PortfolioMediaPreview
                item={item}
                width={140}
                height={100}
                accessibilityLabel={`Selected ${
                  item.mediaType === "image" ? "image" : "video"
                } preview`}
              />
              <Text className="mt-1 text-xs font-semibold text-homefix-navy">
                {item.mediaType === "image" ? "Image" : "Video"}
              </Text>
              <Text numberOfLines={1} className="text-[10px] text-homefix-muted">
                {item.fileName ?? (item.source === "sample" ? "Sample picture" : "Gallery item")}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setMediaItems((current) =>
                    current.filter((selected) => selected.id !== item.id),
                  );
                  setError("");
                }}
                className="mt-1 min-h-9 justify-center"
              >
                <Text className="text-xs font-bold text-homefix-error">Remove</Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : (
        <Text className="mb-3 text-xs text-homefix-muted">
          No media selected yet.
        </Text>
      )}
      {pickerFeedback ? (
        <Text className="mb-3 text-xs text-homefix-muted">{pickerFeedback}</Text>
      ) : null}

      <Text className="mb-2 text-base font-extrabold text-homefix-navy">
        Project preview
      </Text>
      <View className="mb-3 overflow-hidden rounded-homefix-lg border border-homefix-border bg-homefix-surface">
        {mediaItems[0] ? (
          <PortfolioMediaPreview
            item={mediaItems[0]}
            width={previewWidth}
            height={190}
            accessibilityLabel="Selected portfolio media preview"
          />
        ) : (
          <View
            style={{ width: previewWidth }}
            className="h-[190px] items-center justify-center bg-homefix-primary-soft"
          >
            <Text className="text-sm text-homefix-muted">
              Select a picture or video
            </Text>
          </View>
        )}
        <View className="gap-1 p-3">
          <Text className="text-base font-bold text-homefix-navy">
            {title || "Project title"}
          </Text>
          <Text className="text-xs text-homefix-primary">
            {serviceCategories.find((category) => category.id === categoryId)?.name ??
              formatBookingCategoryId(categoryId)}
          </Text>
          <Text className="text-sm leading-5 text-homefix-muted">
            {description || "Project description"}
          </Text>
        </View>
      </View>
      {error ? <Text className="mb-3 text-xs text-homefix-error">{error}</Text> : null}
      <PrimaryButton
        title={project ? "Save project changes" : "Add project to portfolio"}
        onPress={submitProject}
      />
      {project ? (
        confirmDelete ? (
          <View className="mt-3 gap-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
            <Text className="text-sm text-homefix-navy">
              Remove this sample project from your portfolio?
            </Text>
            <PrimaryButton title="Confirm removal" onPress={removeProject} />
            <PrimaryButton
              title="Keep project"
              variant="outline"
              onPress={() => setConfirmDelete(false)}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setConfirmDelete(true)}
            className="mt-2 min-h-11 items-center justify-center"
          >
            <Text className="text-sm font-bold text-homefix-error">Delete project</Text>
          </Pressable>
        )
      ) : null}
    </ProviderScreen>
  );
}
