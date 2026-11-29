import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { lookupBarcode as lookupByBarcode } from '../../../src/services/albumLookup';
import { ScanResultCard } from '../../../src/components/ScanResultCard';
import { DiscogsResult } from '../../../src/types';
import { colors, webHover, SAFE_NONE } from '../../../src/theme';

const CONTAINER_ID = 'barcode-scanner-container';

type Params = {
  destination?: 'collection' | 'wishlist';
  /** Where the back button returns to when opened from another tab (e.g. /shopping). */
  from?: string;
};

/**
 * Barcode scanner = store mode (Nov 2026): every scan first shows what the
 * record means for you (ScanResultCard: on your wish list / in your
 * collection / who in the family has or wants it), with quick add buttons,
 * then "Scan next" keeps the camera going for a whole stack of records.
 */
export default function ScanScreen() {
  const { destination = 'collection', from } = useLocalSearchParams<Params>();
  const keep = from ? { from } : {};
  const [status, setStatus] = useState<'loading' | 'denied' | 'scanning'>('loading');
  // null = nothing scanned; 'looking' = barcode read, looking it up.
  const [scan, setScan] = useState<null | 'looking' | { data: string; results: DiscogsResult[] }>(null);
  const isProcessing = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const lastRead = useRef<{ value: string; count: number }>({ value: '', count: 0 });

  const stopScanner = () => {
    cleanupRef.current?.();
    cleanupRef.current = null;
  };

  const navigateToManual = (data: string, results: DiscogsResult[]) => {
    const first = results[0];
    stopScanner();
    if (results.length > 0) {
      try { sessionStorage.setItem('pendingScanResults', JSON.stringify(results)); } catch { /* ignore */ }
    }
    router.replace({
      pathname: '/(tabs)/add/manual' as any,
      params: {
        destination,
        ...keep,
        barcode: data,
        prefillArtist: first?.artist ?? '',
        prefillAlbum: first?.title ?? '',
        prefillYear: first?.year ? String(first.year) : '',
        prefillLabel: first?.label ?? '',
        prefillArt: first?.cover_image ?? first?.thumb ?? '',
        prefillDiscogsId: first?.discogs_id ?? '',
      },
    });
  };

  const handleBarcodeScanned = async (data: string) => {
    if (isProcessing.current) return;
    isProcessing.current = true;
    setScan('looking');
    try {
      setScan({ data, results: await lookupByBarcode(data) });
    } catch {
      // Discogs/MusicBrainz unreachable: show "couldn't identify" with search.
      setScan({ data, results: [] });
    }
  };

  const scanNext = () => {
    setScan(null);
    lastRead.current = { value: '', count: 0 };
    isProcessing.current = false;
  };

  // The camera runs only while this screen is showing: switching tabs (or
  // going to the Shop tab) used to leave it on in the background.
  useFocusEffect(useCallback(() => {
    setStatus('loading');
    let cancelled = false;
    let animFrameId: number;
    let stream: MediaStream | null = null;

    async function start() {
      try {
        // One on-demand chunk (see barcodeDecoder.ts for why).
        const {
          MultiFormatReader,
          BarcodeFormat,
          DecodeHintType,
          BinaryBitmap,
          HybridBinarizer,
          HTMLCanvasElementLuminanceSource,
        } = await import('../../../src/services/barcodeDecoder');

        if (cancelled) return;

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.EAN_8,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new MultiFormatReader();
        reader.setHints(hints);

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // Create and attach video element to container div
        const container = document.getElementById(CONTAINER_ID);
        if (!container) throw new Error('No container');

        const video = document.createElement('video');
        video.setAttribute('playsinline', 'true');
        video.setAttribute('muted', 'true');
        video.setAttribute('autoplay', 'true');
        video.style.cssText = 'width:100%;height:100%;object-fit:cover;';
        video.srcObject = stream;
        container.appendChild(video);

        await video.play();
        if (cancelled) return;

        setStatus('scanning');

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        function scanFrame() {
          if (cancelled) return;
          try {
            if (!isProcessing.current && video.readyState >= 2 && video.videoWidth > 0 && ctx) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0);
              try {
                const luminance = new HTMLCanvasElementLuminanceSource(canvas);
                const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
                const result = reader.decode(bitmap);
                const text = result.getText();
                if (text === lastRead.current.value) {
                  lastRead.current.count += 1;
                } else {
                  lastRead.current = { value: text, count: 1 };
                }
                if (lastRead.current.count >= 3) {
                  lastRead.current = { value: '', count: 0 };
                  // Keep the loop running: isProcessing pauses decoding until "Scan next".
                  handleBarcodeScanned(text);
                }
              } catch { /* no barcode in frame */ }
            }
          } catch { /* loop error */ }
          animFrameId = requestAnimationFrame(scanFrame);
        }

        animFrameId = requestAnimationFrame(scanFrame);

        cleanupRef.current = () => {
          cancelled = true;
          cancelAnimationFrame(animFrameId);
          stream?.getTracks().forEach((t) => t.stop());
          if (container.contains(video)) container.removeChild(video);
        };

      } catch {
        if (!cancelled) setStatus('denied');
      }
    }

    start();

    return () => {
      cancelled = true;
      cleanupRef.current?.();
      if (stream) stream.getTracks().forEach((t) => t.stop());
      cancelAnimationFrame(animFrameId);
    };
  }, []));  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={styles.container}>
      {/* @ts-ignore */}
      <div id={CONTAINER_ID} style={{ width: '100%', height: '100%' }} />

      {status === 'loading' && (
        <View style={styles.overlay}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.loadingText}>Starting camera…</Text>
        </View>
      )}

      {status === 'denied' && (
        <View style={[styles.overlay, styles.deniedBg]}>
          <Ionicons name="camera-outline" size={64} color={colors.textMuted} />
          <Text style={styles.permissionText}>Camera access is needed to scan barcodes</Text>
          <TouchableOpacity
            style={styles.manualLink}
            onPress={() => router.push({ pathname: '/add/manual', params: { destination } })}
          >
            <Text style={styles.manualLinkText}>Enter manually instead</Text>
          </TouchableOpacity>
        </View>
      )}

      {status === 'scanning' && (
        <>
          <View style={styles.scanOverlay} pointerEvents="none">
            <View style={styles.scanWindow} />
            <Text style={styles.scanHint}>Point at a barcode</Text>
          </View>

          {scan === 'looking' ? (
            <View style={styles.sheetWrap}>
              <View style={styles.lookingCard}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.lookingText}>Looking it up…</Text>
              </View>
            </View>
          ) : scan ? (
            <View style={styles.sheetWrap}>
              <ScanResultCard
                key={scan.data}
                result={scan.results[0] ?? null}
                barcode={scan.data}
                destination={destination}
                onScanNext={scanNext}
                onSearch={() => navigateToManual(scan.data, scan.results)}
              />
            </View>
          ) : (
            <SafeAreaView style={styles.actionsOverlay} edges={SAFE_NONE}>
              <View style={styles.bottomActions}>
                <TouchableOpacity
                  style={styles.listBtn}
                  onPress={() => router.push('/shopping')}
                  accessibilityRole="button"
                >
                  <Ionicons name="list-outline" size={18} color={colors.text} />
                  <Text style={styles.listBtnText}>Shopping list</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.manualBtn}
                  onPress={() => { stopScanner(); router.replace({ pathname: '/(tabs)/add/manual' as any, params: { destination, ...keep } }); }}
                >
                  <Text style={styles.manualBtnText}>No barcode? Search by name</Text>
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  overlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32,
  },
  deniedBg: { backgroundColor: colors.bg },
  loadingText: { color: '#fff', fontSize: 15, opacity: 0.8 },
  permissionText: { fontSize: 16, color: colors.textSecondary, textAlign: 'center' },
  manualLink: { padding: 8 },
  manualLinkText: { color: colors.accent, fontSize: 15 },
  scanOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center', gap: 16,
  },
  scanWindow: { width: 280, height: 120, borderWidth: 2, borderColor: '#fff', borderRadius: 8 },
  scanHint: { color: '#fff', fontSize: 14, opacity: 0.8 },
  actionsOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  bottomActions: { padding: 24, gap: 12, alignItems: 'center' },
  manualBtn: { padding: 8 },
  manualBtnText: { color: '#fff', fontSize: 15, opacity: 0.8 },
  listBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(20,20,38,0.85)',
    paddingVertical: 12, paddingHorizontal: 22, borderRadius: 999, ...webHover,
  },
  listBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  sheetWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 0, justifyContent: 'flex-end' },
  lookingCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, alignSelf: 'center',
    backgroundColor: colors.bg, borderRadius: 999, paddingVertical: 14, paddingHorizontal: 24, marginBottom: 28,
  },
  lookingText: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
