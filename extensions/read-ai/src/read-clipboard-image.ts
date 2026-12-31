import { getPreferenceValues, showToast, Toast, Clipboard } from "@raycast/api";
import { ImageToTextProcessor, isValidImageUrl } from "./processors/image-to-text-processor";
import { TextToSpeechProcessor } from "./processors/text-to-speech-processor";
import { execAsync } from "./utills";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const IMAGE_MIME_TYPES: Record<string, string> = {
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function readImageFile(file: string) {
  const filePath = file.startsWith("file://") ? fileURLToPath(file) : file;
  const mimeType = IMAGE_MIME_TYPES[path.extname(filePath).toLowerCase()];
  const data = mimeType && (await fs.readFile(filePath, "base64").catch(() => undefined));
  return data ? `data:${mimeType};base64,${data}` : filePath;
}

// Clipboard.read() has no image data, so screenshots and other copied images are read as PNG with AppleScript
async function readCopiedImage() {
  try {
    const { stdout } = await execAsync("osascript -e 'the clipboard as «class PNGf»'", { maxBuffer: Infinity });
    const hex = stdout.match(/PNGf([0-9A-F]+)/)?.[1];
    return hex && `data:image/png;base64,${Buffer.from(hex, "hex").toString("base64")}`;
  } catch {
    return undefined; // No image on the clipboard
  }
}

export default async function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const processor = new ImageToTextProcessor(preferences.apiKey);
  const textToSpeechProcessor = new TextToSpeechProcessor(preferences);

  const { file, text } = await Clipboard.read();
  let imageUrl = file ? await readImageFile(file) : await readCopiedImage();
  if (!imageUrl || (text && (await isValidImageUrl(text)))) {
    imageUrl = text;
  }
  const maxTokens = 600;

  if (!imageUrl) {
    showToast(Toast.Style.Failure, "No image or image URL found on clipboard");
    return;
  }

  await processor.processSelectedImage(imageUrl, maxTokens).then(async (description: string | null) => {
    if (description) {
      console.log(description);
      // Use the TextToSpeechProcessor to speak the description
      await textToSpeechProcessor.processTextDirectly(description);
    } else {
      showToast(Toast.Style.Failure, "No description found");
      console.error("No description returned for the selected image.");
    }
  });
}
