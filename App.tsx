import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, FlatList, Image, Keyboard, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text as RNText,
  TextInput, useColorScheme, useWindowDimensions, View, type StyleProp, type ViewStyle,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold } from '@expo-google-fonts/outfit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Markdown from 'react-native-markdown-display';
import { paletteFor, PALETTE_OPTIONS, type Palette, type PaletteKey, type ColorScheme } from './src/theme';
import * as KeyForge from './src/keyforge';
import type { KeystoreInfo, SignResult } from './src/keyforge';

/** Versión mostrada en «Acerca de». */
const APP_VERSION: string = (() => {
  try { return require('./app.json').expo.version || '0.1.0'; } catch { return '0.1.0'; }
})();

/** Repositorio del código fuente mostrado en «Acerca de». */
const SOURCE_REPO = 'https://github.com/zendtay-studio/ApkSignerCastor';
const SOURCE_REPO_NAME = 'zendtay-studio/ApkSignerCastor';

/** API de releases del repo, para comprobar actualizaciones. */
const RELEASES_API = 'https://api.github.com/repos/zendtay-studio/ApkSignerCastor/releases/latest';

/** True si `a` es una versión mayor que `b` (comparación numérica por segmentos). */
function isNewerVersion(a: string, b: string): boolean {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

const SETTINGS_KEY = 'castor.settings.v1';
const FONT = { regular: 'Outfit_400Regular', medium: 'Outfit_500Medium', semibold: 'Outfit_600SemiBold', bold: 'Outfit_700Bold' } as const;

type Lang = 'es' | 'en';
type Prefs = { mode: 'system' | 'light' | 'dark'; palette: PaletteKey; lang: 'system' | Lang; folderUri?: string; folderName?: string };

const ThemeCtx = createContext<{ c: Palette }>({ c: paletteFor('light', 'castor') });
const useTheme = () => useContext(ThemeCtx);
const LangCtx = createContext<Lang>('es');
const useLang = () => useContext(LangCtx);

type Notice = { msg: string; tone: 'ok' | 'error' };
/** Toast global: cada Modal (hoja/diálogo) pinta su propia copia para quedar por encima. */
const ToastCtx = createContext<{ notice: Notice | null; toastAnim: Animated.Value } | null>(null);

/** Píldora de aviso. En la pantalla va abajo sobre la tabbar; en hojas/diálogos va arriba. */
function ToastBubble({ placement = 'bottom' }: { placement?: 'bottom' | 'top' }) {
  const { c } = useTheme();
  const t = useContext(ToastCtx);
  const insets = useSafeAreaInsets();
  if (!t || !t.notice) return null;
  const { notice, toastAnim } = t;
  const pos = placement === 'top'
    ? { top: Math.max(insets.top, 10) + 12 }
    : { bottom: Math.max(insets.bottom, 8) + 74 };
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[st.toast, pos, {
        backgroundColor: c.ink,
        zIndex: 999,
        shadowColor: c.shadow,
        opacity: toastAnim,
        transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [placement === 'top' ? -14 : 14, 0] }) }],
      }]}
    >
      <Ionicons name={notice.tone === 'error' ? 'alert-circle' : 'checkmark-circle'} size={17} color={notice.tone === 'error' ? '#FFB4AB' : c.bg} />
      <Text style={{ flex: 1, fontSize: 12.5, color: c.bg, fontWeight: '600' }}>{notice.msg}</Text>
    </Animated.View>
  );
}

function Text({ style, children, ...p }: React.ComponentProps<typeof RNText> & { raw?: boolean }) {
  const { c } = useTheme();
  // El props `raw` solo evita que se aplique el color por defecto cuando otro Text ya lo trae.
  return <RNText style={[{ fontFamily: FONT.regular, color: c.ink }, style]} {...p}>{children}</RNText>;
}

/** Fila de ajustes con icono, título y detalle. */
function SettingsRow({ icon, title, detail, onPress, right, danger, last }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; detail?: string; onPress?: () => void; right?: React.ReactNode; danger?: boolean; last?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [
      st.row,
      !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
      pressed && { opacity: 0.7 },
    ]}>
      <View style={[st.rowIcon, { backgroundColor: danger ? c.dangerSoft : c.accentSoft }]}>
        <Ionicons name={icon} size={17} color={danger ? c.danger : c.accentInk} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.rowTitle} numberOfLines={1}>{title}</Text>
        {!!detail && <Text style={[st.rowDetail, { color: c.muted }]} numberOfLines={2}>{detail}</Text>}
      </View>
      {right ?? (!!onPress && <Ionicons name="chevron-forward" size={16} color={c.faint} />)}
    </Pressable>
  );
}

function Toggle({ value, onValueChange }: { value: boolean; onValueChange: (v: boolean) => void }) {
  const { c } = useTheme();
  // El carril apagado usa lineStrong (no surfaceSunken) para que se vea
  // también cuando la tarjeta que lo contiene ya es surfaceSunken.
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      style={[st.toggle, { backgroundColor: value ? c.accent : c.lineStrong }]}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <View style={[st.knob, { backgroundColor: '#fff', transform: [{ translateX: value ? 18 : 0 }] }]} />
    </Pressable>
  );
}

/** Campo de texto con etiqueta. */
function Field({ label, value, onChangeText, placeholder, secure, keyboardType, autoCapitalize, hint }: {
  label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; secure?: boolean;
  keyboardType?: 'default' | 'url' | 'number-pad'; autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'; hint?: string;
}) {
  const { c } = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[st.label, { color: c.muted }]}>{label}</Text>
      <TextInput
        value={value} onChangeText={onChangeText} placeholder={placeholder} secureTextEntry={secure} keyboardType={keyboardType}
        autoCapitalize={autoCapitalize} autoCorrect={false}
        style={[st.input, { backgroundColor: c.surfaceSunken, color: c.ink, borderColor: c.line }]} placeholderTextColor={c.faint}
      />
      {!!hint && <Text style={[st.hint, { color: c.muted, marginTop: 4 }]}>{hint}</Text>}
    </View>
  );
}

function Button({ label, onPress, variant = 'primary', icon, style, disabled, loading }: {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: keyof typeof Ionicons.glyphMap; style?: StyleProp<ViewStyle>; disabled?: boolean; loading?: boolean;
}) {
  const { c } = useTheme();
  const bg = variant === 'primary' ? c.accent : variant === 'danger' ? c.dangerSoft : variant === 'secondary' ? c.surfaceSunken : 'transparent';
  const fg = variant === 'primary' ? (c.scheme === 'dark' ? '#080A0E' : '#fff') : variant === 'danger' ? c.danger : c.ink;
  return (
    <Pressable onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [{ backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, st.btn, style]}>
      {loading ? <ActivityIndicator size="small" color={fg} /> : !!icon && <Ionicons name={icon} size={16} color={fg} />}
      <Text style={{ color: fg, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

/** Diálogo de confirmación propio (sin el Alert del sistema). */
function ConfirmDialog({ visible, title, message, confirmLabel, danger, onCancel, onConfirm }: {
  visible: boolean; title: string; message: string; confirmLabel?: string; danger?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const { c } = useTheme();
  const lang = useLang();
  const tr = (es: string, en: string) => (lang === 'en' ? en : es);
  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onCancel}>
      <View style={[st.dialogBackdrop, { backgroundColor: c.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel={tr('Cerrar diálogo', 'Close dialog')} />
        <View style={[st.dialogCard, { backgroundColor: c.surface, borderColor: c.line, shadowColor: c.shadow }]}>
          <Text style={st.dialogTitle}>{title}</Text>
          <Text style={[st.dialogMsg, { color: c.muted }]}>{message}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
            <Button label={tr('Cancelar', 'Cancel')} variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
            <Button label={confirmLabel ?? tr('Aceptar', 'OK')} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} style={{ flex: 1 }} />
          </View>
        </View>
        <ToastBubble placement="top" />
      </View>
    </Modal>
  );
}

/** Hoja inferior común: fondo atenuado, tirador y esquinas redondeadas. */
function Sheet({ visible, onClose, children, bottomInset = 0, maxHeight, dismissable = true }: {
  visible: boolean; onClose: () => void; children: React.ReactNode; bottomInset?: number; maxHeight?: number; dismissable?: boolean;
}) {
  const { c } = useTheme();
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const bottomPad = bottomInset > 0 ? 16 : Math.max(insets.bottom, 24) + 14;
  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <View style={[st.backdrop, { backgroundColor: c.overlay }]}>
        {/* El fondo es un hermano absoluto, no un padre: así el ScrollView de la
            hoja recibe el gesto de arrastre en cualquier parte y no solo sobre
            elementos pulsables. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (dismissable) onClose(); }} accessibilityLabel={lang === 'en' ? 'Close sheet' : 'Cerrar hoja'} accessibilityRole="button" />
        <View style={[st.sheet, { backgroundColor: c.surface, marginBottom: bottomInset, maxHeight, paddingBottom: bottomPad }]}>
          <View style={[st.grabber, { backgroundColor: c.lineStrong }]} />
          {children}
        </View>
        <ToastBubble placement="top" />
      </View>
    </Modal>
  );
}

const fmtBytes = (n: number) => {
  if (!n || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

const fmtDate = (ts: number) => {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Sufijo de fecha y hora completas: YYYYMMDD-HHmmss. */
const dateStamp = () => {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

/** Nombre por defecto: archivo-firmado-AAAAMMDD-HHmmss.ext */
const defaultSignedName = (fileName: string, lang: Lang) => {
  const m = fileName.match(/\.([A-Za-z0-9]+)$/);
  const ext = m ? `.${m[1].toLowerCase()}` : '';
  const base = m ? fileName.slice(0, -m[0].length) : fileName;
  return `${base}-${lang === 'en' ? 'signed' : 'firmado'}-${dateStamp()}${ext}`;
};

const shortFp = (fp: string) => {
  const parts = (fp || '').split(':').filter(Boolean);
  if (parts.length <= 6) return fp;
  return `${parts.slice(0, 4).join(':')}:…:${parts.slice(-2).join(':')}`;
};

/** Tarjeta de un llavero: nombre, tipo, algoritmo, huella y caducidad. */
function KeystoreCard({ ks, onOpen }: { ks: KeystoreInfo; onOpen: () => void }) {
  const { c } = useTheme();
  const lang = useLang();
  const tr = (es: string, en: string) => (lang === 'en' ? en : es);
  const initial = (ks.label || ks.alias || 'K').trim().charAt(0).toUpperCase();
  const expiry = new Date(ks.notAfter).getFullYear();
  return (
    <Pressable
      onPress={onOpen}
      onLongPress={onOpen}
      delayLongPress={350}
      style={({ pressed }) => [st.card, { backgroundColor: c.surface, borderColor: c.line, shadowColor: c.shadow }, pressed && { opacity: 0.86 }]}
      accessibilityRole="button"
      accessibilityLabel={lang === 'en' ? `Keystore ${ks.label}` : `Llavero ${ks.label}`}
      accessibilityHint={tr('Toca para exportar, verificar o eliminar', 'Tap to export, verify or delete')}
    >
      <View style={st.accTop}>
        <View style={[st.accountAvatar, { backgroundColor: c.accentSoft }]}>
          <Text style={{ color: c.accentInk, fontWeight: '700', fontSize: 16 }}>{initial}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.accountTitle} numberOfLines={1}>{ks.label}</Text>
          <Text style={[st.accountSub, { color: c.muted }]} numberOfLines={1}>{ks.alias} · {ks.type === 'JKS' ? 'JKS' : 'PKCS12'}</Text>
        </View>
        <View style={[st.chip, { backgroundColor: c.surfaceSunken, borderColor: c.line }]}>
          <Text style={[st.chipText, { color: c.ink2 }]}>{ks.keyAlg}{ks.keySize ? ` ${ks.keySize}` : ''}</Text>
        </View>
      </View>
      <View style={[st.accDivider, { backgroundColor: c.line }]} />
      <View style={st.accCodeRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[st.fpLabel, { color: c.muted }]}>SHA-256</Text>
          <Text style={[st.fpValue, { color: c.ink2 }]} numberOfLines={1}>{shortFp(ks.sha256)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[st.nextLabel, { color: c.muted }]}>{tr('Caduca', 'Expires')}</Text>
          <Text style={[st.nextCode, { color: c.ink2 }]}>{expiry}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function DetailRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[st.detailRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <Text style={[st.detailLabel, { color: c.muted }]}>{label}</Text>
      <Text style={[st.detailValue, { color: c.ink }]} selectable>{value || '—'}</Text>
    </View>
  );
}

const EN_ERRORS: Record<string, string> = {
  'Archivo no accesible; vuelve a elegirlo': 'File not accessible; choose it again',
  'No se encontró el archivo del llavero': 'Keystore file not found',
  'El llavero ya no existe': 'The keystore no longer exists',
  'Elige un APK, AAB, APKS o XAPK': 'Choose an APK, AAB, APKS or XAPK',
  'No se encontró el archivo a firmar': 'File to sign not found',
  'Contraseña del llavero incorrecta': 'Incorrect keystore password',
  'El llavero no contiene ninguna clave privada': 'The keystore has no private key',
  'La contraseña de la clave no es correcta': 'Incorrect key password',
  'El llavero no tiene certificado': 'The keystore has no certificate',
  'Activa al menos un esquema de firma (v1, v2 o v3)': 'Enable at least one signature scheme (v1, v2 or v3)',
  'El paquete contiene rutas no válidas': 'The package contains invalid paths',
  'El paquete no contiene APK internos': 'The package contains no inner APKs',
  'Sin actividad en primer plano': 'No foreground activity',
  'No se encontró el archivo a guardar': 'File to save not found',
  'No se encontró el archivo firmado': 'Signed file not found',
  'No se pudo crear el archivo en la carpeta': 'Could not create the file in the folder',
  'No se pudo escribir el archivo': 'Could not write the file',
  'Sin permiso de escritura en la carpeta; vuelve a elegirla en Ajustes': 'No write permission for the folder; choose it again in Settings',
  'No se pudo abrir el destino': 'Could not open the destination',
  'El usuario canceló': 'The user cancelled',
  'Carpeta no válida': 'Invalid folder',
  'No se pudo crear la carpeta de llaveros': 'Could not create the keystores folder',
  'La contraseña debe tener al menos 8 caracteres': 'Password must be at least 8 characters',
  'Falta el alias': 'Missing alias',
  'Falta el nombre': 'Missing name',
  'La contraseña de la clave debe tener al menos 8 caracteres': 'Key password must be at least 8 characters',
  'El alias solo admite letras, números, punto, guion y guion bajo': 'Alias allows only letters, numbers, dot, hyphen and underscore',
  'El archivo no existe': 'The file does not exist',
  'Contraseña incorrecta o archivo de llavero no válido': 'Incorrect password or invalid keystore file',
  'No se pudo preparar el reemplazo del llavero': 'Could not prepare keystore replacement',
  'No se pudo guardar el llavero': 'Could not save the keystore',
  'No se encontró el llavero': 'Keystore not found',
  'No se pudo encontrar el archivo del llavero': 'Could not find the keystore file',
  'No se pudo leer el llavero': 'Could not read the keystore',
  'No se pudo guardar el archivo': 'Could not save the file',
};

const translateError = (msg: string | undefined, lang: Lang): string => {
  if (!msg) return '';
  if (lang !== 'en') return msg;
  if (EN_ERRORS[msg]) return EN_ERRORS[msg];
  const m = msg.match(/^Formato no compatible: (.+)$/);
  if (m) return `Unsupported format: ${m[1]}`;
  return msg;
};

const PALETTE_EN: Record<string, string> = {
  'Cocodrilo': 'Crocodile',
  'Perla': 'Pearl',
  'Bosque': 'Forest',
  'Zapote': 'Sapote',
  'Lavanda': 'Lavender',
  'Océano': 'Ocean',
  'Durazno': 'Peach',
};

function AppInner() {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const systemScheme = useColorScheme();

  const [prefs, setPrefs] = useState<Prefs>({ mode: 'system', palette: 'castor', lang: 'system' });
  const [sysLang, setSysLang] = useState<Lang>('en');
  const [ready, setReady] = useState(false);
  const lang: Lang = prefs.lang === 'es' ? 'es' : prefs.lang === 'en' ? 'en' : sysLang;
  const tr = (es: string, en: string) => (lang === 'en' ? en : es);
  const errText = (msg?: string) => translateError(msg, lang);
  const scheme: ColorScheme = prefs.mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : prefs.mode;
  const c = paletteFor(scheme, prefs.palette);

  /** Estilos del Markdown de las notas de release, con la paleta y fuentes de la app. */
  const md = {
    body: { color: c.ink2, fontSize: 14, lineHeight: 22, fontFamily: FONT.regular },
    heading1: { color: c.ink, fontSize: 22, lineHeight: 28, fontFamily: FONT.bold, marginTop: 16, marginBottom: 8 },
    heading2: { color: c.ink, fontSize: 19, lineHeight: 25, fontFamily: FONT.bold, marginTop: 18, marginBottom: 6 },
    heading3: { color: c.ink, fontSize: 16.5, lineHeight: 22, fontFamily: FONT.semibold, marginTop: 14, marginBottom: 4 },
    heading4: { color: c.ink, fontSize: 15, fontFamily: FONT.semibold, marginTop: 10, marginBottom: 2 },
    heading5: { color: c.ink, fontSize: 14, fontFamily: FONT.semibold, marginTop: 10, marginBottom: 2 },
    heading6: { color: c.muted, fontSize: 13, fontFamily: FONT.semibold, marginTop: 10, marginBottom: 2 },
    strong: { color: c.ink, fontFamily: FONT.bold },
    em: { fontStyle: 'italic' as const },
    s: { textDecorationLine: 'line-through' as const, color: c.muted },
    link: { color: c.accentInk, textDecorationLine: 'underline' as const },
    hr: { backgroundColor: c.line, height: StyleSheet.hairlineWidth, marginVertical: 16 },
    blockquote: { backgroundColor: c.surfaceSunken, borderColor: c.line, borderLeftWidth: 3, marginLeft: 0, marginVertical: 10, paddingHorizontal: 12, paddingVertical: 2, borderRadius: 8 },
    code_inline: { backgroundColor: c.surfaceSunken, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2, fontFamily: 'monospace', fontSize: 12.5, color: c.ink },
    code_block: { backgroundColor: c.surfaceSunken, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, marginVertical: 10, padding: 12, fontFamily: 'monospace', fontSize: 12.5, lineHeight: 19, color: c.ink2 },
    fence: { backgroundColor: c.surfaceSunken, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, marginVertical: 10, padding: 12, fontFamily: 'monospace', fontSize: 12.5, lineHeight: 19, color: c.ink2 },
    table: { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, borderRadius: 10, marginVertical: 10 },
    thead: {},
    tbody: {},
    th: { flex: 1, padding: 10, backgroundColor: c.surfaceSunken },
    tr: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, flexDirection: 'row' as const },
    td: { flex: 1, padding: 10 },
    paragraph: { marginTop: 8, marginBottom: 8, flexWrap: 'wrap' as const, flexDirection: 'row' as const, alignItems: 'flex-start' as const, justifyContent: 'flex-start' as const, width: '100%' as const },
    bullet_list: { marginVertical: 6 },
    ordered_list: { marginVertical: 6 },
    list_item: { flexDirection: 'row' as const, justifyContent: 'flex-start' as const, marginBottom: 4 },
    bullet_list_icon: { marginLeft: 4, marginRight: 8, color: c.muted },
    ordered_list_icon: { marginLeft: 4, marginRight: 8, color: c.muted },
    bullet_list_content: { flex: 1 },
    ordered_list_content: { flex: 1 },
    hardbreak: { width: '100%' as const, height: 1 },
  };

  const [kbHeight, setKbHeight] = useState(0);
  const [keystores, setKeystores] = useState<KeystoreInfo[]>([]);
  const [loadingKs, setLoadingKs] = useState(true);
  const [tab, setTab] = useState<'vaults' | 'settings'>('vaults');

  // Toast propio (píldora oscura con icono y animación)
  const [notice, setNotice] = useState<{ msg: string; tone: 'ok' | 'error' } | null>(null);
  const [toastAnim] = useState(() => new Animated.Value(0));
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((msg: string, tone: 'ok' | 'error' = 'ok') => {
    setNotice({ msg, tone });
    toastAnim.stopAnimation();
    toastAnim.setValue(0);
    Animated.timing(toastAnim, { toValue: 1, duration: 190, useNativeDriver: true }).start();
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastAnim, { toValue: 0, duration: 220, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setNotice(null);
      });
    }, 2600);
  }, [toastAnim]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  /** Comprueba GitHub Releases; si hay versión nueva, muestra el aviso. */
  const checkForUpdates = useCallback(async (silent: boolean) => {
    try {
      const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error('http');
      const j: any = await r.json();
      const tag = String(j.tag_name || '').replace(/^v/, '');
      const url = String(j.html_url || SOURCE_REPO);
      const body = String(j.body || '');
      if (tag && isNewerVersion(tag, APP_VERSION)) {
        setUpdate({ version: tag, url, body });
        if (!silent) {
          flash(tr(`Nueva versión ${tag} disponible`, `Version ${tag} available`));
          setReleaseOpen(true); // al buscar manualmente, las notas se abren directamente
        }
      } else if (!silent) {
        flash(tr('Ya tienes la última versión', 'You have the latest version'));
      }
    } catch {
      if (!silent) flash(tr('No se pudo comprobar (¿sin internet?)', 'Could not check (no internet?)'), 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flash, lang]);

  // Comprobación silenciosa al arrancar.
  useEffect(() => { void checkForUpdates(true); }, [checkForUpdates]);

  // Hojas y diálogos
  const [createOpen, setCreateOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [update, setUpdate] = useState<{ version: string; url: string; body: string } | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [menu, setMenu] = useState<KeystoreInfo | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<KeystoreInfo | null>(null);
  const [verifyKs, setVerifyKs] = useState<KeystoreInfo | null>(null);
  const [detailKs, setDetailKs] = useState<KeystoreInfo | null>(null);
  const [detailPass, setDetailPass] = useState('');
  const [detailBusy, setDetailBusy] = useState(false);
  const [verifyPass, setVerifyPass] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyInfo, setVerifyInfo] = useState<KeystoreInfo | null>(null);
  const [verifyErr, setVerifyErr] = useState('');

  // Editar llavero (alias / contraseña / nombre visible)
  const [editKs, setEditKs] = useState<KeystoreInfo | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editAlias, setEditAlias] = useState('');
  const [editPass, setEditPass] = useState('');
  const [editKeyPass, setEditKeyPass] = useState('');
  const [editNewPass, setEditNewPass] = useState('');
  const [editNewConfirm, setEditNewConfirm] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // Crear llavero
  const emptyForm = {
    name: '', alias: '', password: '', confirm: '', type: 'PKCS12' as 'JKS' | 'PKCS12', algSize: 'rsa2048',
    validity: '25', cn: '', o: '', ou: '', l: '', st: '', c: 'ES',
  };
  const [form, setForm] = useState(emptyForm);
  const [createBusy, setCreateBusy] = useState(false);

  // Firmar
  const [signOpen, setSignOpen] = useState(false);
  const [signSession, setSignSession] = useState(0);
  const [signFile, setSignFile] = useState<{ path: string; name: string; size: number; format: 'apk' | 'aab' | 'apks' | 'xapk' } | null>(null);
  const [signOutName, setSignOutName] = useState('');
  const [signSaved, setSignSaved] = useState('');
  const [signKs, setSignKs] = useState<string | null>(null);
  const [signPass, setSignPass] = useState('');
  const [signKeyPass, setSignKeyPass] = useState('');
  const [signAlias, setSignAlias] = useState('');
  const [signSchemes, setSignSchemes] = useState({ v1: true, v2: true, v3: true });
  const [signBusy, setSignBusy] = useState(false);
  const [signResult, setSignResult] = useState<SignResult | null>(null);
  const [signError, setSignError] = useState('');

  // Importar llavero
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<{ path: string; name: string } | null>(null);
  const [importPass, setImportPass] = useState('');
  const [importKeyPass, setImportKeyPass] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const updatePrefs = (patch: Partial<Prefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      void AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };

  const pickDestFolder = async () => {
    try {
      const res = await KeyForge.pickFolder();
      updatePrefs({ folderUri: res.uri, folderName: res.name });
      flash(tr(`Carpeta de destino: ${res.name}`, `Destination folder: ${res.name}`));
    } catch (e: any) {
      if (!/CANCEL/i.test(String(e?.code || e?.message))) flash(errText(e?.message) || tr('No se pudo elegir la carpeta', 'Could not choose the folder'), 'error');
    }
  };

  const reload = useCallback(async () => {
    try {
      const list = await KeyForge.listKeystores();
      // Los más recientes primero, como en Drilo.
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setKeystores(list);
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudieron leer los llaveros', 'Could not read keystores'), 'error');
    } finally {
      setLoadingKs(false);
    }
  }, [flash]);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const o = JSON.parse(raw);
          if (o.mode === 'system' || o.mode === 'light' || o.mode === 'dark') setPrefs(p => ({ ...p, mode: o.mode }));
          if (typeof o.palette === 'string' && PALETTE_OPTIONS.some(p => p.key === o.palette)) {
            setPrefs(p => ({ ...p, palette: o.palette as PaletteKey }));
          }
          if (o.lang === 'system' || o.lang === 'es' || o.lang === 'en') setPrefs(p => ({ ...p, lang: o.lang }));
          if (typeof o.folderUri === 'string' && o.folderUri) {
            setPrefs(p => ({ ...p, folderUri: o.folderUri, folderName: typeof o.folderName === 'string' ? o.folderName : undefined }));
          }
        }
      } catch { /* ajustes corruptos: se usan los de por defecto */ }
      const sl = KeyForge.getSystemLanguage().toLowerCase();
      setSysLang(sl.startsWith('es') ? 'es' : 'en');
      setReady(true);
      // Copias de sesiones anteriores (selector y firmas) ya no tienen uso:
      // se borran al arrancar para que la caché no crezca sin control.
      void KeyForge.clearCache().catch(() => {});
    })();
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // ── Crear llavero ────────────────────────────────────────────────────────

  const openCreate = () => {
    setForm({ ...emptyForm });
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    const name = form.name.trim();
    const alias = form.alias.trim();
    if (!name) { flash(tr('Falta el nombre del llavero', 'Missing keystore name'), 'error'); return; }
    if (!alias) { flash(tr('Falta el alias de la clave', 'Missing key alias'), 'error'); return; }
    if (!/^[A-Za-z0-9._-]+$/.test(alias)) { flash(tr('El alias solo admite letras, números, punto, guion y guion bajo', 'Alias allows only letters, numbers, dot, hyphen and underscore'), 'error'); return; }
    if (form.password.length < 8) { flash(tr('La contraseña debe tener al menos 8 caracteres', 'Password must be at least 8 characters'), 'error'); return; }
    if (form.password !== form.confirm) { flash(tr('Las contraseñas no coinciden', 'Passwords do not match'), 'error'); return; }
    const validityYears = Math.max(1, Math.min(100, parseInt(form.validity, 10) || 25));
    const rsa = form.algSize === 'rsa4096';
    setCreateBusy(true);
    try {
      await KeyForge.createKeystore({
        name,
        alias,
        storePassword: form.password,
        keyPassword: form.password,
        type: form.type,
        alg: form.algSize === 'ec256' ? 'EC' : 'RSA',
        keySize: form.algSize === 'ec256' ? 256 : rsa ? 4096 : 2048,
        validityYears,
        cn: form.cn.trim() || name,
        o: form.o.trim(),
        ou: form.ou.trim(),
        l: form.l.trim(),
        st: form.st.trim(),
        c: form.c.trim().toUpperCase().slice(0, 2),
      });
      setCreateOpen(false);
      await reload();
      flash(tr('Llavero creado', 'Keystore created'));
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudo crear el llavero', 'Could not create the keystore'), 'error');
    } finally {
      setCreateBusy(false);
    }
  };

  // ── Acciones sobre un llavero ────────────────────────────────────────────

  const exportKs = async (ks: KeystoreInfo) => {
    setMenu(null);
    try {
      const path = await KeyForge.keystorePath(ks.fileName);
      await KeyForge.saveLocalFile(path, ks.fileName, 'application/octet-stream');
      flash(tr('Llavero guardado', 'Keystore saved'));
    } catch (e: any) {
      if (!/CANCEL/i.test(String(e?.code || e?.message))) flash(errText(e?.message) || tr('No se pudo guardar el llavero', 'Could not save the keystore'), 'error');
    }
  };

  const copyFp = async (ks: KeystoreInfo) => {
    await Clipboard.setStringAsync(ks.sha256);
    setMenu(null);
    flash(tr('Huella copiada', 'Fingerprint copied'));
  };

  const copyPem = async (ks: KeystoreInfo) => {
    if (!ks.certPem) { flash(tr('Este llavero aún no tiene el certificado PEM calculado', 'This keystore does not have its PEM certificate calculated yet'), 'error'); return; }
    await Clipboard.setStringAsync(ks.certPem);
    flash(tr('Certificado PEM copiado', 'PEM certificate copied'));
  };

  const doDelete = async () => {
    const ks = confirmDelete;
    if (!ks) return;
    setConfirmDelete(null);
    try {
      await KeyForge.deleteKeystore(ks.fileName);
      await reload();
      flash(tr('Llavero eliminado', 'Keystore deleted'));
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudo eliminar el llavero', 'Could not delete the keystore'), 'error');
    }
  };

  const openEdit = (ks: KeystoreInfo) => {
    setMenu(null);
    setEditKs(ks);
    setEditLabel(ks.label);
    setEditAlias(ks.alias);
    setEditPass('');
    setEditKeyPass('');
    setEditNewPass('');
    setEditNewConfirm('');
  };

  const submitEdit = async () => {
    if (!editKs) return;
    const alias = editAlias.trim();
    if (!alias) { flash(tr('Falta el alias de la clave', 'Missing key alias'), 'error'); return; }
    if (!/^[A-Za-z0-9._-]+$/.test(alias)) { flash(tr('El alias solo admite letras, números, punto, guion y guion bajo', 'Alias allows only letters, numbers, dot, hyphen and underscore'), 'error'); return; }
    if (!editPass) { flash(tr('Escribe la contraseña actual del llavero', 'Enter the current keystore password'), 'error'); return; }
    if (editNewPass && editNewPass.length < 8) { flash(tr('La nueva contraseña debe tener al menos 8 caracteres', 'New password must be at least 8 characters'), 'error'); return; }
    if (editNewPass !== editNewConfirm) { flash(tr('Las nuevas contraseñas no coinciden', 'New passwords do not match'), 'error'); return; }
    setEditBusy(true);
    try {
      await KeyForge.updateKeystore(editKs.fileName, {
        label: editLabel.trim() || editKs.label,
        alias,
        storePassword: editPass,
        keyPassword: editKeyPass,
        newPassword: editNewPass,
      });
      setEditKs(null);
      await reload();
      flash(tr('Llavero actualizado', 'Keystore updated'));
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudo actualizar el llavero', 'Could not update the keystore'), 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const openDetails = (ks: KeystoreInfo) => {
    setMenu(null);
    setDetailPass('');
    setDetailKs(ks);
  };

  const completeDetails = async () => {
    if (!detailKs) return;
    if (!detailPass) { flash(tr('Escribe la contraseña del llavero', 'Enter the keystore password'), 'error'); return; }
    setDetailBusy(true);
    try {
      const info = await KeyForge.verifyKeystore(detailKs.fileName, detailPass, detailPass);
      setDetailKs(info);
      setDetailPass('');
      void reload();
      flash(tr('Detalles completados', 'Details completed'));
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudieron calcular los datos', 'Could not calculate the data'), 'error');
    } finally {
      setDetailBusy(false);
    }
  };

  const openVerify = (ks: KeystoreInfo) => {
    setMenu(null);
    setVerifyKs(ks);
    setVerifyPass('');
    setVerifyInfo(null);
    setVerifyErr('');
  };

  const submitVerify = async () => {
    if (!verifyKs) return;
    if (!verifyPass) { setVerifyErr(tr('Escribe la contraseña del llavero', 'Enter the keystore password')); return; }
    setVerifyBusy(true);
    setVerifyErr('');
    setVerifyInfo(null);
    try {
      const info = await KeyForge.verifyKeystore(verifyKs.fileName, verifyPass, verifyPass);
      setVerifyInfo(info);
      void reload();
    } catch (e: any) {
      setVerifyErr(errText(e?.message) || tr('Contraseña incorrecta', 'Incorrect password'));
    } finally {
      setVerifyBusy(false);
    }
  };

  // ── Importar llavero ─────────────────────────────────────────────────────

  const openImport = () => {
    setImportFile(null);
    setImportPass('');
    setImportKeyPass('');
    setImportOpen(true);
  };

  /** Cierra la hoja de importación y borra la copia temporal del archivo. */
  const closeImport = () => {
    if (importBusy) return;
    if (importFile) void KeyForge.deleteCached(importFile.path);
    setImportFile(null);
    setImportOpen(false);
  };

  const pickImportFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      if (!/\.(jks|p12|pfx|pkcs12|keystore)$/i.test(a.name)) {
        void KeyForge.deleteCached(a.uri); // la copia cacheada ya no sirve
        flash(tr('Elige un archivo .jks, .p12 o .pfx', 'Choose a .jks, .p12 or .pfx file'), 'error');
        return;
      }
      if (importFile) void KeyForge.deleteCached(importFile.path);
      setImportFile({ path: a.uri, name: a.name });
    } catch {
      flash(tr('No se pudo abrir el selector de archivos', 'Could not open the file picker'), 'error');
    }
  };

  const submitImport = async () => {
    if (!importFile) return;
    if (!importPass) { flash(tr('Escribe la contraseña del llavero', 'Enter the keystore password'), 'error'); return; }
    setImportBusy(true);
    try {
      const info = await KeyForge.importKeystore(importFile.path, importPass, importKeyPass || importPass);
      setImportOpen(false);
      void KeyForge.deleteCached(importFile.path); // ya vive en el almacén de Castor
      await reload();
      flash(tr(`Llavero «${info.label}» importado`, `Keystore “${info.label}” imported`));
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudo importar el llavero', 'Could not import the keystore'), 'error');
    } finally {
      setImportBusy(false);
    }
  };

  // ── Firmar ───────────────────────────────────────────────────────────────

  const openSign = () => {
    // Sobrevivientes de una sesión anterior: fuera de la caché.
    if (signFile) void KeyForge.deleteCached(signFile.path);
    if (signResult) void KeyForge.deleteCached(signResult.path);
    setSignFile(null);
    setSignKs(keystores.length === 1 ? keystores[0].fileName : null);
    setSignPass('');
    setSignKeyPass('');
    setSignAlias(keystores.length === 1 ? keystores[0].alias : '');
    setSignSchemes({ v1: true, v2: true, v3: true });
    setSignOutName('');
    setSignSaved('');
    setSignResult(null);
    setSignError('');
    setSignSession(n => n + 1);
    setSignOpen(true);
  };

  const closeSign = () => {
    if (signBusy) return;
    // El archivo ya está guardado en la carpeta del usuario; la copia
    // temporal y el original cacheado se liberan al cerrar.
    if (signFile) void KeyForge.deleteCached(signFile.path);
    if (signResult) void KeyForge.deleteCached(signResult.path);
    setSignOpen(false);
  };

  const resetSign = () => {
    if (signFile) void KeyForge.deleteCached(signFile.path);
    if (signResult) void KeyForge.deleteCached(signResult.path);
    setSignFile(null);
    setSignPass('');
    setSignKeyPass('');
    setSignOutName('');
    setSignSaved('');
    setSignResult(null);
    setSignError('');
    setSignKs(keystores.length === 1 ? keystores[0].fileName : null);
  };

  const pickSignFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      const lower = a.name.toLowerCase();
      const format: 'apk' | 'aab' | 'apks' | 'xapk' | null =
        lower.endsWith('.apk') ? 'apk' :
        lower.endsWith('.aab') ? 'aab' :
        lower.endsWith('.apks') ? 'apks' :
        lower.endsWith('.xapk') ? 'xapk' : null;
      if (!format) { void KeyForge.deleteCached(a.uri); flash(tr('Elige un archivo .apk, .aab, .apks o .xapk', 'Choose an .apk, .aab, .apks or .xapk file'), 'error'); return; }
      if (signFile) void KeyForge.deleteCached(signFile.path);
      setSignFile({ path: a.uri, name: a.name, size: a.size || 0, format });
      setSignOutName(defaultSignedName(a.name, lang));
      setSignSaved('');
      setSignResult(null);
      setSignError('');
    } catch {
      flash(tr('No se pudo abrir el selector de archivos', 'Could not open the file picker'), 'error');
    }
  };

  const signMime = (format: 'apk' | 'aab' | 'apks' | 'xapk') =>
    format === 'apk' ? 'application/vnd.android.package-archive' : 'application/octet-stream';

  const saveSigned = async () => {
    if (!signResult || !signFile || !prefs.folderUri) return;
    try {
      await KeyForge.copyToFolder(prefs.folderUri, signResult.path, signResult.name, signMime(signFile.format));
      setSignSaved(`${prefs.folderName || tr('Carpeta', 'Folder')}/${signResult.name}`);
      void KeyForge.deleteCached(signResult.path); // ya está en la carpeta del usuario
      flash(tr('Archivo guardado en la carpeta', 'File saved to the folder'));
    } catch (e: any) {
      flash(errText(e?.message) || tr('No se pudo guardar en la carpeta', 'Could not save to the folder'), 'error');
    }
  };

  const submitSign = async () => {
    if (!signFile) { setSignError(tr('Elige primero un APK, AAB, APKS o XAPK', 'First choose an APK, AAB, APKS or XAPK')); return; }
    if (!signKs) { setSignError(tr('Elige el llavero con el que firmar', 'Choose the keystore to sign with')); return; }
    if (!signPass) { setSignError(tr('Escribe la contraseña del llavero', 'Enter the keystore password')); return; }
    if (!prefs.folderUri) { setSignError(tr('Elige una carpeta de destino (arriba o en Ajustes)', 'Choose a destination folder (above or in Settings)')); return; }
    const outName = signOutName.trim();
    if (!outName) { setSignError(tr('Escribe el nombre con el que guardar el archivo', 'Enter the name to save the file as')); return; }
    if (signFile.format !== 'aab' && !signSchemes.v1 && !signSchemes.v2 && !signSchemes.v3) {
      setSignError(tr('Activa al menos un esquema de firma (v1, v2 o v3)', 'Enable at least one signature scheme (v1, v2 or v3)'));
      return;
    }
    setSignBusy(true);
    setSignError('');
    setSignSaved('');
    try {
      const res = await KeyForge.sign({
        inputPath: signFile.path,
        format: signFile.format,
        keystoreFile: signKs,
        storePassword: signPass,
        keyPassword: signKeyPass.trim(),
        alias: signAlias.trim(),
        outputName: outName,
        v1: signSchemes.v1,
        v2: signSchemes.v2,
        v3: signSchemes.v3,
      });
      setSignResult(res);
      void KeyForge.deleteCached(signFile.path); // la entrada ya se firmó
      try {
        await KeyForge.copyToFolder(prefs.folderUri, res.path, res.name, signMime(signFile.format));
        setSignSaved(`${prefs.folderName || tr('Carpeta', 'Folder')}/${res.name}`);
        void KeyForge.deleteCached(res.path); // ya está en la carpeta del usuario
        flash(tr('Firmado y guardado', 'Signed and saved'));
      } catch (saveErr: any) {
        flash(errText(saveErr?.message) || tr('Se firmó, pero no se pudo guardar en la carpeta', 'Signed, but could not save to the folder'), 'error');
      }
      void reload();
    } catch (e: any) {
      const msg = errText(e?.message) || tr('No se pudo firmar el archivo', 'Could not sign the file');
      setSignError(msg);
      flash(msg, 'error');
    } finally {
      setSignBusy(false);
    }
  };

  if (!ready) {
    return (
      <View style={[st.center, { backgroundColor: c.bg }]}>
        <Image source={require('./assets/castor.png')} style={st.logo} resizeMode="contain" />
        <ActivityIndicator color={c.accent} style={{ marginTop: 16 }} />
      </View>
    );
  }

  return (
    <LangCtx.Provider value={lang}>
    <ThemeCtx.Provider value={{ c }}>
    <ToastCtx.Provider value={{ notice, toastAnim }}>
      <View style={[st.root, { backgroundColor: c.bg }]}>
        <StatusBar style={c.scheme === 'dark' ? 'light' : 'dark'} />
        <NavigationBar style={scheme === 'dark' ? 'dark' : 'light'} />

        {/* Cabecera: el inset del status bar vive dentro para que el color sea el mismo */}
        <View style={[st.header, { backgroundColor: c.header, borderBottomColor: c.line, paddingTop: insets.top + 10, paddingBottom: 10 }]}>
          <View style={[st.headerLogoWrap, { backgroundColor: c.accentSoft, borderColor: c.line }]}>
            <Image source={require('./assets/castor.png')} style={st.headerLogo} resizeMode="contain" accessibilityIgnoresInvertColors />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.headerTitle}>Castor</Text>
            <Text style={[st.headerSub, { color: c.muted }]} numberOfLines={1}>
              {loadingKs ? tr('Cargando llaveros…', 'Loading keystores…') : keystores.length === 0 ? tr('Sin llaveros todavía', 'No keystores yet') : lang === 'en' ? `${keystores.length} ${keystores.length === 1 ? 'keystore' : 'keystores'}` : `${keystores.length} ${keystores.length === 1 ? 'llavero' : 'llaveros'}`}
            </Text>
          </View>
        </View>

        {/* Cartel de actualización debajo de la cabecera */}
        {!!update && dismissedUpdate !== update.version && (
          <View style={[st.updateBanner, { backgroundColor: c.surface, borderColor: c.line }]}>
            <Pressable
              style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0, opacity: pressed ? 0.8 : 1 }]}
              onPress={() => { setReleaseOpen(true); }}
              accessibilityRole="button"
              accessibilityLabel={tr(`Ver la actualización ${update.version}`, `View update ${update.version}`)}
            >
              <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                <Ionicons name="arrow-down-circle-outline" size={17} color={c.accentInk} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.rowTitle} numberOfLines={1}>{tr('Nueva actualización disponible', 'New update available')}</Text>
                <Text style={[st.rowDetail, { color: c.muted }]} numberOfLines={1}>{tr(`Versión ${update.version} · toca para verla en GitHub`, `Version ${update.version} · tap to view it on GitHub`)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.faint} />
            </Pressable>
            <Pressable
              onPress={() => setDismissedUpdate(update.version)}
              hitSlop={12}
              style={({ pressed }) => ({ paddingLeft: 12, paddingRight: 6, opacity: pressed ? 0.6 : 1 })}
              accessibilityRole="button"
              accessibilityLabel={tr('Descartar aviso de actualización', 'Dismiss update notice')}
            >
              <Ionicons name="close" size={16} color={c.faint} />
            </Pressable>
          </View>
        )}

        <View style={{ flex: 1 }}>
          {tab === 'vaults' ? (
            <FlatList
              contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
              data={keystores}
              keyExtractor={item => item.fileName}
              ListHeaderComponent={(
                <Pressable
                  onPress={openSign}
                  style={({ pressed }) => [st.card, { backgroundColor: c.surface, borderColor: c.line, shadowColor: c.shadow }, pressed && { opacity: 0.86 }]}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Firmar un APK o AAB', 'Sign an APK or AAB')}
                >
                  <View style={st.accTop}>
                    <View style={[st.accountAvatar, { backgroundColor: c.accentSoft }]}>
                      <Ionicons name="shield-checkmark-outline" size={20} color={c.accentInk} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={st.accountTitle}>{tr('Firmar un APK o AAB', 'Sign an APK or AAB')}</Text>
                      <Text style={[st.accountSub, { color: c.muted }]}>{tr('Elige el archivo y tu llavero', 'Choose the file and your keystore')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={c.faint} />
                  </View>
                </Pressable>
              )}
              renderItem={({ item }) => <KeystoreCard ks={item} onOpen={() => setMenu(item)} />}
              ListEmptyComponent={!loadingKs ? (
                <View style={[st.emptyCard, { backgroundColor: c.surface, borderColor: c.line }]}>
                  <View style={[st.emptyIcon, { backgroundColor: c.accentSoft }]}>
                    <Image source={require('./assets/castor.png')} style={{ width: 36, height: 36 }} resizeMode="contain" />
                  </View>
                  <Text style={st.emptyTitle}>{tr('Aún no hay llaveros', 'No keystores yet')}</Text>
                  <Text style={[st.hint, { color: c.muted, textAlign: 'center', marginTop: 4 }]}>
                    {tr('Crea un llavero para firmar tus APK y AAB, o importa un .jks / .p12 que ya tengas.', 'Create a keystore to sign your APKs and AABs, or import an existing .jks / .p12.')}
                  </Text>
                  <Button label={tr('Crear llavero', 'Create keystore')} icon="add" onPress={openCreate} style={{ marginTop: 14, alignSelf: 'stretch' }} />
                  <Button label={tr('Importar .jks / .p12', 'Import .jks / .p12')} icon="cloud-upload-outline" variant="secondary" onPress={openImport} style={{ marginTop: 8, alignSelf: 'stretch' }} />
                </View>
              ) : undefined}
            />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110 }}>
              <Text style={st.section}>{tr('Firma', 'Signing')}</Text>
              <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line }]}>
                <SettingsRow icon="shield-checkmark-outline" title={tr('Firmar APK o AAB', 'Sign APK or AAB')} detail={tr('APK, AAB, APKS o XAPK · elige archivo, llavero y contraseña', 'APK, AAB, APKS or XAPK · choose file, keystore and password')} onPress={openSign} />
                <SettingsRow
                  icon="folder-open-outline"
                  title={tr('Carpeta de destino', 'Destination folder')}
                  detail={prefs.folderUri ? tr(`Se guardan aquí: ${prefs.folderName || 'Carpeta elegida'}`, `Saved here: ${prefs.folderName || 'Chosen folder'}`) : tr('Elige dónde guardar las firmas (sin explorador al firmar)', 'Choose where to save signed files (no picker when signing)')}
                  onPress={() => { void pickDestFolder(); }}
                />
                <SettingsRow icon="cloud-upload-outline" title={tr('Importar llavero', 'Import keystore')} detail={tr('Abre un .jks o .p12 existente', 'Open an existing .jks or .p12')} last onPress={openImport} />
              </View>

              <Text style={st.section}>{tr('Privacidad', 'Privacy')}</Text>
              <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line }]}>
                <SettingsRow icon="lock-closed-outline" title={tr('Contraseñas solo en memoria', 'Passwords in memory only')} detail={tr('Castor nunca guarda tus contraseñas ni las envía a ningún sitio', 'Castor never stores or sends your passwords anywhere')} last />
              </View>

              <Text style={st.section}>{tr('Apariencia', 'Appearance')}</Text>
              <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line }]}>
                <SettingsRow
                  icon="contrast-outline" title={tr('Apariencia', 'Appearance')} last
                  detail={prefs.mode === 'system' ? tr('Seguir al sistema', 'Follow system') : prefs.mode === 'dark' ? tr('Oscuro', 'Dark') : tr('Claro', 'Light')}
                  onPress={() => setAppearanceOpen(true)}
                />
              </View>

              <Text style={st.section}>{tr('Idioma', 'Language')}</Text>
              <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line }]}>
                <SettingsRow
                  icon="language-outline" title={tr('Idioma', 'Language')} last
                  detail={prefs.lang === 'system'
                    ? tr(`Sistema (${sysLang === 'es' ? 'Español' : 'English'})`, `System (${sysLang === 'es' ? 'Español' : 'English'})`)
                    : prefs.lang === 'en' ? 'English' : 'Español'}
                  onPress={() => setLangOpen(true)}
                />
              </View>

              <Text style={st.section}>{tr('Acerca de', 'About')}</Text>
              <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line }]}>
                <SettingsRow icon="information-circle-outline" title={tr('Acerca de Castor', 'About Castor')} detail={tr(`Versión ${APP_VERSION} · código fuente`, `Version ${APP_VERSION} · source code`)} onPress={() => setAboutOpen(true)} />
                <SettingsRow icon="refresh-outline" title={tr('Buscar actualizaciones', 'Check for updates')} last detail={update ? tr(`Versión ${update.version} pendiente`, `Version ${update.version} pending`) : tr(`Tienes la ${APP_VERSION}`, `You have ${APP_VERSION}`)} onPress={() => { void checkForUpdates(false); }} />
              </View>
              <Text style={[st.hint, { color: c.muted, marginTop: 16, textAlign: 'center' }]}>
                {tr('Castor · crea llaveros y firma APK/AAB en tu dispositivo. Tus claves nunca salen de aquí.', 'Castor · create keystores and sign APKs/AABs on your device. Your keys never leave it.')}
              </Text>
            </ScrollView>
          )}
        </View>

        {/* Barra inferior: Llaveros · FAB crear · Ajustes */}
        <View style={[st.tabbar, { backgroundColor: c.tabbar, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 8) }]}>
          <Pressable style={st.tab} onPress={() => setTab('vaults')}>
            <View style={st.tabIcon}>
              <View pointerEvents="none" style={[st.tabPill, { backgroundColor: c.accentSoft, opacity: tab === 'vaults' ? 1 : 0 }]} />
              <Ionicons name={tab === 'vaults' ? 'key' : 'key-outline'} size={21} color={tab === 'vaults' ? c.accentInk : c.muted} />
            </View>
            <Text style={[st.tabLabel, { color: tab === 'vaults' ? c.ink : c.muted }]}>{tr('Llaveros', 'Keystores')}</Text>
          </Pressable>
          <Pressable style={st.fab} onPress={openCreate}>
            <View style={[st.fabInner, { backgroundColor: c.accent, shadowColor: c.shadow }]}>
              <Ionicons name="add" size={26} color={c.scheme === 'dark' ? '#080A0E' : '#fff'} />
            </View>
          </Pressable>
          <Pressable style={st.tab} onPress={() => setTab('settings')}>
            <View style={st.tabIcon}>
              <View pointerEvents="none" style={[st.tabPill, { backgroundColor: c.accentSoft, opacity: tab === 'settings' ? 1 : 0 }]} />
              <Ionicons name={tab === 'settings' ? 'settings' : 'settings-outline'} size={21} color={tab === 'settings' ? c.accentInk : c.muted} />
            </View>
            <Text style={[st.tabLabel, { color: tab === 'settings' ? c.ink : c.muted }]}>{tr('Ajustes', 'Settings')}</Text>
          </Pressable>
        </View>

        {/* Toast (pantalla principal) */}
        <ToastBubble />

        {/* Hoja: crear llavero */}
        <Sheet visible={createOpen} onClose={() => { if (!createBusy) setCreateOpen(false); }} bottomInset={kbHeight} maxHeight={win.height * 0.9}>
          <ScrollView style={st.sheetScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={st.sheetTitle}>{tr('Nuevo llavero', 'New keystore')}</Text>
            <Field label={tr('Nombre del llavero', 'Keystore name')} value={form.name} onChangeText={t => setForm(f => ({ ...f, name: t }))} placeholder="ZandTay Studio" />
            <Field label={tr('Alias de la clave', 'Key alias')} value={form.alias} onChangeText={t => setForm(f => ({ ...f, alias: t.replace(/[^A-Za-z0-9._-]/g, '') }))} placeholder="release" autoCapitalize="none"
              hint={tr('Letras, números, punto, guion y guion bajo', 'Letters, numbers, dot, hyphen and underscore')} />

            <Text style={st.sectionLabel}>{tr('TIPO DE LLAVERO', 'KEYSTORE TYPE')}</Text>
            <View style={[st.segmented, { backgroundColor: c.surfaceSunken, marginBottom: 12 }]}>
              {(['PKCS12', 'JKS'] as const).map(t => (
                <Pressable key={t} style={[st.segment, form.type === t && [st.segmentActive, { backgroundColor: c.surface }]]} onPress={() => setForm(f => ({ ...f, type: t }))}>
                  <Text style={[st.segmentText, form.type === t && st.segmentTextActive]}>{t === 'JKS' ? '.jks (JKS)' : '.p12 (PKCS12)'}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={st.sectionLabel}>{tr('CLAVE', 'KEY')}</Text>
            <View style={[st.segmented, { backgroundColor: c.surfaceSunken, marginBottom: 12 }]}>
              {([['rsa2048', 'RSA 2048'], ['rsa4096', 'RSA 4096'], ['ec256', 'EC 256']] as const).map(([key, label]) => (
                <Pressable key={key} style={[st.segment, form.algSize === key && [st.segmentActive, { backgroundColor: c.surface }]]} onPress={() => setForm(f => ({ ...f, algSize: key }))}>
                  <Text style={[st.segmentText, form.algSize === key && st.segmentTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <Field label={tr('Validez (años)', 'Validity (years)')} value={form.validity} onChangeText={t => setForm(f => ({ ...f, validity: t.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" placeholder="25" />

            <Text style={st.sectionLabel}>{tr('IDENTIDAD DEL CERTIFICADO', 'CERTIFICATE IDENTITY')}</Text>
            <Field label={tr('Nombre común (CN)', 'Common name (CN)')} value={form.cn} onChangeText={t => setForm(f => ({ ...f, cn: t }))} placeholder="ZandTay Studio" hint={tr('Si lo dejas vacío se usa el nombre del llavero', 'If left empty, the keystore name is used')} />
            <Field label={tr('Organización (O)', 'Organization (O)')} value={form.o} onChangeText={t => setForm(f => ({ ...f, o: t }))} placeholder="ZandTay Studio" />
            <Field label={tr('Unidad organizativa (OU)', 'Organizational unit (OU)')} value={form.ou} onChangeText={t => setForm(f => ({ ...f, ou: t }))} placeholder="Castor" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label={tr('Ciudad (L)', 'City (L)')} value={form.l} onChangeText={t => setForm(f => ({ ...f, l: t }))} placeholder={tr('Los Ángeles', 'Los Angeles')} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label={tr('Provincia (ST)', 'State/Province (ST)')} value={form.st} onChangeText={t => setForm(f => ({ ...f, st: t }))} placeholder="California" />
              </View>
            </View>
            <Field label={tr('País (C, 2 letras)', 'Country (C, 2 letters)')} value={form.c} onChangeText={t => setForm(f => ({ ...f, c: t.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2) }))} placeholder="ES" autoCapitalize="characters" />

            <Text style={st.sectionLabel}>{tr('CONTRASEÑA', 'PASSWORD')}</Text>
            <Field label={tr('Contraseña (mín. 8)', 'Password (min. 8)')} value={form.password} onChangeText={t => setForm(f => ({ ...f, password: t }))} secure />
            <Field label={tr('Repetir contraseña', 'Repeat password')} value={form.confirm} onChangeText={t => setForm(f => ({ ...f, confirm: t }))} secure />
            {form.type === 'PKCS12' && (
              <Text style={[st.hint, { color: c.muted, marginBottom: 10 }]}>{tr('En PKCS12 la contraseña de la clave es la misma que la del llavero.', 'In PKCS12 the key password is the same as the keystore password.')}</Text>
            )}
            <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>{tr('Guarda bien la contraseña: no se almacena y sin ella no podrás firmar.', 'Keep the password safe: it is not stored and without it you cannot sign.')}</Text>

            <Button label={tr('Crear llavero', 'Create keystore')} icon="hammer-outline" loading={createBusy} disabled={createBusy} onPress={() => { void submitCreate(); }} />
            <Button label={tr('Cancelar', 'Cancel')} variant="ghost" disabled={createBusy} onPress={() => setCreateOpen(false)} style={{ marginTop: 8 }} />
          </ScrollView>
        </Sheet>

        {/* Hoja: notas de la actualización (release de GitHub) */}
        <Sheet visible={releaseOpen && !!update} onClose={() => setReleaseOpen(false)} bottomInset={kbHeight} maxHeight={win.height * 0.85}>
          {!!update && (
            <>
              <Text style={st.sheetTitle}>{tr('Nueva actualización', 'New update')}</Text>
              <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>{tr(`Versión ${update.version} disponible`, `Version ${update.version} available`)}</Text>
              <ScrollView style={st.sheetScroll} showsVerticalScrollIndicator={false}>
                <Markdown style={md}>
                  {update.body || tr('Esta release no tiene notas.', 'This release has no notes.')}
                </Markdown>
              </ScrollView>
              <Button label={tr('Ver en GitHub', 'View on GitHub')} icon="open-outline" onPress={() => { void Linking.openURL(update.url); }} style={{ marginTop: 8 }} />
              <Button label={tr('Cancelar', 'Cancel')} variant="ghost" onPress={() => { setReleaseOpen(false); }} style={{ marginTop: 8 }} />
            </>
          )}
        </Sheet>

        {/* Hoja: opciones de un llavero */}
        <Sheet visible={!!menu} onClose={() => setMenu(null)} bottomInset={kbHeight}>
          {!!menu && (
            <>
              <Text style={st.sheetTitle} numberOfLines={1}>{menu.label}</Text>
              <Text style={[st.hint, { color: c.muted, marginTop: -6, marginBottom: 12 }]}>
                {menu.alias} · {menu.type === 'JKS' ? 'JKS' : 'PKCS12'} · {menu.keyAlg}{menu.keySize ? ` ${menu.keySize}` : ''} · {tr('caduca', 'expires')} {fmtDate(menu.notAfter)}
              </Text>
              <View style={[st.group, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12 }]}>
                <View style={{ padding: 12 }}>
                  <Text style={[st.fpLabel, { color: c.muted }]}>{tr('HUELLA SHA-256 DEL CERTIFICADO', 'CERTIFICATE SHA-256 FINGERPRINT')}</Text>
                  <Text style={[st.fpValue, { color: c.ink2 }]} selectable>{menu.sha256}</Text>
                </View>
              </View>
              <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line, marginBottom: 12 }]}>
                <Pressable onPress={() => openDetails(menu)} style={({ pressed }) => [st.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name="information-circle-outline" size={18} color={c.accentInk} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.rowTitle}>{tr('Ver detalles', 'View details')}</Text>
                    <Text style={[st.rowDetail, { color: c.muted }]}>{tr('Certificado, huella, validez y archivo', 'Certificate, fingerprint, validity and file')}</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => { void exportKs(menu); }} style={({ pressed }) => [st.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name="download-outline" size={18} color={c.accentInk} />
                  </View>
                  <Text style={st.rowTitle}>{tr('Exportar llavero', 'Export keystore')} ({menu.type === 'JKS' ? '.jks' : '.p12'})</Text>
                </Pressable>
                <Pressable onPress={() => { void copyFp(menu); }} style={({ pressed }) => [st.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name="copy-outline" size={18} color={c.accentInk} />
                  </View>
                  <Text style={st.rowTitle}>{tr('Copiar huella SHA-256', 'Copy SHA-256 fingerprint')}</Text>
                </Pressable>
                <Pressable onPress={() => openVerify(menu)} style={({ pressed }) => [st.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name="checkmark-done-outline" size={18} color={c.accentInk} />
                  </View>
                  <Text style={st.rowTitle}>{tr('Verificar contraseña', 'Verify password')}</Text>
                </Pressable>
                <Pressable onPress={() => openEdit(menu)} style={({ pressed }) => [st.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name="create-outline" size={18} color={c.accentInk} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.rowTitle}>{tr('Editar nombre, alias o contraseña', 'Edit name, alias or password')}</Text>
                    <Text style={[st.rowDetail, { color: c.muted }]}>{tr('No cambia la huella ni la firma', 'Does not change fingerprint or signature')}</Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => { const ks = menu; setMenu(null); setConfirmDelete(ks); }}
                  style={({ pressed }) => [st.row, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                >
                  <View style={[st.rowIcon, { backgroundColor: c.dangerSoft }]}>
                    <Ionicons name="trash-outline" size={18} color={c.danger} />
                  </View>
                  <Text style={[st.rowTitle, { color: c.danger }]}>{tr('Eliminar llavero', 'Delete keystore')}</Text>
                </Pressable>
              </View>
              <Button label={tr('Cerrar', 'Close')} variant="ghost" onPress={() => setMenu(null)} />
            </>
          )}
        </Sheet>

        {/* Hoja: detalles de un llavero */}
        <Sheet visible={!!detailKs} onClose={() => setDetailKs(null)} bottomInset={kbHeight} maxHeight={win.height * 0.92}>
          {!!detailKs && (() => {
            const ks = detailKs;
            const daysLeft = Math.ceil((ks.notAfter - Date.now()) / 86400000);
            const expiry = daysLeft < 0
              ? tr(`Caducado hace ${Math.abs(daysLeft)} días`, `Expired ${Math.abs(daysLeft)} days ago`)
              : tr(`Caduca en ${daysLeft} días`, `Expires in ${daysLeft} days`);
            const selfSigned = !!ks.subject && ks.subject === ks.issuer;
            return (
              <ScrollView style={st.sheetScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={st.sheetTitle}>{tr('Detalles del llavero', 'Keystore details')}</Text>
                <Text style={[st.hint, { color: c.muted, marginTop: -6, marginBottom: 12 }]}>{ks.label}</Text>

                {!ks.md5 && (
                  <View style={[st.okBox, { backgroundColor: c.accentSoft, borderColor: c.line, marginBottom: 12, flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name="information-circle-outline" size={17} color={c.accentInk} />
                      <Text style={[st.hint, { color: c.ink2, flex: 1 }]}>
                        {tr('Este llavero se guardó con una versión anterior de Castor. Escribe su contraseña para calcular todas las huellas y datos del certificado (no se guarda).', 'This keystore was saved by an older version of Castor. Enter its password to calculate all fingerprints and certificate data (it is not stored).')}
                      </Text>
                    </View>
                    <Field label={tr('Contraseña del llavero', 'Keystore password')} value={detailPass} onChangeText={setDetailPass} secure />
                    <Button label={tr('Calcular todos los datos', 'Calculate all data')} icon="refresh-outline" loading={detailBusy} disabled={detailBusy || !detailPass} onPress={() => { void completeDetails(); }} />
                  </View>
                )}

                <Text style={st.sectionLabel}>{tr('HUELLAS DEL CERTIFICADO (X.509)', 'CERTIFICATE FINGERPRINTS (X.509)')}</Text>
                <View style={[st.detailCard, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12 }]}>
                  <DetailRow label="MD5" value={ks.md5} />
                  <DetailRow label="SHA-1" value={ks.sha1} />
                  <DetailRow label="SHA-256" value={ks.sha256} />
                  <DetailRow label="SHA-384" value={ks.sha384} />
                  <DetailRow label="SHA-512" value={ks.sha512} />
                  <DetailRow label={tr('SHA-256 de la clave pública', 'Public key SHA-256')} value={ks.publicKeySha256} last />
                </View>

                <Text style={st.sectionLabel}>{tr('CERTIFICADO', 'CERTIFICATE')}</Text>
                <View style={[st.detailCard, { backgroundColor: c.surface, borderColor: c.line, marginBottom: 12 }]}>
                  <DetailRow label={tr('Titular (sujeto)', 'Holder (subject)')} value={ks.subject} />
                  <DetailRow label={tr('Emisor', 'Issuer')} value={ks.issuer} />
                  <DetailRow label={tr('Autofirmado', 'Self-signed')} value={ks.subject && ks.issuer ? (selfSigned ? tr('Sí', 'Yes') : tr('No', 'No')) : ''} />
                  <DetailRow label={tr('Número de serie', 'Serial number')} value={ks.serial} />
                  <DetailRow label={tr('Algoritmo de firma', 'Signature algorithm')} value={ks.sigAlg} />
                  <DetailRow label={tr('Versión', 'Version')} value={ks.certVersion ? `X.509 v${ks.certVersion}` : ''} />
                  <DetailRow label={tr('Válido desde', 'Valid from')} value={fmtDate(ks.notBefore)} />
                  <DetailRow label={tr('Válido hasta', 'Valid until')} value={fmtDate(ks.notAfter)} />
                  <DetailRow label={tr('Estado', 'Status')} value={expiry} />
                  <DetailRow label={tr('Nombre común (CN)', 'Common name (CN)')} value={ks.cn} />
                  <DetailRow label={tr('Organización (O)', 'Organization (O)')} value={ks.o} />
                  <DetailRow label={tr('Unidad organizativa (OU)', 'Organizational unit (OU)')} value={ks.ou} />
                  <DetailRow label={tr('Ciudad (L)', 'City (L)')} value={ks.l} />
                  <DetailRow label={tr('Provincia (ST)', 'State/Province (ST)')} value={ks.st} />
                  <DetailRow label={tr('País (C)', 'Country (C)')} value={ks.c} last />
                </View>

                <Text style={st.sectionLabel}>{tr('CLAVE Y ARCHIVO DEL LLAVERO', 'KEY AND KEYSTORE FILE')}</Text>
                <View style={[st.detailCard, { backgroundColor: c.surface, borderColor: c.line, marginBottom: 12 }]}>
                  <DetailRow label={tr('Alias de la clave', 'Key alias')} value={ks.alias} />
                  <DetailRow label={tr('Algoritmo de la clave', 'Key algorithm')} value={ks.keyAlg ? `${ks.keyAlg}${ks.keySize ? tr(` de ${ks.keySize} bits`, ` ${ks.keySize} bits`) : ''}` : ''} />
                  <DetailRow label={tr('Formato', 'Format')} value={ks.type === 'JKS' ? 'JKS' : 'PKCS12 (.p12/.pfx)'} />
                  <DetailRow label={tr('Archivo', 'File')} value={ks.fileName} />
                  <DetailRow label={tr('Tamaño', 'Size')} value={ks.size ? fmtBytes(ks.size) : ''} />
                  <DetailRow label={tr('Creado', 'Created')} value={ks.createdAt ? fmtDate(ks.createdAt) : ''} />
                  <DetailRow label={tr('MD5 del archivo', 'File MD5')} value={ks.fileMd5} />
                  <DetailRow label={tr('SHA-1 del archivo', 'File SHA-1')} value={ks.fileSha1} />
                  <DetailRow label={tr('SHA-256 del archivo', 'File SHA-256')} value={ks.fileSha256} />
                  <DetailRow label={tr('SHA-384 del archivo', 'File SHA-384')} value={ks.fileSha384} />
                  <DetailRow label={tr('SHA-512 del archivo', 'File SHA-512')} value={ks.fileSha512} last />
                </View>

                {!!ks.certPem && (
                  <>
                    <Text style={st.sectionLabel}>{tr('CERTIFICADO PEM', 'PEM CERTIFICATE')}</Text>
                    <View style={[st.detailCard, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12, paddingVertical: 10 }]}>
                      <Text style={[st.pemText, { color: c.ink2 }]} selectable>{ks.certPem}</Text>
                    </View>
                  </>
                )}

                <Button label={tr('Copiar huella SHA-256', 'Copy SHA-256 fingerprint')} icon="copy-outline" variant="secondary" onPress={() => { void copyFp(ks); }} />
                {!!ks.certPem && (
                  <Button label={tr('Copiar certificado PEM', 'Copy PEM certificate')} icon="document-text-outline" variant="secondary" onPress={() => { void copyPem(ks); }} style={{ marginTop: 8 }} />
                )}
                <Button label={tr('Cerrar', 'Close')} variant="ghost" onPress={() => setDetailKs(null)} style={{ marginTop: 8 }} />
              </ScrollView>
            );
          })()}
        </Sheet>

        {/* Hoja: editar llavero (alias / contraseñas / nombre visible) */}
        <Sheet visible={!!editKs} onClose={() => { if (!editBusy) setEditKs(null); }} bottomInset={kbHeight} maxHeight={win.height * 0.9}>
          {!!editKs && (
            <ScrollView style={st.sheetScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={st.sheetTitle}>{tr('Editar llavero', 'Edit keystore')}</Text>
              <View style={[st.okBox, { backgroundColor: c.accentSoft, borderColor: c.line, marginBottom: 12 }]}>
                <Ionicons name="information-circle-outline" size={17} color={c.accentInk} />
                <Text style={[st.hint, { color: c.ink2, flex: 1 }]}>
                  {tr('Cambiar el nombre, el alias o la contraseña no altera la clave ni el certificado: la huella SHA-256 y la firma siguen siendo las mismas.', 'Changing the name, alias or password does not alter the key or certificate: the SHA-256 fingerprint and signature stay the same.')}
                </Text>
              </View>
              <Field label={tr('Nombre visible', 'Display name')} value={editLabel} onChangeText={setEditLabel} placeholder={editKs.label} />
              <Field label={tr('Alias de la clave', 'Key alias')} value={editAlias} onChangeText={t => setEditAlias(t.replace(/[^A-Za-z0-9._-]/g, ''))} autoCapitalize="none"
                hint={tr('Letras, números, punto, guion y guion bajo', 'Letters, numbers, dot, hyphen and underscore')} />
              <Text style={st.sectionLabel}>{tr('CONTRASEÑAS ACTUALES', 'CURRENT PASSWORDS')}</Text>
              <Field label={tr('Contraseña actual del llavero', 'Current keystore password')} value={editPass} onChangeText={setEditPass} secure />
              <Field label={tr('Contraseña actual de la clave (opcional)', 'Current key password (optional)')} value={editKeyPass} onChangeText={setEditKeyPass} secure
                hint={tr('Solo si es distinta de la del llavero', 'Only if different from the keystore password')} />
              <Text style={st.sectionLabel}>{tr('NUEVA CONTRASEÑA (OPCIONAL)', 'NEW PASSWORD (OPTIONAL)')}</Text>
              <Field label={tr('Nueva contraseña (mín. 8)', 'New password (min. 8)')} value={editNewPass} onChangeText={setEditNewPass} secure
                hint={editKs.type === 'PKCS12' ? tr('En PKCS12 se usa para el llavero y la clave', 'In PKCS12 it is used for both keystore and key') : tr('Déjala vacía para conservar la actual', 'Leave empty to keep the current one')} />
              <Field label={tr('Repetir nueva contraseña', 'Repeat new password')} value={editNewConfirm} onChangeText={setEditNewConfirm} secure />
              <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>
                {tr('La identidad del certificado (CN, O, validez) no se edita: cambiarla crearía otro certificado con distinta huella y rompería las actualizaciones de las apps ya firmadas.', 'The certificate identity (CN, O, validity) is not editable: changing it would create another certificate with a different fingerprint and break updates for apps already signed.')}
              </Text>
              <Button label={tr('Guardar cambios', 'Save changes')} icon="save-outline" loading={editBusy} disabled={editBusy || !editPass} onPress={() => { void submitEdit(); }} />
              <Button label={tr('Cancelar', 'Cancel')} variant="ghost" disabled={editBusy} onPress={() => setEditKs(null)} style={{ marginTop: 8 }} />
            </ScrollView>
          )}
        </Sheet>

        {/* Hoja: verificar contraseña de un llavero */}
        <Sheet visible={!!verifyKs} onClose={() => setVerifyKs(null)} bottomInset={kbHeight}>
          {!!verifyKs && (
            <>
              <Text style={st.sheetTitle}>{tr('Verificar contraseña', 'Verify password')}</Text>
              <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>{tr(`Comprueba que la contraseña abre «${verifyKs.label}» sin firmar nada.`, `Checks that the password opens “${verifyKs.label}” without signing anything.`)}</Text>
              <Field label={tr('Contraseña del llavero', 'Keystore password')} value={verifyPass} onChangeText={t => { setVerifyPass(t); setVerifyErr(''); setVerifyInfo(null); }} secure />
              {!!verifyInfo && (
                <View style={[st.okBox, { backgroundColor: c.successSoft, borderColor: c.success, marginBottom: 10 }]}>
                  <Ionicons name="checkmark-circle" size={17} color={c.success} />
                  <View style={{ flex: 1 }}>
                    <Text style={[st.rowTitle, { color: c.success }]}>{tr('Contraseña correcta', 'Correct password')}</Text>
                    <Text style={[st.rowDetail, { color: c.muted }]}>{tr('Alias', 'Alias')} {verifyInfo.alias} · {tr('huella', 'fingerprint')} {shortFp(verifyInfo.sha256)}</Text>
                  </View>
                </View>
              )}
              {!!verifyErr && (
                <View style={[st.errorBox, { backgroundColor: c.dangerSoft, borderColor: c.danger, marginBottom: 10 }]}>
                  <Ionicons name="alert-circle" size={16} color={c.danger} />
                  <Text style={[st.hint, { color: c.danger, flex: 1 }]}>{verifyErr}</Text>
                </View>
              )}
              <Button label={tr('Comprobar', 'Check')} icon="checkmark-done-outline" loading={verifyBusy} disabled={verifyBusy || !verifyPass} onPress={() => { void submitVerify(); }} />
              <Button label={tr('Cerrar', 'Close')} variant="ghost" onPress={() => setVerifyKs(null)} style={{ marginTop: 8 }} />
            </>
          )}
        </Sheet>

        {/* Hoja: firmar APK / AAB */}
        <Sheet visible={signOpen} onClose={closeSign} bottomInset={kbHeight} maxHeight={win.height * 0.9}>
          {signResult ? (() => {
            const r = signResult;
            const schemes = [r.v1 && 'v1 (JAR)', r.v2 && 'v2 (APK Signature)', r.v3 && 'v3 (APK Signature)'].filter(Boolean).join(' + ');
            const daysLeft = Math.ceil((r.notAfter - Date.now()) / 86400000);
            return (
              <ScrollView key={`sign-result-${signSession}`} style={st.sheetScroll} showsVerticalScrollIndicator={false}>
                <View style={{ alignItems: 'center', marginTop: 6 }}>
                  <View style={[st.successIcon, { backgroundColor: c.successSoft }]}>
                    <Ionicons name="checkmark-circle" size={34} color={c.success} />
                  </View>
                  <Text style={[st.emptyTitle, { marginTop: 10 }]}>{r.format === 'aab' ? tr('AAB firmado', 'AAB signed') : r.format === 'apks' ? tr('APKS firmado', 'APKS signed') : r.format === 'xapk' ? tr('XAPK firmado', 'XAPK signed') : tr('APK firmado', 'APK signed')}</Text>
                  <Text style={[st.hint, { color: c.muted, textAlign: 'center', marginTop: 4 }]} numberOfLines={2}>
                    {r.name} · {fmtBytes(r.size)}
                  </Text>
                </View>

                <Text style={[st.sectionLabel, { marginTop: 18 }]}>{tr('RESULTADO DE LA FIRMA', 'SIGNING RESULT')}</Text>
                <View style={[st.detailCard, { backgroundColor: c.surface, borderColor: c.line, marginBottom: 12 }]}>
                  <DetailRow label={tr('Archivo firmado', 'Signed file')} value={r.name} />
                  <DetailRow label={tr('Formato', 'Format')} value={r.format === 'aab' ? tr('Android App Bundle (AAB)', 'Android App Bundle (AAB)') : r.format === 'apks' ? 'APK Set (.apks)' : r.format === 'xapk' ? 'XAPK (.xapk)' : 'APK'} />
                  <DetailRow label={tr('Esquemas aplicados', 'Applied schemes')} value={schemes || tr('Ninguno', 'None')} />
                  <DetailRow label={tr('Alias firmante', 'Signing alias')} value={r.alias} />
                  <DetailRow label={tr('Algoritmo de firma', 'Signature algorithm')} value={r.sigAlg} />
                  <DetailRow label={tr('Tiempo de firma', 'Signing time')} value={`${r.ms} ms`} />
                  <DetailRow label={tr('Tamaño final', 'Final size')} value={fmtBytes(r.size)} last />
                </View>

                {!!signSaved ? (
                  <View style={[st.okBox, { backgroundColor: c.successSoft, borderColor: c.success, marginBottom: 12 }]}>
                    <Ionicons name="checkmark-circle" size={17} color={c.success} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[st.rowTitle, { color: c.success }]}>{tr('Guardado en la carpeta', 'Saved to folder')}</Text>
                      <Text style={[st.rowDetail, { color: c.muted }]} selectable>{signSaved}</Text>
                    </View>
                  </View>
                ) : (
                  <Button label={tr('Guardar en la carpeta', 'Save to folder')} icon="download-outline" variant="secondary" onPress={() => { void saveSigned(); }} style={{ marginBottom: 8 }} />
                )}
                <Button label={tr('Firmar otro', 'Sign another')} variant="secondary" onPress={resetSign} style={{ marginTop: 8 }} />
                <Button label={tr('Cerrar', 'Close')} variant="ghost" onPress={closeSign} style={{ marginTop: 8 }} />

                <Text style={st.sectionLabel}>{tr('CERTIFICADO FIRMANTE', 'SIGNING CERTIFICATE')}</Text>
                <View style={[st.detailCard, { backgroundColor: c.surface, borderColor: c.line, marginBottom: 12 }]}>
                  <DetailRow label={tr('Titular (sujeto)', 'Holder (subject)')} value={r.subject} />
                  <DetailRow label={tr('Emisor', 'Issuer')} value={r.issuer} />
                  <DetailRow label={tr('Número de serie', 'Serial number')} value={r.serial} />
                  <DetailRow label={tr('Clave', 'Key')} value={r.keyAlg ? `${r.keyAlg}${r.keySize ? tr(` de ${r.keySize} bits`, ` ${r.keySize} bits`) : ''}` : ''} />
                  <DetailRow label={tr('Válido hasta', 'Valid until')} value={r.notAfter ? `${fmtDate(r.notAfter)} (${daysLeft < 0 ? tr(`caducado hace ${Math.abs(daysLeft)} días`, `expired ${Math.abs(daysLeft)} days ago`) : tr(`quedan ${daysLeft} días`, `${daysLeft} days left`)})` : ''} />
                  <DetailRow label={tr('MD5 del certificado', 'Certificate MD5')} value={r.md5} />
                  <DetailRow label={tr('SHA-1 del certificado', 'Certificate SHA-1')} value={r.sha1} />
                  <DetailRow label={tr('SHA-256 del certificado', 'Certificate SHA-256')} value={r.sha256} />
                  <DetailRow label={tr('SHA-384 del certificado', 'Certificate SHA-384')} value={r.sha384} />
                  <DetailRow label={tr('SHA-512 del certificado', 'Certificate SHA-512')} value={r.sha512} />
                  <DetailRow label={tr('SHA-256 de la clave pública', 'Public key SHA-256')} value={r.publicKeySha256} last />
                </View>
                <Button label={tr('Cerrar', 'Close')} variant="ghost" onPress={closeSign} />
              </ScrollView>
            );
          })() : (
            <ScrollView key={`sign-form-${signSession}`} style={st.sheetScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={st.sheetTitle}>{tr('Firmar APK, AAB, APKS o XAPK', 'Sign APK, AAB, APKS or XAPK')}</Text>

              {signFile ? (
                <View style={[st.folderRow, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12 }]}>
                  <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name={signFile.format === 'aab' ? 'cube-outline' : signFile.format === 'apks' || signFile.format === 'xapk' ? 'albums-outline' : 'phone-portrait-outline'} size={17} color={c.accentInk} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.rowTitle} numberOfLines={1}>{signFile.name}</Text>
                    <Text style={[st.rowDetail, { color: c.muted }]}>{signFile.format === 'apk' ? 'APK' : signFile.format === 'aab' ? 'AAB' : signFile.format === 'apks' ? 'APKS' : 'XAPK'} · {signFile.size ? fmtBytes(signFile.size) : tr('archivo elegido', 'file chosen')}</Text>
                  </View>
                  <Pressable onPress={() => { void pickSignFile(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Cambiar archivo', 'Change file')}>
                    <Text style={[st.link, { color: c.accentInk }]}>{tr('Cambiar', 'Change')}</Text>
                  </Pressable>
                </View>
              ) : (
                <Button label={tr('Elegir APK, AAB, APKS o XAPK', 'Choose APK, AAB, APKS or XAPK')} icon="document-attach-outline" variant="secondary" onPress={() => { void pickSignFile(); }} style={{ marginBottom: 12 }} />
              )}

              <Text style={st.sectionLabel}>{tr('ARCHIVO DE SALIDA', 'OUTPUT FILE')}</Text>
              <View style={[st.folderRow, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 10 }]}>
                <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                  <Ionicons name="folder-open-outline" size={17} color={c.accentInk} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{tr('Carpeta de destino', 'Destination folder')}</Text>
                  <Text style={[st.rowDetail, { color: c.muted }]} numberOfLines={1}>
                    {prefs.folderUri ? (prefs.folderName || tr('Carpeta elegida', 'Chosen folder')) : tr('Sin carpeta · elige una para guardar', 'No folder · choose one to save')}
                  </Text>
                </View>
                <Pressable onPress={() => { void pickDestFolder(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Elegir carpeta de destino', 'Choose destination folder')}>
                  <Text style={[st.link, { color: c.accentInk }]}>{prefs.folderUri ? tr('Cambiar', 'Change') : tr('Elegir', 'Choose')}</Text>
                </Pressable>
              </View>
              <Field
                label={tr('Guardar como', 'Save as')}
                value={signOutName}
                onChangeText={t => { setSignOutName(t.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '')); setSignError(''); }}
                placeholder={signFile ? signFile.name.replace(/\.[^.]+$/, '') + (lang === 'en' ? '-signed-date-time' : '-firmado-fecha-hora') + (signFile.name.match(/\.[^.]+$/) || [''])[0] : (lang === 'en' ? 'file-signed-YYYYMMDD-HHmmss.ext' : 'archivo-firmado-AAAAMMDD-HHmmss.ext')}
                autoCapitalize="none"
                hint={signFile ? tr(`Por defecto: nombre del archivo + firmado + fecha y hora completas. La extensión .${signFile.format} se añade sola si falta.`, `By default: file name + signed + full date and time. The .${signFile.format} extension is added automatically if missing.`) : tr('Se rellena al elegir el archivo.', 'Filled in when you choose the file.')}
              />

              <Text style={st.sectionLabel}>{tr('LLAVERO', 'KEYSTORE')}</Text>
              {keystores.length === 0 ? (
                <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>{tr('No tienes llaveros todavía. Crea uno con el botón + o impórtalo desde Ajustes.', 'You have no keystores yet. Create one with the + button or import it from Settings.')}</Text>
              ) : (
                <View style={[st.group, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12 }]}>
                  {keystores.map((ks, i) => {
                    const selected = signKs === ks.fileName;
                    return (
                      <Pressable
                        key={ks.fileName}
                        onPress={() => { setSignKs(ks.fileName); setSignAlias(ks.alias); setSignError(''); }}
                        style={({ pressed }) => [st.row, i < keystores.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <View style={[st.rowIcon, { backgroundColor: selected ? c.accentSoft : c.surface }]}>
                          <Ionicons name={selected ? 'key' : 'key-outline'} size={17} color={selected ? c.accentInk : c.muted} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.rowTitle} numberOfLines={1}>{ks.label}</Text>
                          <Text style={[st.rowDetail, { color: c.muted }]} numberOfLines={1}>{ks.alias} · {ks.type === 'JKS' ? 'JKS' : 'PKCS12'} · {ks.keyAlg}{ks.keySize ? ` ${ks.keySize}` : ''}</Text>
                        </View>
                        {selected && <Ionicons name="checkmark-circle" size={19} color={c.accent} />}
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Field label={tr('Contraseña del llavero', 'Keystore password')} value={signPass} onChangeText={t => { setSignPass(t); setSignError(''); }} secure />
              <Field label={tr('Contraseña de la clave (opcional)', 'Key password (optional)')} value={signKeyPass} onChangeText={t => { setSignKeyPass(t); setSignError(''); }} secure
                hint={tr('Solo si es distinta de la del llavero (habitual en JKS importados)', 'Only if different from the keystore password (common in imported JKS)')} />
              <Field label={tr('Alias', 'Alias')} value={signAlias} onChangeText={t => { setSignAlias(t.replace(/[^A-Za-z0-9._-]/g, '')); setSignError(''); }} placeholder={tr('El del llavero si lo dejas vacío', 'The keystore one if left empty')} autoCapitalize="none" />

              {signFile?.format !== 'aab' ? (
                <>
                  <Text style={st.sectionLabel}>{tr('ESQUEMAS DE FIRMA', 'SIGNATURE SCHEMES')}</Text>
                  <View style={[st.group, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12 }]}>
                    {([
                      ['v1', 'v1 (JAR)', tr('Para Android 6 o anterior', 'For Android 6 or earlier')],
                      ['v2', 'v2 (APK Signature Scheme)', 'Android 7+'],
                      ['v3', tr('v3 (con rotación de clave)', 'v3 (with key rotation)'), 'Android 9+'],
                    ] as const).map(([key, title, detail], i) => (
                      <View key={key} style={[st.row, i < 2 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.rowTitle}>{title}</Text>
                          <Text style={[st.rowDetail, { color: c.muted }]}>{detail}</Text>
                        </View>
                        <Toggle value={signSchemes[key]} onValueChange={v => { setSignSchemes(s => ({ ...s, [key]: v })); setSignError(''); }} />
                      </View>
                    ))}
                  </View>
                  {(signFile?.format === 'apks' || signFile?.format === 'xapk') && (
                    <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>
                      {tr(`Se firmarán todos los APK internos del paquete con estos esquemas y se reconstruirá el .${signFile.format}.`, `All inner APKs in the package will be signed with these schemes and the .${signFile.format} will be rebuilt.`)}
                    </Text>
                  )}
                </>
              ) : (
                <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>{tr('Los AAB se firman con el esquema v1 (JAR), que es el que usa Google Play.', 'AABs are signed with the v1 (JAR) scheme, which is the one Google Play uses.')}</Text>
              )}

              {!!signError && (
                <View style={[st.errorBox, { backgroundColor: c.dangerSoft, borderColor: c.danger, marginBottom: 10 }]}>
                  <Ionicons name="alert-circle" size={16} color={c.danger} />
                  <Text style={[st.hint, { color: c.danger, flex: 1 }]}>{signError}</Text>
                </View>
              )}

              <Button
                label={tr('Firmar', 'Sign')}
                icon="shield-checkmark-outline"
                loading={signBusy}
                disabled={signBusy || !signFile || !signKs || !signPass}
                onPress={() => { void submitSign(); }}
                style={{ marginTop: 4 }}
              />
              <Button label={tr('Cancelar', 'Cancel')} variant="ghost" disabled={signBusy} onPress={closeSign} style={{ marginTop: 8 }} />
            </ScrollView>
          )}
        </Sheet>

        {/* Hoja: importar llavero */}
        <Sheet visible={importOpen} onClose={closeImport} bottomInset={kbHeight}>
          <Text style={st.sheetTitle}>{tr('Importar llavero', 'Import keystore')}</Text>
          <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>{tr('Abre un .jks, .p12 o .pfx que ya tengas. Se copia al almacén de Castor; el original no se toca.', 'Open an existing .jks, .p12 or .pfx. It is copied into Castor storage; the original is not touched.')}</Text>
          {!importFile ? (
            <Button label={tr('Elegir archivo', 'Choose file')} icon="document-outline" onPress={() => { void pickImportFile(); }} />
          ) : (
            <>
              <View style={[st.folderRow, { backgroundColor: c.surfaceSunken, borderColor: c.line, marginBottom: 12 }]}>
                <View style={[st.rowIcon, { backgroundColor: c.accentSoft }]}>
                  <Ionicons name="key-outline" size={17} color={c.accentInk} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{importFile.name}</Text>
                  <Text style={[st.rowDetail, { color: c.muted }]}>{tr('Llavero a importar', 'Keystore to import')}</Text>
                </View>
                <Pressable onPress={() => { if (importFile) void KeyForge.deleteCached(importFile.path); setImportFile(null); setImportPass(''); setImportKeyPass(''); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Elegir otro archivo', 'Choose another file')}>
                  <Ionicons name="close-circle" size={19} color={c.faint} />
                </Pressable>
              </View>
              <Field label={tr('Contraseña del llavero', 'Keystore password')} value={importPass} onChangeText={setImportPass} secure />
              <Field label={tr('Contraseña de la clave (opcional)', 'Key password (optional)')} value={importKeyPass} onChangeText={setImportKeyPass} secure hint={tr('Déjala vacía si es la misma que la del llavero', 'Leave empty if it is the same as the keystore password')} />
              <Button label={tr('Importar', 'Import')} icon="cloud-upload-outline" loading={importBusy} disabled={importBusy || !importPass} onPress={() => { void submitImport(); }} />
            </>
          )}
          <Button label={tr('Cancelar', 'Cancel')} variant="ghost" disabled={importBusy} onPress={closeImport} style={{ marginTop: 8 }} />
        </Sheet>

        {/* Hoja de apariencia (tema + paleta) */}
        <Sheet visible={appearanceOpen} onClose={() => setAppearanceOpen(false)} bottomInset={kbHeight}>
          <Text style={st.sheetTitle}>{tr('Apariencia', 'Appearance')}</Text>
          <Text style={st.sectionLabel}>{tr('TEMA', 'THEME')}</Text>
          <View style={[st.rowBetween, { marginBottom: 10 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={st.rowTitle}>{tr('Usa tema del dispositivo', 'Use device theme')}</Text>
              <Text style={[st.rowDetail, { color: c.muted }]}>{tr('Sigue la apariencia del sistema (claro u oscuro)', 'Follows the system appearance (light or dark)')}</Text>
            </View>
            <Toggle value={prefs.mode === 'system'} onValueChange={v => updatePrefs({ mode: v ? 'system' : scheme })} />
          </View>
          <View style={[st.segmented, { backgroundColor: c.surfaceSunken }]}>
            {([[ 'light', tr('Claro', 'Light'), 'sunny-outline'], ['dark', tr('Oscuro', 'Dark'), 'moon-outline']] as Array<['light' | 'dark', string, 'sunny-outline' | 'moon-outline']>).map(([m, label, icon]) => (
              <Pressable key={m} style={[st.segment, prefs.mode === m && [st.segmentActive, { backgroundColor: c.surface }]]} onPress={() => updatePrefs({ mode: m })}>
                <Ionicons name={icon} size={14} color={prefs.mode === m ? c.ink : c.muted} />
                <Text style={[st.segmentText, prefs.mode === m && st.segmentTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[st.sectionLabel, { marginTop: 16 }]}>{tr('PALETA DE COLOR', 'COLOR PALETTE')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 2 }}>
            {PALETTE_OPTIONS.map(o => {
              const selected = prefs.palette === o.key;
              const swatch = scheme === 'dark' ? o.swatch.dark : o.swatch.light;
              return (
                <Pressable key={o.key} onPress={() => updatePrefs({ palette: o.key })} style={{ alignItems: 'center', gap: 6 }} accessibilityRole="button" accessibilityLabel={tr(`Paleta ${o.label}`, `Palette ${PALETTE_EN[o.label] || o.label}`)}>
                  <View style={[st.paletteDot, { backgroundColor: swatch, borderColor: selected ? c.ink : 'transparent' }]}>
                    {selected && <Ionicons name="checkmark" size={17} color={scheme === 'dark' ? '#000' : '#fff'} />}
                  </View>
                  <Text style={[st.hint, selected && { color: c.ink, fontWeight: '600' }]}>{lang === 'en' ? (PALETTE_EN[o.label] || o.label) : o.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Button label={tr('Listo', 'Done')} variant="ghost" onPress={() => setAppearanceOpen(false)} style={{ marginTop: 14 }} />
        </Sheet>

        {/* Hoja de idioma */}
        <Sheet visible={langOpen} onClose={() => setLangOpen(false)} bottomInset={kbHeight}>
          <Text style={st.sheetTitle}>{tr('Idioma', 'Language')}</Text>
          <Text style={[st.hint, { color: c.muted, marginBottom: 12 }]}>
            {tr('La opción Sistema usa español si el dispositivo está en español; para cualquier otro idioma usa inglés.', 'The System option uses Spanish if the device is in Spanish; for any other language it uses English.')}
          </Text>
          <View style={[st.group, { backgroundColor: c.surface, borderColor: c.line }]}>
            {([
              ['system', tr('Sistema (según el dispositivo)', 'System (device language)')],
              ['es', 'Español'],
              ['en', 'English'],
            ] as Array<['system' | 'es' | 'en', string]>).map(([key, label], i) => {
              const selected = prefs.lang === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => updatePrefs({ lang: key })}
                  style={({ pressed }) => [st.row, i < 2 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.rowTitle}>{label}</Text>
                  </View>
                  {selected && <Ionicons name="checkmark-circle" size={19} color={c.accent} />}
                </Pressable>
              );
            })}
          </View>
          <Button label={tr('Listo', 'Done')} variant="ghost" onPress={() => setLangOpen(false)} style={{ marginTop: 14 }} />
        </Sheet>

        {/* Acerca de */}
        <Sheet visible={aboutOpen} onClose={() => setAboutOpen(false)} bottomInset={kbHeight} maxHeight={win.height * 0.9}>
          <View style={st.aboutHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.aboutTitle} numberOfLines={1}>{tr('Acerca de', 'About')}</Text>
              <Text style={[st.aboutSub, { color: c.muted }]} numberOfLines={1}>Castor</Text>
            </View>
            <Pressable onPress={() => setAboutOpen(false)} hitSlop={8} style={[st.closeBtn, { backgroundColor: c.surfaceSunken }]} accessibilityRole="button" accessibilityLabel={tr('Cerrar', 'Close')}>
              <Ionicons name="close" size={18} color={c.ink} />
            </Pressable>
          </View>
          <ScrollView style={st.sheetScroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 6 }}>
            <View style={{ alignItems: 'center', marginTop: 4 }}>
              <Image source={require('./assets/castor.png')} style={{ width: 86, height: 86 }} resizeMode="contain" accessibilityIgnoresInvertColors />
              <Text style={[st.aboutAppName, { color: c.ink }]}>Castor</Text>
              <Text style={[st.hint, { color: c.muted, marginTop: 2 }]}>{tr('Versión', 'Version')} {APP_VERSION}</Text>
            </View>
            <Text style={[st.aboutSection, { color: c.muted }]}>{tr('Código fuente', 'Source code')}</Text>
            <View style={[st.aboutSourceCard, { backgroundColor: c.surface, borderColor: c.line }]}>
              <View style={st.rowBetween}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{SOURCE_REPO_NAME}</Text>
                  <Text style={[st.rowDetail, { color: c.muted }]}>{tr('Repositorio en GitHub', 'GitHub repository')}</Text>
                </View>
                <Ionicons name="logo-github" size={22} color={c.ink} />
              </View>
              <Button label={tr('Ver en GitHub', 'View on GitHub')} icon="open-outline" variant="secondary" onPress={() => { void Linking.openURL(SOURCE_REPO); }} style={{ marginTop: 12 }} />
              <Button label={tr('Danos una estrella', 'Give us a star')} icon="star-outline" onPress={() => { void Linking.openURL(SOURCE_REPO); }} style={{ marginTop: 8 }} />
              <Button label={tr('Compartir repositorio', 'Share repository')} icon="share-outline" variant="secondary" onPress={() => { void Share.share({ message: tr(`Castor · código fuente: ${SOURCE_REPO}`, `Castor · source code: ${SOURCE_REPO}`) }); }} style={{ marginTop: 8 }} />
            </View>
            <Text style={[st.hint, { color: c.muted, textAlign: 'center', marginTop: 16 }]}>{tr('Hecho con Expo y React Native · ZendTay Studio', 'Made with Expo and React Native · ZendTay Studio')}</Text>
            <Button label={tr('Cerrar', 'Close')} variant="ghost" onPress={() => setAboutOpen(false)} style={{ marginTop: 4 }} />
          </ScrollView>
        </Sheet>

        <ConfirmDialog
          visible={!!confirmDelete}
          title={tr('¿Eliminar llavero?', 'Delete keystore?')}
          message={confirmDelete ? tr(`Se borrará «${confirmDelete.fileName}» del almacén de Castor. Si no tienes una copia exportada, no podrás volver a firmar actualizaciones con él.`, `“${confirmDelete.fileName}” will be removed from Castor storage. If you do not have an exported copy, you will not be able to sign updates with it again.`) : ''}
          confirmLabel={tr('Eliminar', 'Delete')}
          danger
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { void doDelete(); }}
        />
      </View>
    </ToastCtx.Provider>
    </ThemeCtx.Provider>
    </LangCtx.Provider>
  );
}

export default function App() {
  // No se bloquea la UI esperando las fuentes: si tardan (o fallan), se pinta
  // con la fuente del sistema y se actualiza cuando lleguen.
  useFonts(FONT);
  return (
    <ErrorBoundary>
      <SafeAreaProvider><AppInner /></SafeAreaProvider>
    </ErrorBoundary>
  );
}

/** Muestra el error en vez de dejar la pantalla en blanco si algo revienta. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
  state: { err: string | null } = { err: null };
  static getDerivedStateFromError(err: Error) { return { err: err.message }; }
  render() {
    if (this.state.err) {
      // El boundary vive fuera de LangCtx: se usa el idioma del sistema.
      let es = true;
      try { es = KeyForge.getSystemLanguage().toLowerCase().startsWith('es'); } catch { /* por defecto español */ }
      return (
        <View style={st.center}>
          <Ionicons name="alert-circle-outline" size={40} color="#CF2E24" />
          <Text style={[st.h1, { marginTop: 12 }]}>{es ? 'Algo falló al abrir' : 'Something failed to open'}</Text>
          <Text style={[st.hint, { marginTop: 6, textAlign: 'center', paddingHorizontal: 24 }]}>{this.state.err}</Text>
        </View>
      );
    }
    return this.props.children;
  }
}

const st = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 96, height: 96 },
  hint: { fontSize: 13 },
  h1: { fontSize: 20, fontWeight: '700' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  headerLogoWrap: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  headerLogo: { width: 27, height: 27 },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerSub: { fontSize: 12, marginTop: 1 },
  updateBanner: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 10, paddingLeft: 12, paddingRight: 14 },
  toast: { position: 'absolute', left: 24, right: 24, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 13, borderRadius: 13, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  section: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginTop: 16, marginBottom: 8, marginHorizontal: 4, opacity: 0.55 },
  group: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowDetail: { fontSize: 12.5, marginTop: 2 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 14, marginBottom: 10, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  accTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  accountAvatar: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  accountTitle: { fontSize: 15, fontWeight: '600' },
  accountSub: { fontSize: 12.5, marginTop: 1 },
  accDivider: { height: StyleSheet.hairlineWidth, marginTop: 12, marginBottom: 10 },
  accCodeRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 },
  nextLabel: { fontSize: 10.5, fontWeight: '600' },
  nextCode: { fontSize: 14, fontWeight: '600', letterSpacing: 0.4, marginTop: 1, fontVariant: ['tabular-nums'] },
  emptyCard: { alignItems: 'center', borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 24, marginTop: 16 },
  emptyIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  toggle: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, paddingVertical: 12, paddingHorizontal: 14 },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  tabIcon: { width: 50, height: 30, alignItems: 'center', justifyContent: 'center' },
  tabPill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 15 },
  tabLabel: { fontSize: 11, fontWeight: '600' },
  fab: { marginHorizontal: 8 },
  fabInner: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', marginTop: -20, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dialogBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialogCard: { width: '100%', maxWidth: 340, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 20, shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  dialogTitle: { fontSize: 17, fontWeight: '700' },
  dialogMsg: { fontSize: 13.5, lineHeight: 19, marginTop: 8 },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingTop: 10, gap: 4 },
  sheetScroll: { flexShrink: 1 },
  detailCard: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 4, overflow: 'hidden' },
  detailRow: { paddingVertical: 9 },
  detailLabel: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  detailValue: { fontSize: 13.5, fontWeight: '500', marginTop: 2, lineHeight: 18 },
  pemText: { fontSize: 10.5, lineHeight: 15, fontFamily: 'monospace' },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, marginBottom: 12, opacity: 0.9 },
  sheetTitle: { fontSize: 19, fontWeight: '700', marginBottom: 12 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, opacity: 0.6, marginBottom: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 3 },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 9, paddingVertical: 8 },
  segmentActive: {},
  segmentText: { fontSize: 13, fontWeight: '600', opacity: 0.7 },
  segmentTextActive: { opacity: 1 },
  paletteDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, marginBottom: 4 },
  aboutHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  aboutTitle: { fontSize: 17.5, fontWeight: '600', letterSpacing: -0.4 },
  aboutSub: { fontSize: 11.5, marginTop: 2 },
  closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  aboutAppName: { fontSize: 20, fontWeight: '700', marginTop: 10 },
  aboutSection: { fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  aboutSourceCard: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  aboutText: { fontSize: 13, lineHeight: 19 },
  chip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 11, fontWeight: '700' },
  fpLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  fpValue: { fontSize: 12.5, fontWeight: '600', marginTop: 3, fontVariant: ['tabular-nums'] },
  successIcon: { width: 62, height: 62, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 10 },
  okBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 10 },
  link: { fontSize: 12.5, fontWeight: '600' },
});
