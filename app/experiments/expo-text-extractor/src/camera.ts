import type { OcrResult } from './recognize';

export interface TrialPhoto {
  uri: string;
  width: number;
  height: number;
}

interface CameraDependencies {
  requestPermission: () => Promise<{ granted: boolean; canAskAgain: boolean }>;
  capture: () => Promise<{ canceled: boolean; assets?: TrialPhoto[] | null }>;
  onPhoto: (photo: TrialPhoto) => void;
  recognize: (uri: string) => Promise<OcrResult>;
}

type CaptureOutcome =
  | { kind: 'permission-denied'; canAskAgain: boolean }
  | { kind: 'canceled' }
  | { kind: 'recognized'; photo: TrialPhoto; result: OcrResult };

export async function captureAndRecognize(deps: CameraDependencies): Promise<CaptureOutcome> {
  const permission = await deps.requestPermission();
  if (!permission.granted) {
    return { kind: 'permission-denied', canAskAgain: permission.canAskAgain };
  }

  const selection = await deps.capture();
  if (selection.canceled) return { kind: 'canceled' };
  const asset = selection.assets?.[0];
  if (!asset || typeof asset.uri !== 'string' || !asset.uri.trim()) {
    throw new Error('camera-image-missing');
  }

  const photo = { uri: asset.uri, width: asset.width, height: asset.height };
  deps.onPhoto(photo);
  const result = await deps.recognize(photo.uri);
  return { kind: 'recognized', photo, result };
}
