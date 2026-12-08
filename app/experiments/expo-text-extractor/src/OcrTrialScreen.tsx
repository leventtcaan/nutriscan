import { useState } from 'react';
import {
  ActivityIndicator, Button, Image, Linking, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { captureAndRecognize, type TrialPhoto } from './camera';
import { OcrTrialError, recognizeImage, type OcrResult } from './recognize';

async function runRecognition(uri: string) {
  // Native modülün yüklenme süresi OCR çağrısının süresine dahil edilmez.
  const engine = await import('expo-text-extractor').catch(() => {
    throw new OcrTrialError('missing-native-module');
  });
  return recognizeImage(uri, engine);
}

function recognitionErrorMessage(failure: unknown) {
  if (failure instanceof OcrTrialError && failure.code === 'missing-native-module') {
    return 'OCR modülü bulunamadı. Bu projenin güncel geliştirme APK’sını kurup açın.';
  }
  if (failure instanceof OcrTrialError && failure.code === 'unsupported') {
    return 'Bu cihazda metin tanıma desteklenmiyor.';
  }
  return 'Metin okunamadı. İlk kullanımda modelin indirilmesi için internet gerekebilir; sonra tekrar deneyin.';
}

export function OcrTrialScreen() {
  const [photo, setPhoto] = useState<TrialPhoto | null>(null);
  const [source, setSource] = useState<'camera' | 'gallery' | null>(null);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [cameraNeedsSettings, setCameraNeedsSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function takePhoto() {
    setBusy(true);
    setError(null);
    setCameraNeedsSettings(false);
    const operation = { recognizing: false };
    try {
      const outcome = await captureAndRecognize({
        requestPermission: ImagePicker.requestCameraPermissionsAsync,
        capture: () => ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          cameraType: ImagePicker.CameraType.back,
          allowsEditing: false,
          quality: 1,
        }),
        onPhoto: (captured) => {
          setPhoto(captured);
          setSource('camera');
          setResult(null);
          setReading(true);
        },
        recognize: (uri) => {
          operation.recognizing = true;
          return runRecognition(uri);
        },
      });
      if (outcome.kind === 'permission-denied') {
        setCameraNeedsSettings(!outcome.canAskAgain);
        setError(outcome.canAskAgain
          ? 'Etiketi kamerayla okumak için kamera izni gerekli. Tekrar deneyebilir veya galeriden fotoğraf seçebilirsiniz.'
          : 'Kamera izni kapalı. Uygulama ayarlarından kamera iznini açabilir veya galeriden fotoğraf seçebilirsiniz.');
      } else if (outcome.kind === 'recognized') {
        setResult(outcome.result);
      }
    } catch (failure) {
      setError(operation.recognizing
        ? recognitionErrorMessage(failure)
        : 'Kamera açılamadı veya fotoğraf alınamadı. Tekrar deneyebilir ya da galeriden fotoğraf seçebilirsiniz.');
    } finally {
      setBusy(false);
      setReading(false);
    }
  }

  async function choosePhoto() {
    setBusy(true);
    setError(null);
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
      });
      if (!selection.canceled && selection.assets[0]) {
        const { uri, width, height } = selection.assets[0];
        setPhoto({ uri, width, height });
        setSource('gallery');
        setResult(null);
      }
    } catch {
      setError('Fotoğraf açılamadı. Galeriden başka bir fotoğraf seçebilirsiniz.');
    } finally {
      setBusy(false);
    }
  }

  async function readPhoto() {
    if (!photo) return;
    setBusy(true);
    setReading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await runRecognition(photo.uri));
    } catch (failure) {
      setError(recognitionErrorMessage(failure));
    } finally {
      setBusy(false);
      setReading(false);
    }
  }

  function clearPhoto() {
    setPhoto(null);
    setSource(null);
    setResult(null);
    setError(null);
    setCameraNeedsSettings(false);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>NutriScan · #28</Text>
        <Text accessibilityRole="header" style={styles.title}>Etiketi kamerayla oku</Text>
        <Text style={styles.body}>
          Kamerayı açın ve ürünün içindekiler bölümünün fotoğrafını çekin.
          Fotoğrafı onayladığınızda metin otomatik okunur.
        </Text>
        <Text style={styles.note}>
          İçindekiler bölümünü kadraja alın; yazıları net tutun ve ışık yansımasından kaçının.
          Bu araç ham OCR çıktısını gösterir; sağlık değerlendirmesi yapmaz.
        </Text>
        <Text style={styles.note}>
          Aday: expo-text-extractor · Android: ML Kit · iOS: Apple Vision.{'\n'}
          İlk kullanımda model indirmesi gerekebilir. Fotoğraf ve metin sunucuya gönderilmez,
          sonuç dosyası oluşturulmaz.
        </Text>

        <View style={styles.actions}>
          <Button title="Kamerayı aç" onPress={takePhoto} disabled={busy} />
          <Button title="Galeriden seç" onPress={choosePhoto} disabled={busy} color="#49566B" />
          <Button title="Metni oku" onPress={readPhoto} disabled={busy || !photo} />
          <Button title="Temizle" onPress={clearPhoto} disabled={busy || !photo} color="#49566B" />
          {cameraNeedsSettings && (
            <Button title="Kamera ayarlarını aç" disabled={busy} onPress={() => {
              void Linking.openSettings().catch(() => {
                setError('Ayarlar açılamadı. Telefon ayarlarından bu uygulamanın kamera iznini açabilirsiniz.');
              });
            }} />
          )}
        </View>

        {busy && (
          <View style={styles.loading}>
            <ActivityIndicator accessibilityLabel={reading ? 'Metin okunuyor' : 'Fotoğraf alınıyor'} size="large" />
            <Text style={styles.note}>{reading ? 'Metin okunuyor…' : 'Fotoğraf alınıyor…'}</Text>
          </View>
        )}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

        {photo && (
          <View style={styles.card}>
            <Text style={styles.heading}>{source === 'camera' ? 'Çekilen etiket' : 'Seçilen fotoğraf'}</Text>
            <Image accessibilityLabel="Etiket fotoğrafı" source={{ uri: photo.uri }}
              style={styles.preview} resizeMode="contain" />
            <Text style={styles.note}>
              Kaynak: {source === 'camera' ? 'kamera' : 'galeri'} · {photo.width} × {photo.height} piksel
            </Text>
          </View>
        )}

        {result && (
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.heading}>Ham OCR metni</Text>
            <Text style={styles.note}>
              OCR çağrısı: {result.durationMs.toFixed(1)} ms · {result.lineCount} metin parçası.{'\n'}
              Fotoğraf çekimi/seçimi ve modül yükleme bu süreye dahil değildir.
            </Text>
            {result.empty && <Text style={styles.error}>Metin bulunamadı. Etiketi daha yakından tekrar çekebilirsiniz.</Text>}
            <Text selectable style={styles.rawText}>{result.text}</Text>
          </View>
        )}
        <Text style={styles.note}>
          Türkçe harfleri ambalajla karşılaştırın: ç Ç · ğ Ğ · ı I · i İ · ö Ö · ş Ş · ü Ü.
          Metne otomatik düzeltme uygulanmaz. Temizle düğmesi yalnız bu ekrandaki seçimi kaldırır;
          galerideki özgün fotoğrafı silmez.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F8' },
  content: { padding: 20, gap: 18, paddingBottom: 40 },
  eyebrow: { fontSize: 13, color: '#395675', fontWeight: '600' },
  title: { fontSize: 30, fontWeight: '700', color: '#13273D' },
  body: { fontSize: 16, lineHeight: 24, color: '#24374D' },
  note: { fontSize: 14, lineHeight: 21, color: '#49566B' },
  actions: { gap: 12 },
  loading: { alignItems: 'center', gap: 8 },
  card: { padding: 16, gap: 12, borderRadius: 12, backgroundColor: '#FFFFFF' },
  heading: { fontSize: 18, fontWeight: '600', color: '#13273D' },
  preview: { width: '100%', height: 240, backgroundColor: '#EDF0F4' },
  rawText: { fontSize: 17, lineHeight: 26, color: '#13273D' },
  error: { fontSize: 15, lineHeight: 22, color: '#9B231D' },
});
