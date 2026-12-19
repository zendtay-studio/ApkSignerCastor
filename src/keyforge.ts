import { NativeModules } from 'react-native';

export type KeystoreInfo = {
  fileName: string;
  label: string;
  alias: string;
  type: 'JKS' | 'PKCS12';
  keyAlg: string;
  keySize: number;
  md5: string;
  sha1: string;
  sha256: string;
  sha384: string;
  sha512: string;
  publicKeySha256: string;
  serial: string;
  sigAlg: string;
  issuer: string;
  certVersion: number;
  certPem: string;
  fileMd5: string;
  fileSha1: string;
  fileSha256: string;
  fileSha384: string;
  fileSha512: string;
  subject: string;
  cn: string;
  o: string;
  ou: string;
  l: string;
  st: string;
  c: string;
  notBefore: number;
  notAfter: number;
  createdAt: number;
  size: number;
};

export type CreateKeystoreOptions = {
  name: string;
  alias: string;
  storePassword: string;
  keyPassword: string;
  type: 'JKS' | 'PKCS12';
  alg: 'RSA' | 'EC';
  keySize: number;
  validityYears: number;
  cn: string;
  o: string;
  ou: string;
  l: string;
  st: string;
  c: string;
};

export type SignResult = Omit<KeystoreInfo, 'fileName' | 'label' | 'type' | 'size'> & {
  path: string;
  name: string;
  size: number;
  fileName: string;
  label: string;
  type: 'JKS' | 'PKCS12';
  alias: string;
  ms: number;
  v1: boolean;
  v2: boolean;
  v3: boolean;
  format: 'apk' | 'aab' | 'apks' | 'xapk';
};

type KeyForgeNative = {
  createKeystore: (opts: CreateKeystoreOptions) => Promise<KeystoreInfo>;
  importKeystore: (sourcePath: string, storePass: string, keyPass: string) => Promise<KeystoreInfo>;
  listKeystores: () => Promise<KeystoreInfo[]>;
  verifyKeystore: (fileName: string, storePass: string, keyPass: string) => Promise<KeystoreInfo>;
  updateKeystore: (fileName: string, opts: {
    label?: string;
    alias?: string;
    storePassword: string;
    keyPassword?: string;
    newPassword?: string;
    newKeyPassword?: string;
  }) => Promise<KeystoreInfo>;
  deleteKeystore: (fileName: string) => Promise<boolean>;
  keystorePath: (fileName: string) => Promise<string>;
  sign: (opts: {
    inputPath: string;
    format: 'apk' | 'aab' | 'apks' | 'xapk';
    keystoreFile: string;
    storePassword: string;
    keyPassword?: string;
    alias?: string;
    outputName?: string;
    v1?: boolean;
    v2?: boolean;
    v3?: boolean;
  }) => Promise<SignResult>;
};

type SaveFileNative = {
  saveFilePath?: (filePath: string, fileName: string, mime: string) => Promise<string>;
  saveFile: (name: string, dataBase64: string) => Promise<string>;
  pickFolder?: () => Promise<{ uri: string; name: string }>;
  saveToFolder?: (folderUri: string, name: string, dataBase64: string) => Promise<string>;
  copyToFolder?: (folderUri: string, sourcePath: string, fileName: string, mime: string) => Promise<string>;
  cacheSize?: () => Promise<number>;
  clearCache?: () => Promise<number>;
  deletePath?: (path: string) => Promise<boolean>;
};

const native = (NativeModules as any).KeyForge as KeyForgeNative | undefined;
const saveFileNative = (NativeModules as any).SaveFile as SaveFileNative | undefined;

export const isAvailable = () => !!native && !!saveFileNative;

/** Idioma del sistema en formato ISO 639-1 (p. ej. «es», «en», «fr»). */
export function getSystemLanguage(): string {
  try {
    return String((NativeModules as any).KeyForge?.systemLanguage || '');
  } catch {
    return '';
  }
}

function need(): KeyForgeNative {
  if (!native) throw new Error('El módulo nativo de Castor no está en este build. Instala el APK de la app.');
  return native;
}

export const createKeystore = (opts: CreateKeystoreOptions) => need().createKeystore(opts);
export const importKeystore = (sourcePath: string, storePass: string, keyPass: string) => need().importKeystore(sourcePath, storePass, keyPass);
export const listKeystores = () => need().listKeystores();
export const verifyKeystore = (fileName: string, storePass: string, keyPass = '') => need().verifyKeystore(fileName, storePass, keyPass);
export const updateKeystore = (fileName: string, opts: Parameters<KeyForgeNative['updateKeystore']>[1]) => need().updateKeystore(fileName, opts);
export const deleteKeystore = (fileName: string) => need().deleteKeystore(fileName);
export const keystorePath = (fileName: string) => need().keystorePath(fileName);
export const sign = (opts: Parameters<KeyForgeNative['sign']>[0]) => need().sign(opts);

/** Abre el selector de carpeta con permiso persistente. */
export async function pickFolder(): Promise<{ uri: string; name: string }> {
  if (!saveFileNative?.pickFolder) throw new Error('El módulo de guardado no está en este build');
  return saveFileNative.pickFolder();
}

/** Copia un archivo local a la carpeta elegida (sin abrir el explorador). */
export async function copyToFolder(folderUri: string, filePath: string, fileName: string, mime = 'application/octet-stream'): Promise<string> {
  if (!saveFileNative?.copyToFolder) throw new Error('Actualiza el APK para guardar en carpeta');
  return saveFileNative.copyToFolder(folderUri, filePath, fileName, mime);
}

/** Bytes ocupados por los temporales de firmas e importaciones. */
export async function cacheSize(): Promise<number> {
  if (!saveFileNative?.cacheSize) return 0;
  return saveFileNative.cacheSize();
}

/** Borra los temporales de firmas e importaciones y devuelve los bytes liberados. */
export async function clearCache(): Promise<number> {
  if (!saveFileNative?.clearCache) return 0;
  return saveFileNative.clearCache();
}

/** Borra un temporal concreto (solo dentro de la caché de la app). */
export async function deleteCached(path: string): Promise<boolean> {
  if (!saveFileNative?.deletePath || !path) return false;
  return saveFileNative.deletePath(path);
}

/** Guarda un archivo local con el selector del sistema («Guardar como…»). */
export async function saveLocalFile(filePath: string, fileName: string, mime = 'application/octet-stream'): Promise<string> {
  if (!saveFileNative) throw new Error('Módulo de guardado no disponible');
  if (saveFileNative.saveFilePath) return saveFileNative.saveFilePath(filePath, fileName, mime);
  throw new Error('Actualiza el APK para poder guardar archivos');
}
