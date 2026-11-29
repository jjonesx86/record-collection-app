/**
 * Everything the web barcode scanner needs from zxing, in ONE module that
 * app/(tabs)/add/scan.tsx loads on demand. (Two separate dynamic imports of
 * @zxing/library and @zxing/browser made Metro put their shared code in a
 * "__common" chunk that Expo loads on EVERY page: ~118 KB compressed on the
 * sign-in page for a scanner nobody was using.)
 */
export { MultiFormatReader, BarcodeFormat, DecodeHintType, BinaryBitmap, HybridBinarizer } from '@zxing/library';
export { HTMLCanvasElementLuminanceSource } from '@zxing/browser';
