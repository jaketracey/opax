import type { ISkiaViewApi, useCanvasRef } from '@shopify/react-native-skia';

declare const SkiaViewApi: Pick<ISkiaViewApi, 'size'>;

/**
 * A view with a valid UIKit frame can still have no Metal surface while
 * navigating. Ask the same native canvas provider used by the synchronous
 * snapshot immediately before reading it. A missing surface reports a
 * negative size and trying to allocate its texture aborts the process.
 */
export function mapSnapshot(view: ReturnType<typeof useCanvasRef>['current']) {
  if (!view) return;
  const { width, height } = SkiaViewApi.size(view.getNativeId());
  if (
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  )
    return view.makeImageSnapshot();
}
