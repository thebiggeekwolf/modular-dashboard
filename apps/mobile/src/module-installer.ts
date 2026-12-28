import { Capacitor, registerPlugin } from "@capacitor/core";
import "./app-store.css";
import { deriveNetworkPolicy, networkPermissionHostname, sanitizeHttpRequest, settleHttpResponse } from "./network-policy.js";

interface NativeZipPickerResult { name: string; mimeType: string; size: number; data: string; }
interface NativeZipPickerPlugin { pickZip(): Promise<NativeZipPickerResult>; }
const NativeZipPicker = registerPlugin<NativeZipPickerPlugin>("NativeZipPicker");

interface NativeLocationPermissionResult {
  coarseGranted: boolean;
  fineGranted: boolean;
}
interface NativePermissionsPlugin {
  requestLocation(options: { accuracy: "coarse" | "precise" }): Promise<NativeLocationPermissionResult>;
  getCurrentLocation(options: { accuracy: "coarse" | "precise" }): Promise<ModuleLocationResult>;
  openAppSettings(): Promise<void>;
}
const NativePermissions = registerPlugin<NativePermissionsPlugin>("NativePermissions");

interface NativeHttpResponse {
  status: number;
  ok: boolean;
  headers: Record<string, string[]>;
  body: string;
  redirectCount: number;
}
interface NativeHttpPlugin {
  request(options: {
    url: string;
    method: "GET" | "POST";
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
    allowedHosts: string[];
    allowAnyHttps: boolean;
  }): Promise<NativeHttpResponse>;
}
const NativeHttp = registerPlugin<NativeHttpPlugin>("NativeHttp");

interface ModuleLocationResult {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestampMs: number;
  provider: string;
  altitudeMeters?: number;
  speedMetersPerSecond?: number;
  bearingDegrees?: number;
}

/**
 * Prototype module ZIP installer and sandboxed launcher.
 * Security-sensitive checks are repeated in the host; this is not a trust certificate.
 */

const HOST_VERSION = "0.1.0";
const SUPPORTED_MODULE_API = "0.1";
const MAX_ARCHIVE_BYTES = 30 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_COMPRESSION_RATIO = 200;
const DATABASE_NAME = "moddash-module-store";
const DATABASE_VERSION = 3;
const STORE_NAME = "installed-modules";
const MODULE_DATA_STORE = "module-data";
const MODULE_PERMISSIONS_STORE = "module-permissions";
const MAX_STORAGE_KEY_LENGTH = 200;
const MAX_STORAGE_VALUE_BYTES = 256 * 1024;
const MAX_STORAGE_KEYS_PER_MODULE = 1000;
const APP_STORE_URL_KEY = "moddash-app-store-url";
const APP_STORE_MAX_DOWNLOAD_BYTES = MAX_ARCHIVE_BYTES;

const ALLOWED_PERMISSIONS = new Set([
  "storage:module",
  "notifications",
  "media:read",
  "network:limited",
  "clipboard:read",
  "clipboard:write",
  "location:coarse",
  "location:precise",
  "calendar:read",
  "calendar:write",
  "account:google",
  "dashboard:layout",
  "dashboard:appearance"
]);

function isSupportedPermission(permission: string): boolean {
  return ALLOWED_PERMISSIONS.has(permission) || networkPermissionHostname(permission) !== null;
}

interface ModuleManifest {
  schemaVersion: number;
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  entry: string;
  minHostVersion: string;
  moduleApiVersion: string;
  permissions: string[];
  defaultDimensions: { width: number; height: number; minWidth?: number; minHeight?: number };
  locales: string[];
}

interface PackageFile {
  path: string;
  bytes: ArrayBuffer;
}

interface InstalledModule {
  id: string;
  manifest: ModuleManifest;
  files: PackageFile[];
  installedAt: number;
  /** User consent records only; runtime APIs must independently enforce these grants. */
  grantedPermissions?: string[];
}

interface ZipEntry {
  path: string;
  isDirectory: boolean;
  method: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  externalAttributes: number;
  madeBy: number;
  nameBytes: Uint8Array;
}

class InstallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InstallError";
  }
}

function readU16(view: DataView, offset: number): number {
  if (offset < 0 || offset + 2 > view.byteLength) throw new InstallError("Truncated ZIP archive.");
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number): number {
  if (offset < 0 || offset + 4 > view.byteLength) throw new InstallError("Truncated ZIP archive.");
  return view.getUint32(offset, true);
}

function decodeUtf8(bytes: Uint8Array, description: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new InstallError(`${description} is not valid UTF-8.`);
  }
}

function normalizeArchivePath(raw: string): string {
  if (!raw || raw.includes("\0") || raw.includes("\\")) {
    throw new InstallError(`Unsafe ZIP path: ${JSON.stringify(raw)}`);
  }
  if (raw.startsWith("/") || /^[A-Za-z]:/.test(raw)) {
    throw new InstallError(`Absolute ZIP paths are not allowed: ${raw}`);
  }
  const value = raw.endsWith("/") ? raw.slice(0, -1) : raw;
  const parts = value.split("/");
  if (!value || parts.some((part) => !part || part === "." || part === "..")) {
    throw new InstallError(`Non-canonical or traversing ZIP path: ${raw}`);
  }
  return parts.join("/");
}

function findEndOfCentralDirectory(bytes: Uint8Array, view: DataView): number {
  const minimum = Math.max(0, bytes.length - 22 - 65535);
  for (let offset = bytes.length - 22; offset >= minimum; offset--) {
    if (readU32(view, offset) === 0x06054b50) {
      const commentLength = readU16(view, offset + 20);
      if (offset + 22 + commentLength === bytes.length) return offset;
    }
  }
  throw new InstallError("ZIP end-of-central-directory record was not found.");
}

function parseCentralDirectory(bytes: Uint8Array): { entries: ZipEntry[]; centralOffset: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndOfCentralDirectory(bytes, view);
  const diskNumber = readU16(view, eocd + 4);
  const centralDisk = readU16(view, eocd + 6);
  const entriesOnDisk = readU16(view, eocd + 8);
  const totalEntries = readU16(view, eocd + 10);
  const centralSize = readU32(view, eocd + 12);
  const centralOffset = readU32(view, eocd + 16);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new InstallError("Multi-disk ZIP archives are not supported.");
  }
  if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new InstallError("ZIP64 archives are not supported by this prototype.");
  }
  if (totalEntries > MAX_FILES * 2 || centralOffset + centralSize > eocd) {
    throw new InstallError("ZIP directory is outside permitted bounds or contains too many entries.");
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  const entries: ZipEntry[] = [];
  const exactNames = new Set<string>();
  const foldedNames = new Set<string>();
  let cursor = centralOffset;

  for (let index = 0; index < totalEntries; index++) {
    if (readU32(view, cursor) !== 0x02014b50) throw new InstallError("Malformed ZIP central directory.");
    const madeBy = readU16(view, cursor + 4);
    const flags = readU16(view, cursor + 8);
    const method = readU16(view, cursor + 10);
    const crc32 = readU32(view, cursor + 16);
    const compressedSize = readU32(view, cursor + 20);
    const uncompressedSize = readU32(view, cursor + 24);
    const nameLength = readU16(view, cursor + 28);
    const extraLength = readU16(view, cursor + 30);
    const commentLength = readU16(view, cursor + 32);
    const diskStart = readU16(view, cursor + 34);
    const externalAttributes = readU32(view, cursor + 38);
    const localOffset = readU32(view, cursor + 42);
    const nameStart = cursor + 46;
    const next = nameStart + nameLength + extraLength + commentLength;
    if (next > centralOffset + centralSize || nameLength === 0) throw new InstallError("Truncated ZIP directory entry.");
    if (diskStart !== 0) throw new InstallError("Split ZIP entries are not supported.");
    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0 || (flags & 0x2000) !== 0) {
      throw new InstallError("Encrypted ZIP entries are not allowed.");
    }
    if (method !== 0 && method !== 8) throw new InstallError(`Unsupported ZIP compression method: ${method}.`);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new InstallError("ZIP64 entries are not supported.");
    }

    const nameBytes = bytes.slice(nameStart, nameStart + nameLength);
    let decodedName: string;
    try {
      decodedName = decoder.decode(nameBytes);
    } catch {
      throw new InstallError("ZIP filenames must be UTF-8.");
    }
    if ((flags & 0x0800) === 0 && /[^\x00-\x7f]/.test(decodedName)) {
      throw new InstallError("Non-ASCII ZIP filenames must use the UTF-8 filename flag.");
    }
    const isDirectory = decodedName.endsWith("/");
    const path = normalizeArchivePath(decodedName);
    if (exactNames.has(path)) throw new InstallError(`Duplicate ZIP path: ${path}`);
    if (foldedNames.has(path.toLocaleLowerCase("en-US"))) {
      throw new InstallError(`Case-colliding ZIP path: ${path}`);
    }
    exactNames.add(path);
    foldedNames.add(path.toLocaleLowerCase("en-US"));

    const unixMode = (externalAttributes >>> 16) & 0xffff;
    if ((madeBy >>> 8) === 3 && (unixMode & 0xf000) === 0xa000) {
      throw new InstallError(`Symbolic links are not allowed: ${path}`);
    }
    if (!isDirectory) {
      if (uncompressedSize > MAX_FILE_BYTES) throw new InstallError(`File exceeds 10 MiB: ${path}`);
      if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO) {
        throw new InstallError(`Suspicious compression ratio: ${path}`);
      }
    }

    entries.push({ path, isDirectory, method, flags, crc32, compressedSize, uncompressedSize, localOffset, externalAttributes, madeBy, nameBytes });
    cursor = next;
  }
  if (cursor !== centralOffset + centralSize) throw new InstallError("ZIP central directory size does not match its entries.");
  return { entries, centralOffset };
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new InstallError("This browser does not support ZIP deflate decompression. Try a current Chromium-based browser or Android System WebView.");
  }
  try {
    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);

    const stream = new Blob([safeBytes.buffer]).stream().pipeThrough(
      new DecompressionStream("deflate-raw" as CompressionFormat)
    );
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new InstallError("Could not decompress a ZIP entry. The archive may be damaged or use unsupported compression.");
  }
}

async function readZipPackage(file: File): Promise<Map<string, Uint8Array>> {
  if (file.size === 0) throw new InstallError("The selected file is empty or its contents could not be read.");
  if (file.size > MAX_ARCHIVE_BYTES) throw new InstallError("ZIP archive exceeds the 30 MiB upload limit.");
  if (!file.name.toLowerCase().endsWith(".zip")) throw new InstallError("Choose a .zip module package.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { entries, centralOffset } = parseCentralDirectory(bytes);
  const fileEntries = entries.filter((entry) => !entry.isDirectory);
  if (fileEntries.length === 0 || fileEntries.length > MAX_FILES) {
    throw new InstallError(`The package must contain between 1 and ${MAX_FILES} files.`);
  }

  const roots = new Set(entries.map((entry) => entry.path.split("/", 1)[0]));
  if (roots.size !== 1) throw new InstallError("The ZIP must contain exactly one top-level module directory.");
  const root = [...roots][0];
  const output = new Map<string, Uint8Array>();
  const ranges: Array<{ start: number; end: number; path: string }> = [];
  let totalUncompressed = 0;

  for (const entry of fileEntries) {
    if (!entry.path.startsWith(`${root}/`)) throw new InstallError("Every package file must be inside the top-level module directory.");
    const path = entry.path.slice(root.length + 1);
    if (!path) throw new InstallError("Invalid empty file path in ZIP package.");
    totalUncompressed += entry.uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_BYTES) throw new InstallError("Module exceeds the 25 MiB total uncompressed size limit.");

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const offset = entry.localOffset;
    if (offset + 30 > centralOffset || readU32(view, offset) !== 0x04034b50) {
      throw new InstallError(`Invalid local ZIP header: ${path}`);
    }
    const localFlags = readU16(view, offset + 6);
    const localMethod = readU16(view, offset + 8);
    const localNameLength = readU16(view, offset + 26);
    const localExtraLength = readU16(view, offset + 28);
    const localNameStart = offset + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (localFlags !== entry.flags || localMethod !== entry.method || localNameLength !== entry.nameBytes.length || dataEnd > centralOffset) {
      throw new InstallError(`Local ZIP header does not match central directory: ${path}`);
    }
    const localName = bytes.subarray(localNameStart, localNameStart + localNameLength);
    if (localName.some((value, index) => value !== entry.nameBytes[index])) {
      throw new InstallError(`ZIP filename mismatch: ${path}`);
    }
    ranges.push({ start: offset, end: dataEnd, path });
    const compressed = bytes.subarray(dataStart, dataEnd);
    let content: Uint8Array;
    if (entry.method === 0) content = compressed.slice();
    else content = await inflateRaw(compressed);
    if (content.length !== entry.uncompressedSize) throw new InstallError(`Uncompressed size mismatch: ${path}`);
    if (crc32(content) !== entry.crc32) throw new InstallError(`CRC check failed: ${path}`);
    output.set(path, content);
  }

  ranges.sort((a, b) => a.start - b.start);
  for (let index = 1; index < ranges.length; index++) {
    if (ranges[index].start < ranges[index - 1].end) {
      throw new InstallError(`Overlapping ZIP entries: ${ranges[index - 1].path} and ${ranges[index].path}`);
    }
  }
  if (!output.has("manifest.json")) throw new InstallError("manifest.json must be at the module directory root.");
  return output;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validSemver(value: unknown): value is string {
  return typeof value === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value);
}

function compareSemver(left: string, right: string): number {
  const a = left.split(/[+-]/, 1)[0].split(".").map(Number);
  const b = right.split(/[+-]/, 1)[0].split(".").map(Number);
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function validateManifest(bytes: Uint8Array, files: Map<string, Uint8Array>): ModuleManifest {
  if (bytes.length > MAX_MANIFEST_BYTES) throw new InstallError("manifest.json exceeds 64 KiB.");
  let value: unknown;
  try { value = JSON.parse(decodeUtf8(bytes, "manifest.json")); }
  catch (error) {
    if (error instanceof InstallError) throw error;
    throw new InstallError("manifest.json is not valid JSON.");
  }
  if (!isRecord(value)) throw new InstallError("manifest.json must contain a JSON object.");

  const required = ["schemaVersion", "id", "name", "description", "version", "author", "entry", "minHostVersion", "moduleApiVersion", "permissions", "defaultDimensions", "locales"];
  const unknown = Object.keys(value).filter((key) => !required.includes(key));
  const missing = required.filter((key) => !(key in value));
  if (unknown.length) throw new InstallError(`Unknown manifest field(s): ${unknown.join(", ")}.`);
  if (missing.length) throw new InstallError(`Missing manifest field(s): ${missing.join(", ")}.`);
  if (value.schemaVersion !== 1) throw new InstallError("Unsupported manifest schemaVersion; this host supports version 1.");
  if (typeof value.id !== "string" || value.id.length > 160 || !/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(value.id)) throw new InstallError("Module id must be a stable lowercase reverse-DNS-style identifier.");
  for (const [key, max] of [["name", 80], ["description", 500], ["author", 160]] as const) {
    if (typeof value[key] !== "string" || !(value[key] as string).trim() || (value[key] as string).length > max) {
      throw new InstallError(`${key} must be a non-empty string of at most ${max} characters.`);
    }
  }
  if (typeof value.author === "string" && /^(your name|your name or organization|todo|change me)$/i.test(value.author.trim())) {
    throw new InstallError("The author field still contains a template placeholder.");
  }
  if (!validSemver(value.version) || !validSemver(value.minHostVersion)) throw new InstallError("version and minHostVersion must use semantic versioning.");
  if (compareSemver(value.minHostVersion, HOST_VERSION) > 0) throw new InstallError(`This module requires host ${value.minHostVersion} or newer; this host is ${HOST_VERSION}.`);
  if (value.moduleApiVersion !== SUPPORTED_MODULE_API) throw new InstallError(`Unsupported module API ${String(value.moduleApiVersion)}; this host supports ${SUPPORTED_MODULE_API}.`);
  if (typeof value.entry !== "string" || !/^[A-Za-z0-9._/-]+\.html$/.test(value.entry) || value.entry.startsWith("/") || value.entry.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new InstallError("entry must be a safe relative path ending in .html.");
  }
  if (!files.has(value.entry)) throw new InstallError(`Entry HTML file not found: ${value.entry}`);
  if (!Array.isArray(value.permissions) || value.permissions.some((permission) => typeof permission !== "string")) throw new InstallError("permissions must be an array of strings.");
  if (new Set(value.permissions).size !== value.permissions.length) throw new InstallError("permissions contains duplicate values.");
  const unsupported = value.permissions.filter((permission) => !isSupportedPermission(permission));
  if (unsupported.length) throw new InstallError(`Unsupported permission(s): ${unsupported.join(", ")}.`);
  if (!isRecord(value.defaultDimensions)) throw new InstallError("defaultDimensions must be an object.");
  const dims = value.defaultDimensions;
  if (Object.keys(dims).some((key) => !["width", "height", "minWidth", "minHeight"].includes(key))) throw new InstallError("defaultDimensions contains unsupported fields.");
  for (const [key, min] of [["width", 160], ["height", 120], ["minWidth", 160], ["minHeight", 120]] as const) {
    const number = dims[key];
    if (key in dims && (!Number.isInteger(number) || (number as number) < min || (number as number) > 4096)) throw new InstallError(`defaultDimensions.${key} must be an integer from ${min} to 4096.`);
    if ((key === "width" || key === "height") && !(key in dims)) throw new InstallError(`defaultDimensions.${key} is required.`);
  }
  if (typeof dims.width === "number" && typeof dims.minWidth === "number" && dims.minWidth > dims.width) throw new InstallError("minWidth cannot exceed width.");
  if (typeof dims.height === "number" && typeof dims.minHeight === "number" && dims.minHeight > dims.height) throw new InstallError("minHeight cannot exceed height.");
  if (!Array.isArray(value.locales) || value.locales.length === 0 || value.locales.some((locale) => typeof locale !== "string" || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))) {
    throw new InstallError("locales must be a non-empty array of BCP 47-style locale tags.");
  }
  if (new Set(value.locales).size !== value.locales.length) throw new InstallError("locales contains duplicate values.");
  return value as unknown as ModuleManifest;
}

function permissionDescription(permission: string, locale: string): string {
  const descriptions: Record<string, [string, string]> = {
    "storage:module": ["Save persistent private data for this module", "Guardar datos privados persistentes para este módulo"],
    notifications: ["Show notifications", "Mostrar notificaciones"],
    "media:read": ["Read selected media", "Leer archivos multimedia seleccionados"],
    "network:limited": ["Access approved network destinations", "Acceder a destinos de red aprobados"],
    "clipboard:read": ["Read clipboard contents", "Leer el contenido del portapapeles"],
    "clipboard:write": ["Write to the clipboard", "Escribir en el portapapeles"],
    "location:coarse": ["Use approximate device location", "Usar la ubicación aproximada del dispositivo"],
    "location:precise": ["Use precise device location", "Usar la ubicación precisa del dispositivo"],
    "calendar:read": ["Read calendar events", "Leer eventos del calendario"],
    "calendar:write": ["Create or modify calendar events", "Crear o modificar eventos del calendario"],
    "account:google": ["Connect a Google account through the host", "Conectar una cuenta de Google mediante la aplicación anfitriona"],
    "dashboard:layout": ["Read installed modules and change dashboard layout", "Consultar módulos instalados y cambiar la distribución del panel"],
    "dashboard:appearance": ["Change dashboard background, font, and icon", "Cambiar el fondo, la tipografía y el icono del panel"]
  };
  const networkHost = networkPermissionHostname(permission);
  if (networkHost) {
    return locale === "es"
      ? `Permitir conexiones HTTPS a ${networkHost}`
      : `Allow HTTPS connections to ${networkHost}`;
  }
  const pair = descriptions[permission];
  return pair ? pair[locale === "es" ? 1 : 0] : permission;
}

function consentPrompt(permission: string, locale: string, currentlyGranted: boolean): string {
  const action = currentlyGranted
    ? (locale === "es" ? "¿Revocar este permiso?" : "Revoke this permission?")
    : (locale === "es" ? "¿Conceder este permiso?" : "Grant this permission?");
  const networkHost = networkPermissionHostname(permission);
  if (permission === "storage:module") {
    return `${action}\n\n${permissionDescription(permission, locale)}\n\n${locale === "es"
      ? "El módulo podrá guardar datos estructurados en el almacenamiento privado de la aplicación. Los datos sobreviven al cierre y reinicio de la app, se aíslan por módulo y se eliminan al desinstalarlo. No permite leer archivos arbitrarios del teléfono."
      : "The module may save structured data in the app's private storage. Data survives app restarts, is isolated per module, and is deleted when the module is uninstalled. This does not allow access to arbitrary phone files."}`;
  }
  if (networkHost) {
    return `${action}\n\n${permissionDescription(permission, locale)}\n\n${locale === "es"
      ? `El módulo solo podrá iniciar conexiones HTTPS al host declarado ${networkHost} mientras este permiso esté concedido. Revisa la confianza que tienes en ese servicio.`
      : `The module may initiate HTTPS connections only to the declared host ${networkHost} while this permission is granted. Make sure you trust that service.`}`;
  }
  if (permission === "network:limited") {
    return `${action}\n\n${permissionDescription(permission, locale)}\n\n${locale === "es"
      ? "Este permiso heredado permite conexiones HTTPS a cualquier host. Para limitar el acceso, usa permisos específicos como network:api.example.com."
      : "This legacy permission allows HTTPS connections to any host. For restricted access, use host-specific permissions such as network:api.example.com."}`;
  }
  return `${action}\n\n${permissionDescription(permission, locale)}\n\n${locale === "es"
    ? "Nota: conceder un permiso no garantiza que una API esté disponible; el anfitrión comprueba por separado el acceso a los datos del dispositivo."
    : "Note: granting a permission does not guarantee an API is available; the host separately enforces access to device data."}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
      if (!db.objectStoreNames.contains(MODULE_DATA_STORE)) {
        const dataStore = db.createObjectStore(MODULE_DATA_STORE, { keyPath: ["moduleId", "key"] });
        dataStore.createIndex("byModuleId", "moduleId", { unique: false });
      }
      if (!db.objectStoreNames.contains(MODULE_PERMISSIONS_STORE)) {
        const permissionStore = db.createObjectStore(MODULE_PERMISSIONS_STORE, { keyPath: "id" });
        // Preserve grants from modules installed by earlier host versions.
        const installedCursor = request.transaction!.objectStore(STORE_NAME).openCursor();
        installedCursor.onsuccess = () => {
          const cursor = installedCursor.result;
          if (!cursor) return;
          const installed = cursor.value as InstalledModule;
          permissionStore.put({
            id: installed.id,
            declaredPermissions: installed.manifest?.permissions ?? [],
            grantedPermissions: installed.grantedPermissions ?? []
          });
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open module storage."));
  });
}

async function listInstalled(): Promise<InstalledModule[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as InstalledModule[]).sort((a, b) => a.manifest.name.localeCompare(b.manifest.name)));
      request.onerror = () => reject(request.error ?? new Error("Could not read installed modules."));
    });
  } finally { db.close(); }
}

async function saveInstalled(modulePackage: InstalledModule): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE_NAME, MODULE_PERMISSIONS_STORE], "readwrite");
      transaction.objectStore(STORE_NAME).put(modulePackage);
      transaction.objectStore(MODULE_PERMISSIONS_STORE).put({
        id: modulePackage.id,
        declaredPermissions: modulePackage.manifest.permissions,
        grantedPermissions: modulePackage.grantedPermissions ?? []
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save module."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Module storage transaction was aborted."));
    });
  } finally { db.close(); }
}

async function removeInstalled(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE_NAME, MODULE_DATA_STORE, MODULE_PERMISSIONS_STORE], "readwrite");
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.objectStore(MODULE_PERMISSIONS_STORE).delete(id);
      const dataStore = transaction.objectStore(MODULE_DATA_STORE);
      const cursorRequest = dataStore.index("byModuleId").openKeyCursor(IDBKeyRange.only(id));
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        dataStore.delete(cursor.primaryKey);
        cursor.continue();
      };
      cursorRequest.onerror = () => transaction.abort();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove module and its private data."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Module removal was aborted."));
    });
  } finally { db.close(); }
}

interface ModuleDataRecord {
  moduleId: string;
  key: string;
  jsonValue: string;
  updatedAt: number;
}

function validateStorageKey(key: unknown): asserts key is string {
  if (typeof key !== "string" || key.trim().length === 0 || key.length > MAX_STORAGE_KEY_LENGTH) {
    throw new Error(`Storage keys must be non-empty strings of at most ${MAX_STORAGE_KEY_LENGTH} characters.`);
  }
}

async function storagePermissionGranted(modulePackage: InstalledModule): Promise<boolean> {
  if (!modulePackage.manifest.permissions.includes("storage:module")) return false;
  const db = await openDatabase();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const transaction = db.transaction(MODULE_PERMISSIONS_STORE, "readonly");
      const request = transaction.objectStore(MODULE_PERMISSIONS_STORE).get(modulePackage.id);
      request.onsuccess = () => {
        const record = request.result as { declaredPermissions?: string[]; grantedPermissions?: string[] } | undefined;
        resolve(Boolean(record?.declaredPermissions?.includes("storage:module") && record.grantedPermissions?.includes("storage:module")));
      };
      request.onerror = () => reject(request.error ?? new Error("Could not verify storage permission."));
    });
  } finally { db.close(); }
}

async function currentNetworkPolicy(modulePackage: InstalledModule): Promise<{ allowAnyHttps: boolean; allowedHosts: string[] }> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction([STORE_NAME, MODULE_PERMISSIONS_STORE], "readonly");
      const installedRequest = transaction.objectStore(STORE_NAME).get(modulePackage.id);
      const permissionsRequest = transaction.objectStore(MODULE_PERMISSIONS_STORE).get(modulePackage.id);
      let installedRecord: InstalledModule | undefined;
      let permissionRecord: { id?: string; declaredPermissions?: string[]; grantedPermissions?: string[] } | undefined;
      let completed = 0;
      const finish = (): void => {
        completed++;
        if (completed !== 2) return;
        if (!installedRecord || installedRecord.id !== modulePackage.id || installedRecord.manifest?.id !== modulePackage.id ||
            !permissionRecord || permissionRecord.id !== modulePackage.id) {
          resolve({ allowAnyHttps: false, allowedHosts: [] });
          return;
        }
        // Intersect the current installed manifest, the permission registry, and the installed grant snapshot.
        // No module-supplied ID is accepted by this bridge.
        const declared = installedRecord.manifest.permissions.filter((permission) =>
          (permissionRecord!.declaredPermissions ?? []).includes(permission) && modulePackage.manifest.permissions.includes(permission)
        );
        const grants = (permissionRecord.grantedPermissions ?? []).filter((permission) =>
          (installedRecord!.grantedPermissions ?? []).includes(permission) && declared.includes(permission)
        );
        resolve(deriveNetworkPolicy(declared, grants));
      };
      installedRequest.onsuccess = () => { installedRecord = installedRequest.result as InstalledModule | undefined; finish(); };
      permissionsRequest.onsuccess = () => { permissionRecord = permissionsRequest.result as typeof permissionRecord; finish(); };
      installedRequest.onerror = () => reject(installedRequest.error ?? new Error("Could not verify installed module."));
      permissionsRequest.onerror = () => reject(permissionsRequest.error ?? new Error("Could not verify network permission grants."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not verify network permission grants."));
    });
  } finally { db.close(); }
}

async function handleModuleStorageRequest(
  modulePackage: InstalledModule,
  method: string,
  key: unknown,
  jsonValue?: unknown
): Promise<unknown> {
  if (!(await storagePermissionGranted(modulePackage))) {
    const error = new Error("This module has not been granted private persistent storage.");
    Object.assign(error, { code: "PERMISSION_DENIED" });
    throw error;
  }
  if (!["get", "set", "remove", "keys", "clear"].includes(method)) {
    const error = new Error("Unsupported storage operation.");
    Object.assign(error, { code: "INVALID_METHOD" });
    throw error;
  }
  if (method === "get" || method === "set" || method === "remove") validateStorageKey(key);

  const db = await openDatabase();
  try {
    if (method === "get") {
      return await new Promise<unknown>((resolve, reject) => {
        const transaction = db.transaction(MODULE_DATA_STORE, "readonly");
        const request = transaction.objectStore(MODULE_DATA_STORE).get([modulePackage.manifest.id, key as string]);
        request.onsuccess = () => {
          const record = request.result as ModuleDataRecord | undefined;
          if (!record) { resolve(undefined); return; }
          try { resolve(JSON.parse(record.jsonValue)); }
          catch { reject(new Error("Stored data is corrupt. Remove the affected key and save it again.")); }
        };
        request.onerror = () => reject(request.error ?? new Error("Could not read stored data."));
      });
    }

    if (method === "set") {
      if (typeof jsonValue !== "string") throw new Error("Storage values must be JSON-serializable.");
      const byteLength = new TextEncoder().encode(jsonValue).byteLength;
      if (byteLength > MAX_STORAGE_VALUE_BYTES) throw new Error(`A stored value cannot exceed ${MAX_STORAGE_VALUE_BYTES} bytes.`);
      let parsedValue: unknown;
      try { parsedValue = JSON.parse(jsonValue); }
      catch { throw new Error("Storage values must be valid JSON."); }
      if (parsedValue === undefined) throw new Error("Undefined cannot be stored. Use null or remove the key.");
      return await new Promise<boolean>((resolve, reject) => {
        const transaction = db.transaction(MODULE_DATA_STORE, "readwrite");
        const store = transaction.objectStore(MODULE_DATA_STORE);
        let failure: Error | null = null;
        const existingRequest = store.index("byModuleId").getAll(IDBKeyRange.only(modulePackage.manifest.id));
        existingRequest.onsuccess = () => {
          const records = existingRequest.result as ModuleDataRecord[];
          const existing = records.find((record) => record.key === key);
          if (!existing && records.length >= MAX_STORAGE_KEYS_PER_MODULE) {
            failure = new Error(`A module may store at most ${MAX_STORAGE_KEYS_PER_MODULE} keys.`);
            transaction.abort();
            return;
          }
          const currentBytes = records.reduce((total, record) => total + new TextEncoder().encode(record.jsonValue).byteLength, 0);
          const oldBytes = existing ? new TextEncoder().encode(existing.jsonValue).byteLength : 0;
          if (currentBytes - oldBytes + byteLength > 5 * 1024 * 1024) {
            failure = new Error("This module's persistent data limit is 5 MiB.");
            transaction.abort();
            return;
          }
          store.put({ moduleId: modulePackage.manifest.id, key: key as string, jsonValue, updatedAt: Date.now() } satisfies ModuleDataRecord);
        };
        existingRequest.onerror = () => transaction.abort();
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(failure ?? transaction.error ?? new Error("Could not save persistent data."));
        transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("Saving persistent data was aborted."));
      });
    }

    if (method === "remove") {
      return await new Promise<boolean>((resolve, reject) => {
        const transaction = db.transaction(MODULE_DATA_STORE, "readwrite");
        transaction.objectStore(MODULE_DATA_STORE).delete([modulePackage.manifest.id, key as string]);
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove stored data."));
        transaction.onabort = () => reject(transaction.error ?? new Error("Removing stored data was aborted."));
      });
    }

    if (method === "keys") {
      return await new Promise<string[]>((resolve, reject) => {
        const transaction = db.transaction(MODULE_DATA_STORE, "readonly");
        const request = transaction.objectStore(MODULE_DATA_STORE).index("byModuleId").getAll(IDBKeyRange.only(modulePackage.manifest.id));
        request.onsuccess = () => resolve((request.result as ModuleDataRecord[]).map((record) => record.key).sort());
        request.onerror = () => reject(request.error ?? new Error("Could not list stored keys."));
      });
    }

    return await new Promise<number>((resolve, reject) => {
      const transaction = db.transaction(MODULE_DATA_STORE, "readwrite");
      const store = transaction.objectStore(MODULE_DATA_STORE);
      let deleted = 0;
      const request = store.index("byModuleId").openKeyCursor(IDBKeyRange.only(modulePackage.manifest.id));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        store.delete(cursor.primaryKey);
        deleted++;
        cursor.continue();
      };
      request.onerror = () => transaction.abort();
      transaction.oncomplete = () => resolve(deleted);
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear stored data."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Clearing stored data was aborted."));
    });
  } finally { db.close(); }
}


function bytesToDataUrl(bytes: Uint8Array, path: string): string {
  const mimeTypes: Record<string, string> = {
    html: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript",
    json: "application/json", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif",
    woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
    mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", webm: "video/webm"
  };
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  const mime = mimeTypes[extension] ?? "application/octet-stream";
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function resolveLocalPath(reference: string, basePath: string): string {
  const trimmed = reference.trim();
  if (!trimmed || trimmed.startsWith("#")) return trimmed;
  if (/^(?:data:image\/|data:font\/)/i.test(trimmed)) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//") || trimmed.startsWith("/")) {
    throw new InstallError(`External or absolute resource references are blocked: ${trimmed}`);
  }
  const clean = trimmed.split(/[?#]/, 1)[0];
  const parent = basePath.includes("/") ? basePath.slice(0, basePath.lastIndexOf("/")) : "";
  const stack = parent ? parent.split("/") : [];
  for (const part of clean.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!stack.length) throw new InstallError(`Resource path escapes the module package: ${reference}`);
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

function rewriteCss(css: string, basePath: string, files: Map<string, Uint8Array>): string {
  if (/@import\b/i.test(css)) throw new InstallError("CSS @import is disabled in the module sandbox.");
  return css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_match, _quote: string, rawUrl: string) => {
    const url = String(rawUrl).trim();
    if (!url || url.startsWith("#")) return "url("
      + JSON.stringify(url) + ")";
    if (/^data:(?:image\/|font\/)/i.test(url)) return `url(${JSON.stringify(url)})`;
    const path = resolveLocalPath(url, basePath);
    const bytes = files.get(path);
    if (!bytes) throw new InstallError(`CSS resource not found: ${path}`);
    return `url(${JSON.stringify(bytesToDataUrl(bytes, path))})`;
  });
}

function buildSandboxDocument(modulePackage: InstalledModule, locale: string): string {
  const files = new Map(modulePackage.files.map((file) => [file.path, new Uint8Array(file.bytes)]));
  const entryBytes = files.get(modulePackage.manifest.entry);
  if (!entryBytes) throw new InstallError("Installed module entry file is missing.");
  const entryHtml = decodeUtf8(entryBytes, "Entry HTML");
  const parsed = new DOMParser().parseFromString(entryHtml, "text/html");
  if (parsed.querySelector("parsererror")) throw new InstallError("Module entry HTML could not be parsed.");

  parsed.querySelectorAll("base, iframe, frame, frameset, object, embed, portal, meta[http-equiv]").forEach((node) => node.remove());
  parsed.querySelectorAll("link").forEach((link) => {
    const rel = (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
    if (rel.includes("stylesheet")) {
      const href = link.getAttribute("href");
      if (!href) { link.remove(); return; }
      const path = resolveLocalPath(href, modulePackage.manifest.entry);
      const cssBytes = files.get(path);
      if (!cssBytes) throw new InstallError(`Stylesheet not found: ${path}`);
      const style = parsed.createElement("style");
      style.textContent = rewriteCss(decodeUtf8(cssBytes, path), path, files);
      link.replaceWith(style);
    } else {
      link.remove();
    }
  });

  parsed.querySelectorAll("script").forEach((script) => {
    if (script.type && script.type !== "text/javascript" && script.type !== "application/javascript") {
      throw new InstallError(`Script type '${script.type}' is not supported by this prototype.`);
    }
    const src = script.getAttribute("src");
    if (src) {
      const path = resolveLocalPath(src, modulePackage.manifest.entry);
      const scriptBytes = files.get(path);
      if (!scriptBytes) throw new InstallError(`Script file not found: ${path}`);
      script.textContent = decodeUtf8(scriptBytes, path);
      script.removeAttribute("src");
    }
    script.removeAttribute("defer");
    script.removeAttribute("async");
    script.removeAttribute("integrity");
    script.removeAttribute("crossorigin");
  });

  const assetAttributes = ["src", "poster", "href", "xlink:href"];
  parsed.querySelectorAll("img, source, audio, video, track, image, use").forEach((element) => {
    for (const attribute of assetAttributes) {
      const value = element.getAttribute(attribute);
      if (!value || (attribute === "href" && value.startsWith("#"))) continue;
      try {
        const path = resolveLocalPath(value, modulePackage.manifest.entry);
        const asset = files.get(path);
        if (!asset) throw new InstallError(`Resource not found: ${path}`);
        element.setAttribute(attribute, bytesToDataUrl(asset, path));
      } catch {
        element.removeAttribute(attribute);
      }
    }
  });
  parsed.querySelectorAll("[style]").forEach((element) => {
    const style = element.getAttribute("style");
    if (style) element.setAttribute("style", rewriteCss(style, modulePackage.manifest.entry, files));
  });
  parsed.querySelectorAll("[srcset], [imagesrcset]").forEach((element) => {
    element.removeAttribute("srcset");
    element.removeAttribute("imagesrcset");
  });
  parsed.querySelectorAll("a[href]").forEach((anchor) => {
    const href = anchor.getAttribute("href") ?? "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//") || href.startsWith("/")) {
      anchor.removeAttribute("href");
      anchor.removeAttribute("target");
    }
  });
  parsed.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name);
    }
  });

  parsed.documentElement.lang = locale;
  parsed.title = `${modulePackage.manifest.name} — Modular Dashboard`;
  const bridge = parsed.createElement("script");
  bridge.textContent = `(() => {
    const pendingLocation = new Map();
    const pendingStorage = new Map();
    const pendingHttp = new Map();
    const pendingDashboard = new Map();
    const settleHttpResponse = ${settleHttpResponse.toString()};
    let nextId = 0;
    const makeId = () => String(++nextId) + "-" + Math.random().toString(36).slice(2);
    window.addEventListener("message", (event) => {
      // Sandboxed module code can dispatch its own message events; accept privileged responses only from the host.
      if (event.source !== window.parent) return;
      const message = event.data;
      if (!message || typeof message !== "object" || typeof message.requestId !== "string") return;
      if (message.channel === "moddash:location" && message.type === "response") {
        const request = pendingLocation.get(message.requestId);
        if (!request) return;
        pendingLocation.delete(message.requestId);
        clearTimeout(request.timeout);
        if (message.ok) request.resolve(message.data);
        else request.reject(Object.assign(new Error(message.error || "Location request failed."), { code: message.code || "LOCATION_ERROR" }));
      }
      if (message.channel === "moddash:storage" && message.type === "response") {
        const request = pendingStorage.get(message.requestId);
        if (!request) return;
        pendingStorage.delete(message.requestId);
        clearTimeout(request.timeout);
        if (message.ok) request.resolve(message.data);
        else request.reject(Object.assign(new Error(message.error || "Persistent storage request failed."), { code: message.code || "STORAGE_ERROR" }));
      }
      if (message.channel === "moddash:http" && message.type === "response" && message.protocolVersion === 1) {
        settleHttpResponse(pendingHttp, message);
      }
      if (message.channel === "moddash:dashboard" && message.type === "response") {
        const request = pendingDashboard.get(message.requestId);
        if (!request) return;
        pendingDashboard.delete(message.requestId);
        clearTimeout(request.timeout);
        if (message.ok) request.resolve(message.data);
        else request.reject(Object.assign(new Error(message.error || "Dashboard request failed."), { code: message.code || "DASHBOARD_ERROR" }));
      }
    });
    const location = Object.freeze({ getCurrentPosition(options = {}) {
      const accuracy = options.accuracy === "precise" ? "precise" : "coarse";
      const requestId = makeId();
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { pendingLocation.delete(requestId); reject(Object.assign(new Error("Location request timed out."), { code: "LOCATION_TIMEOUT" })); }, Math.min(Math.max(Number(options.timeoutMs) || 25000, 1000), 30000));
        pendingLocation.set(requestId, { resolve, reject, timeout });
        window.parent.postMessage({ channel: "moddash:location", type: "request", method: "getCurrentPosition", requestId, accuracy }, "*");
      });
    }});
    const requestStorage = (method, payload = {}) => {
      const requestId = makeId();
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { pendingStorage.delete(requestId); reject(Object.assign(new Error("Persistent storage request timed out."), { code: "STORAGE_TIMEOUT" })); }, 15000);
        pendingStorage.set(requestId, { resolve, reject, timeout });
        window.parent.postMessage({ channel: "moddash:storage", type: "request", method, requestId, ...payload }, "*");
      });
    };
    const validateKey = (key) => {
      if (typeof key !== "string" || !key.trim() || key.length > 200) throw new TypeError("Storage keys must be non-empty strings of at most 200 characters.");
      return key;
    };
    const storage = Object.freeze({
      async get(key) { return requestStorage("get", { key: validateKey(key) }); },
      async set(key, value) {
        validateKey(key);
        let jsonValue;
        try { jsonValue = JSON.stringify(value); } catch { throw new TypeError("Storage values must be JSON-serializable."); }
        if (jsonValue === undefined) throw new TypeError("Undefined cannot be stored. Use null or remove the key.");
        return requestStorage("set", { key, jsonValue });
      },
      async remove(key) { return requestStorage("remove", { key: validateKey(key) }); },
      async keys() { return requestStorage("keys"); },
      async clear() { return requestStorage("clear"); }
    });
    const requestDashboard = (method, payload = {}) => {
      const requestId = makeId();
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { pendingDashboard.delete(requestId); reject(Object.assign(new Error("Dashboard request timed out."), { code: "DASHBOARD_TIMEOUT" })); }, 15000);
        pendingDashboard.set(requestId, { resolve, reject, timeout });
        window.parent.postMessage({ channel: "moddash:dashboard", type: "request", requestId, method, payload }, "*");
      });
    };
    const dashboard = Object.freeze({
      getModules() { return requestDashboard("modules.list"); },
      layout: Object.freeze({
        get() { return requestDashboard("layout.get"); },
        set(layout) { return requestDashboard("layout.set", { layout }); },
        reset() { return requestDashboard("layout.reset"); }
      }),
      appearance: Object.freeze({
        get() { return requestDashboard("appearance.get"); },
        set(options) { return requestDashboard("appearance.set", { options }); }
      })
    });
    const http = Object.freeze({ request(options = {}) {
      const requestId = makeId();
      const responseType = options.responseType === "json" ? "json" : "text";
      return new Promise((resolve, reject) => {
        const timeoutMs = Math.min(Math.max(Number(options.timeoutMs) || 20000, 1000), 30000);
        const timeout = setTimeout(() => {
          pendingHttp.delete(requestId);
          reject(Object.assign(new Error("The HTTPS request timed out."), { code: "NETWORK_TIMEOUT" }));
        }, timeoutMs + 1000);
        pendingHttp.set(requestId, { resolve, reject, timeout, responseType });
        window.parent.postMessage({ protocolVersion: 1, channel: "moddash:http", type: "request", requestId, options }, "*");
      });
    }});
    Object.defineProperty(window, "modularDashboard", { value: Object.freeze({ location, storage, http, dashboard }), configurable: false, writable: false });
  })();`;
  parsed.head.prepend(bridge);

  // Host-specific network permissions are preferred. The legacy network:limited
  // permission remains supported for older modules and permits any HTTPS host.
  const declaredPermissions = new Set(modulePackage.manifest.permissions);
  const grantedPermissions = new Set(modulePackage.grantedPermissions ?? []);
  const effectiveNetworkPermissions = [...declaredPermissions].filter((permission) =>
    grantedPermissions.has(permission) &&
    (permission === "network:limited" || networkPermissionHostname(permission) !== null)
  );
  const allowAnyHttps = effectiveNetworkPermissions.includes("network:limited");
  const networkOrigins = effectiveNetworkPermissions
    .map(networkPermissionHostname)
    .filter((hostname): hostname is string => hostname !== null)
    .map((hostname) => `https://${hostname}`);
  const connectSources = [
    ...(allowAnyHttps ? ["https:"] : []),
    ...networkOrigins
  ];
  const connectSource = connectSources.length > 0
    ? [...new Set(connectSources)].join(" ")
    : "'none'";

  const csp = parsed.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute(
    "content",
    `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; connect-src ${connectSource}; object-src 'none'; frame-src 'none'; child-src 'none'; form-action 'none'; base-uri 'none'; worker-src 'none'; manifest-src 'none'`
  );
  parsed.head.prepend(csp);
  return `<!doctype html>\n${parsed.documentElement.outerHTML}`;
}

export type DashboardModuleRequestHandler = (moduleId: string, method: string, payload: unknown) => Promise<unknown>;

function attachModuleLocationBridge(frame: HTMLIFrameElement, modulePackage: InstalledModule, locale: string, dashboardHandler?: DashboardModuleRequestHandler): void {
  const activeHttpRequestIds = new Set<string>();
  const handleMessage = async (event: MessageEvent): Promise<void> => {
    if (event.source !== frame.contentWindow) return;
    const message = event.data;
    if (!message || typeof message !== "object" || message.type !== "request" || typeof message.requestId !== "string" || message.requestId.length > 100) return;

    if (message.channel === "moddash:dashboard") {
      const requestId = message.requestId;
      const respondDashboard = (ok: boolean, data?: unknown, error?: string, code?: string): void => {
        frame.contentWindow?.postMessage({ channel: "moddash:dashboard", type: "response", requestId, ok,
          ...(data !== undefined ? { data } : {}), ...(error ? { error } : {}), ...(code ? { code } : {}) }, "*");
      };
      const method = String(message.method ?? "");
      const requiredPermission = method.startsWith("appearance.") ? "dashboard:appearance" : "dashboard:layout";
      const declared = new Set(modulePackage.manifest.permissions);
      const granted = new Set(modulePackage.grantedPermissions ?? []);
      if (!declared.has(requiredPermission) || !granted.has(requiredPermission)) {
        respondDashboard(false, undefined, locale === "es" ? "El módulo no tiene permiso para modificar el panel." : "This module has not been granted permission to modify the dashboard.", "PERMISSION_DENIED");
        return;
      }
      if (!dashboardHandler) { respondDashboard(false, undefined, "Dashboard integration is unavailable.", "UNSUPPORTED_API"); return; }
      try { respondDashboard(true, await dashboardHandler(modulePackage.id, method, message.payload)); }
      catch (error) {
        const messageText = error instanceof Error ? error.message : String(error);
        const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "DASHBOARD_ERROR";
        respondDashboard(false, undefined, messageText, code);
      }
      return;
    }

    if (message.channel === "moddash:storage") {
      const requestId = message.requestId;
      const respondStorage = (ok: boolean, data?: unknown, error?: string, code?: string): void => {
        frame.contentWindow?.postMessage({ channel: "moddash:storage", type: "response", requestId, ok,
          ...(data !== undefined ? { data } : {}), ...(error ? { error } : {}), ...(code ? { code } : {}) }, "*");
      };
      try {
        const data = await handleModuleStorageRequest(modulePackage, String(message.method ?? ""), message.key, message.jsonValue);
        respondStorage(true, data);
      } catch (error) {
        const messageText = error instanceof Error ? error.message : String(error);
        const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "STORAGE_ERROR";
        respondStorage(false, undefined, messageText, code);
      }
      return;
    }

    if (message.channel === "moddash:http") {
      const requestId = message.requestId;
      const respondHttp = (ok: boolean, data?: NativeHttpResponse, error?: string, code?: string): void => {
        frame.contentWindow?.postMessage({ protocolVersion: 1, channel: "moddash:http", type: "response", requestId, ok,
          ...(data !== undefined ? { data } : {}), ...(error ? { error } : {}), ...(code ? { code } : {}) }, "*");
      };
      if (message.protocolVersion !== 1) { respondHttp(false, undefined, "Unsupported HTTP bridge protocol version.", "UNSUPPORTED_PROTOCOL"); return; }
      if (activeHttpRequestIds.has(requestId)) { respondHttp(false, undefined, "Duplicate request ID.", "DUPLICATE_REQUEST_ID"); return; }
      if (activeHttpRequestIds.size >= 8) { respondHttp(false, undefined, "Too many concurrent network requests.", "RATE_LIMITED"); return; }
      activeHttpRequestIds.add(requestId);
      try {
        if (!Capacitor.isNativePlatform()) {
          const error = Object.assign(new Error("Native HTTPS requests are available only in the iOS or Android app."), { code: "UNSUPPORTED_PLATFORM" });
          throw error;
        }
        const policy = await currentNetworkPolicy(modulePackage);
        const request = sanitizeHttpRequest(message.options, policy);
        const response = await NativeHttp.request({
          url: request.url,
          method: request.method,
          headers: request.headers,
          ...(request.body !== undefined ? { body: request.body } : {}),
          timeoutMs: request.timeoutMs,
          allowedHosts: policy.allowedHosts,
          allowAnyHttps: policy.allowAnyHttps
        });
        respondHttp(true, response);
      } catch (error) {
        const messageText = error instanceof Error ? error.message : "The HTTPS request could not be completed.";
        const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "NETWORK_ERROR";
        respondHttp(false, undefined, messageText, code);
      } finally {
        activeHttpRequestIds.delete(requestId);
      }
      return;
    }

    if (message.channel !== "moddash:location") return;
    if (message.method !== "getCurrentPosition") return;

    const requestId = message.requestId;
    const respond = (ok: boolean, data?: ModuleLocationResult, error?: string, code?: string): void => {
      frame.contentWindow?.postMessage({ channel: "moddash:location", type: "response", requestId, ok, ...(data ? { data } : {}), ...(error ? { error } : {}), ...(code ? { code } : {}) }, "*");
    };
    const declared = new Set(modulePackage.manifest.permissions);
    const granted = new Set(modulePackage.grantedPermissions ?? []);
    const preciseAllowed = declared.has("location:precise") && granted.has("location:precise");
    const coarseAllowed = declared.has("location:coarse") && granted.has("location:coarse");
    if (!preciseAllowed && !coarseAllowed) {
      respond(false, undefined, locale === "es" ? "El módulo no tiene permiso para acceder a la ubicación." : "This module has not been granted location access.", "PERMISSION_DENIED");
      return;
    }
    if (!Capacitor.isNativePlatform()) {
      respond(false, undefined, locale === "es" ? "La ubicación solo está disponible en la aplicación móvil." : "Location access is only available in the mobile app.", "UNSUPPORTED_PLATFORM");
      return;
    }

    // Prefer precise only when both the manifest and the user's module-level consent allow it.
    let accuracy: "coarse" | "precise" = preciseAllowed && message.accuracy === "precise" ? "precise" : "coarse";
    try {
      const permission = await NativePermissions.requestLocation({ accuracy });
      if (accuracy === "precise" && !permission.fineGranted) {
        if (permission.coarseGranted && coarseAllowed) accuracy = "coarse";
        else {
          respond(false, undefined, locale === "es" ? "El sistema no concedió la ubicación precisa." : "The device did not grant precise location.", "PERMISSION_DENIED");
          return;
        }
      }
      if (accuracy === "coarse" && !permission.coarseGranted && !permission.fineGranted) {
        respond(false, undefined, locale === "es" ? "El sistema no concedió el permiso de ubicación." : "The device location permission was not granted.", "PERMISSION_DENIED");
        return;
      }
      const location = await NativePermissions.getCurrentLocation({ accuracy });
      respond(true, location);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      respond(false, undefined, messageText, "LOCATION_ERROR");
    }
  };
  window.addEventListener("message", handleMessage);
  const observer = new MutationObserver(() => {
    if (!frame.isConnected) {
      window.removeEventListener("message", handleMessage);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export interface DashboardModuleSummary {
  id: string;
  name: string;
  description: string;
  version: string;
}

export async function listInstalledModuleSummaries(): Promise<DashboardModuleSummary[]> {
  const modules = await listInstalled();
  return modules.map((modulePackage) => ({
    id: modulePackage.id,
    name: modulePackage.manifest.name,
    description: modulePackage.manifest.description,
    version: modulePackage.manifest.version
  }));
}

export async function mountInstalledModule(id: string, locale: string, target: HTMLElement, dashboardHandler?: DashboardModuleRequestHandler): Promise<void> {
  target.replaceChildren();
  const modules = await listInstalled();
  const installed = modules.find((modulePackage) => modulePackage.id === id);
  if (!installed) {
    target.textContent = locale === "es" ? "Este módulo ya no está instalado." : "This module is no longer installed.";
    return;
  }
  const frame = element("iframe", "dashboard-module-frame");
  frame.title = installed.manifest.name;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("loading", "eager");
  frame.srcdoc = buildSandboxDocument(installed, locale);
  attachModuleLocationBridge(frame, installed, locale, dashboardHandler);
  target.append(frame);
}

export async function initModuleInstaller(locale: string, dashboardHandler?: DashboardModuleRequestHandler): Promise<void> {
  const root = document.querySelector<HTMLElement>("#module-installer");
  if (!root) return;
  root.replaceChildren();

  const heading = element("div", "module-manager-heading");
  const headingCopy = element("div");
  headingCopy.append(element("p", "eyebrow", locale === "es" ? "MÓDULOS / PROTOTIPO" : "MODULES / PROTOTYPE"));
  const managerTitle = element("h2", "", locale === "es" ? "Instalar módulos" : "Install modules");
  managerTitle.id = "module-manager-title";
  headingCopy.append(managerTitle);
  headingCopy.append(element("p", "module-manager-intro", locale === "es"
    ? "Importa un paquete ZIP validado y ejecútalo en un marco aislado. Los módulos se guardan en este navegador."
    : "Import a validated ZIP package and run it in an isolated frame. Modules are stored in this browser."));
  heading.append(headingCopy);
  root.append(heading);

  const form = element("form", "module-import-form");
  form.noValidate = true;
  const isNative = Capacitor.isNativePlatform();
  const fileLabel = element("label", "module-file-label", locale === "es" ? "Paquete de módulo (.zip)" : "Module package (.zip)");
  const fileInput = element("input");
  fileInput.type = "file";
  fileInput.accept = ".zip,application/zip,application/x-zip-compressed";
  fileInput.required = !isNative;
  fileInput.id = "module-zip-input";
  fileInput.hidden = isNative;
  fileLabel.append(fileInput);

  const nativePickButton = element("button", "secondary-button", locale === "es" ? "Elegir archivo ZIP" : "Choose ZIP file");
  nativePickButton.type = "button";
  nativePickButton.hidden = !isNative;
  const selectedFileLabel = element("p", "module-selected-file", locale === "es" ? "Ningún archivo seleccionado." : "No file selected.");
  let selectedNativeFile: File | null = null;

  fileInput.addEventListener("change", () => {
    const picked = fileInput.files?.[0] ?? null;
    selectedFileLabel.textContent = picked
      ? `${picked.name} (${picked.size.toLocaleString()} bytes)`
      : (locale === "es" ? "Ningún archivo seleccionado." : "No file selected.");
    if (picked) status.textContent = locale === "es" ? "Archivo seleccionado. Pulsa «Validar e instalar» para continuar." : "File selected. Select Validate and install to continue.";
  });

  nativePickButton.addEventListener("click", async () => {
    nativePickButton.disabled = true;
    selectedNativeFile = null;
    selectedFileLabel.textContent = locale === "es" ? "Abriendo selector de archivos…" : "Opening file picker…";
    status.textContent = locale === "es" ? "Esperando el selector de archivos…" : "Waiting for the file picker…";
    try {
      const picked = await NativeZipPicker.pickZip();
      const binary = atob(picked.data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (bytes.byteLength === 0) throw new InstallError("The device returned an empty file (0 bytes).");
      // Some document providers expose an opaque ID (for example, "msf:1000089915")
      // as DISPLAY_NAME instead of the real filename. The ZIP parser validates the actual bytes,
      // so use a neutral .zip filename when the provider does not supply a usable ZIP name.
      const displayName = picked.name && picked.name.toLowerCase().endsWith(".zip")
        ? picked.name
        : "module.zip";
      selectedNativeFile = new File([bytes], displayName, { type: picked.mimeType || "application/zip" });
      selectedFileLabel.textContent = `${displayName} (${bytes.byteLength.toLocaleString()} bytes)`;
      status.textContent = locale === "es" ? "Archivo leído correctamente. Pulsa «Validar e instalar» para continuar." : "File read successfully. Select Validate and install to continue.";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      selectedFileLabel.textContent = `${locale === "es" ? "Error al seleccionar" : "Selection error"}: ${message}`;
      status.textContent = message;
    } finally {
      nativePickButton.disabled = false;
    }
  });

  const installButton = element("button", "primary-button", locale === "es" ? "Validar e instalar" : "Validate and install");
  installButton.type = "submit";
  form.append(fileLabel, nativePickButton, selectedFileLabel, installButton);
  root.append(form);

  const appStorePanel = element("section", "app-store-panel");
  const appStoreHeading = element("div", "app-store-heading");
  appStoreHeading.append(element("h3", "", locale === "es" ? "App Store" : "App Store"));
  appStoreHeading.append(element("p", "", locale === "es"
    ? "Explora e instala módulos publicados desde una tienda HTTPS. Los paquetes se validan localmente antes de instalarse."
    : "Browse and install modules published to an HTTPS store. Packages are validated locally before installation."));
  appStorePanel.append(appStoreHeading);
  const appStoreControls = element("div", "app-store-controls");
  const appStoreUrlLabel = element("label", "app-store-url-label", locale === "es" ? "URL de la tienda" : "Store URL");
  const appStoreUrlInput = element("input", "app-store-url-input");
  appStoreUrlInput.type = "url";
  appStoreUrlInput.inputMode = "url";
  appStoreUrlInput.autocomplete = "off";
  appStoreUrlInput.placeholder = "https://your-app-store.workers.dev";
  appStoreUrlInput.value = (() => { try { return localStorage.getItem(APP_STORE_URL_KEY) ?? ""; } catch { return ""; } })();
  appStoreUrlLabel.append(appStoreUrlInput);
  const appStoreLoadButton = element("button", "secondary-button", locale === "es" ? "Cargar catálogo" : "Load catalog");
  appStoreLoadButton.type = "button";
  appStoreControls.append(appStoreUrlLabel, appStoreLoadButton);
  appStorePanel.append(appStoreControls);
  const appStoreStatus = element("p", "app-store-status", locale === "es"
    ? "Introduce la URL de tu App Store de Cloudflare y carga el catálogo."
    : "Enter your Cloudflare App Store URL and load its catalog.");
  appStoreStatus.setAttribute("role", "status");
  appStoreStatus.setAttribute("aria-live", "polite");
  appStorePanel.append(appStoreStatus);
  const appStoreList = element("div", "app-store-list");
  appStorePanel.append(appStoreList);
  root.append(appStorePanel);

  const status = element("p", "module-install-status", locale === "es"
    ? "Los permisos se revisan por separado. El almacenamiento privado persistente está disponible cuando concedes storage:module; otras API pueden no estar conectadas todavía. La instalación no certifica que el código sea confiable."
    : "Permissions are reviewed individually. Private persistent storage is available when you grant storage:module; other APIs may not be connected yet. Installation does not certify that code is trustworthy.");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  root.append(status);
  const listHeading = element("h3", "module-list-heading", locale === "es" ? "Módulos instalados" : "Installed modules");
  root.append(listHeading);
  const list = element("div", "installed-module-list");
  root.append(list);

  const renderList = async (): Promise<void> => {
    list.replaceChildren();
    let modules: InstalledModule[];
    try { modules = await listInstalled(); }
    catch {
      list.append(element("p", "module-empty-state", locale === "es" ? "No se pudo acceder al almacenamiento local." : "Could not access local module storage."));
      return;
    }
    if (modules.length === 0) {
      list.append(element("p", "module-empty-state", locale === "es" ? "Aún no has instalado módulos." : "No modules installed yet."));
      return;
    }
    for (const installed of modules) {
      const card = element("article", "installed-module-card");
      const details = element("div", "installed-module-details");
      details.append(element("h4", "", installed.manifest.name));
      details.append(element("p", "installed-module-meta", `v${installed.manifest.version} · ${installed.manifest.id}`));
      details.append(element("p", "installed-module-description", installed.manifest.description));
      const granted = new Set(installed.grantedPermissions ?? []);
      const permissionSummary = installed.manifest.permissions.length === 0
        ? (locale === "es" ? "Permisos solicitados: ninguno" : "Requested permissions: none")
        : (locale === "es"
          ? `Permisos concedidos: ${granted.size} de ${installed.manifest.permissions.length}`
          : `Permissions granted: ${granted.size} of ${installed.manifest.permissions.length}`);
      details.append(element("p", "installed-module-meta", permissionSummary));
      if (installed.manifest.permissions.length > 0) {
        details.append(element("p", "installed-module-meta", installed.manifest.permissions.map((permission) =>
          `${granted.has(permission) ? "✓" : "○"} ${permissionDescription(permission, locale)}`
        ).join(" · ")));
      }
      const actions = element("div", "installed-module-actions");
      const managePermissions = element("button", "secondary-button", locale === "es" ? "Permisos" : "Permissions");
      managePermissions.type = "button";
      managePermissions.disabled = installed.manifest.permissions.length === 0;
      managePermissions.addEventListener("click", async () => {
        const updated = new Set(installed.grantedPermissions ?? []);
        for (const permission of installed.manifest.permissions) {
          const currentlyGranted = updated.has(permission);
          if (window.confirm(consentPrompt(permission, locale, currentlyGranted))) {
            if (currentlyGranted) updated.delete(permission);
            else updated.add(permission);
          }
        }
        installed.grantedPermissions = installed.manifest.permissions.filter((permission) => updated.has(permission));
        try {
          await saveInstalled(installed);
          status.textContent = locale === "es"
            ? "Preferencias de permisos guardadas. El almacenamiento persistente funciona cuando storage:module está concedido; otras capacidades pueden requerir integración adicional."
            : "Permission choices saved. Persistent storage works when storage:module is granted; other capabilities may require additional integration.";
          await renderList();
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : String(error);
        }
      });
      const launch = element("button", "primary-button", locale === "es" ? "Ejecutar" : "Launch");
      launch.type = "button";
      const remove = element("button", "secondary-button", locale === "es" ? "Desinstalar" : "Uninstall");
      remove.type = "button";
      const frameContainer = element("div", "installed-module-frame-container");
      launch.addEventListener("click", () => {
        frameContainer.replaceChildren();
        const frame = element("iframe", "installed-module-frame");
        frame.title = `${installed.manifest.name} module`;
        frame.setAttribute("sandbox", "allow-scripts");
        frame.setAttribute("referrerpolicy", "no-referrer");
        frame.setAttribute("loading", "lazy");
        try {
          frame.srcdoc = buildSandboxDocument(installed, locale);
          attachModuleLocationBridge(frame, installed, locale, dashboardHandler);
          frameContainer.append(frame);
          status.textContent = locale === "es" ? `Ejecutando ${installed.manifest.name} en un marco aislado.` : `Running ${installed.manifest.name} in an isolated frame.`;
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : String(error);
        }
      });
      remove.addEventListener("click", async () => {
        if (!window.confirm(locale === "es" ? `¿Desinstalar ${installed.manifest.name}?` : `Uninstall ${installed.manifest.name}?`)) return;
        try {
          await removeInstalled(installed.id);
          window.dispatchEvent(new CustomEvent("moddash:modules-changed"));
          status.textContent = locale === "es" ? "Módulo desinstalado." : "Module uninstalled.";
          await renderList();
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : String(error);
        }
      });
      actions.append(managePermissions, launch, remove);
      card.append(details, actions, frameContainer);
      list.append(card);
    }
  };

  const installArchive = async (file: File, expected?: { id: string; version: string }): Promise<void> => {
    installButton.disabled = true;
    appStoreLoadButton.disabled = true;
    status.textContent = locale === "es" ? "Analizando el paquete…" : "Inspecting package…";
    try {
      if (file.size <= 0 || file.size > MAX_ARCHIVE_BYTES) {
        throw new InstallError(locale === "es" ? "El ZIP está vacío o supera el límite de 30 MiB." : "The ZIP is empty or exceeds the 30 MiB limit.");
      }
      const files = await readZipPackage(file);
      const manifestBytes = files.get("manifest.json");
      if (!manifestBytes) throw new InstallError("manifest.json must be at the module root.");
      const manifest = validateManifest(manifestBytes, files);
      if (expected && (manifest.id !== expected.id || manifest.version !== expected.version)) {
        throw new InstallError(locale === "es"
          ? `El manifiesto del ZIP (${manifest.id} v${manifest.version}) no coincide con la entrada de la tienda (${expected.id} v${expected.version}).`
          : `The ZIP manifest (${manifest.id} v${manifest.version}) does not match the store entry (${expected.id} v${expected.version}).`);
      }
      const grantedPermissions: string[] = [];
      for (const permission of manifest.permissions) {
        if (window.confirm(consentPrompt(permission, locale, false))) grantedPermissions.push(permission);
      }
      const packageFiles: PackageFile[] = [...files.entries()].map(([path, content]) => ({
        path,
        bytes: content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) as ArrayBuffer
      }));
      const installed: InstalledModule = {
        id: manifest.id,
        manifest,
        files: packageFiles,
        installedAt: Date.now(),
        grantedPermissions
      };
      const previous = (await listInstalled()).find((item) => item.id === manifest.id);
      if (previous && !window.confirm(locale === "es"
        ? `Ya existe ${manifest.id}. ¿Reemplazar la versión ${previous.manifest.version} por ${manifest.version}?`
        : `${manifest.id} is already installed. Replace ${previous.manifest.version} with ${manifest.version}?`)) {
        status.textContent = locale === "es" ? "Instalación cancelada." : "Installation cancelled.";
        return;
      }

      const requestsPreciseLocation = grantedPermissions.includes("location:precise");
      const requestsCoarseLocation = grantedPermissions.includes("location:coarse");
      let locationPermissionNote = "";
      if (Capacitor.isNativePlatform() && (requestsCoarseLocation || requestsPreciseLocation)) {
        try {
          const result = await NativePermissions.requestLocation({
            accuracy: requestsPreciseLocation ? "precise" : "coarse"
          });
          const requiredLocationGranted = requestsPreciseLocation
            ? result.fineGranted
            : result.coarseGranted;
          if (requestsPreciseLocation && !result.fineGranted && result.coarseGranted) {
            const openSettings = window.confirm(locale === "es"
              ? "El sistema solo concedió ubicación aproximada. ¿Quieres abrir los ajustes de Modular Dashboard para intentar habilitar la ubicación precisa?"
              : "The device granted approximate location only. Open Modular Dashboard settings to try enabling precise location?");
            if (openSettings) await NativePermissions.openAppSettings();
            locationPermissionNote = locale === "es"
              ? " El sistema solo concedió ubicación aproximada."
              : " The device granted approximate location only.";
          } else if (!requiredLocationGranted) {
            const openSettings = window.confirm(locale === "es"
              ? "El sistema no concedió el permiso de ubicación solicitado. ¿Quieres abrir los ajustes de Modular Dashboard para revisarlo?"
              : "The device did not grant the requested location permission. Open Modular Dashboard settings to review it?");
            if (openSettings) await NativePermissions.openAppSettings();
            locationPermissionNote = locale === "es"
              ? " El permiso de ubicación no está concedido; puedes cambiarlo en los ajustes de la aplicación."
              : " Location permission is not granted; you can change it in the app settings.";
          }
        } catch {
          locationPermissionNote = locale === "es"
            ? " No se pudo completar la solicitud de permiso de ubicación."
            : " The location permission request could not be completed.";
        }
      }
      await saveInstalled(installed);
      window.dispatchEvent(new CustomEvent("moddash:modules-changed"));
      status.textContent = locale === "es"
        ? `Instalado: ${manifest.name} v${manifest.version}. Pulsa «Ejecutar» para abrirlo. Se guardaron ${grantedPermissions.length} permisos concedidos; el almacenamiento persistente está disponible cuando se concede storage:module.${locationPermissionNote}`
        : `Installed: ${manifest.name} v${manifest.version}. Select Launch to open it. Saved ${grantedPermissions.length} permission grants; persistent storage is available when storage:module is granted.${locationPermissionNote}`;
      fileInput.value = "";
      selectedNativeFile = null;
      selectedFileLabel.textContent = locale === "es" ? "Ningún archivo seleccionado." : "No file selected.";
      await renderList();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      installButton.disabled = false;
      appStoreLoadButton.disabled = false;
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = selectedNativeFile ?? fileInput.files?.[0] ?? null;
    if (!file) {
      status.textContent = locale === "es" ? "Selecciona un archivo ZIP primero." : "Choose a ZIP file first.";
      return;
    }
    await installArchive(file);
  });

  const normalizeStoreUrl = (raw: string): string => {
    let url: URL;
    try { url = new URL(raw.trim()); }
    catch { throw new InstallError(locale === "es" ? "La URL de la tienda no es válida." : "The store URL is invalid."); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
      throw new InstallError(locale === "es"
        ? "Usa una URL HTTPS de origen, sin ruta, credenciales, consulta ni fragmento."
        : "Use an HTTPS origin URL without a path, credentials, query, or fragment.");
    }
    return url.origin;
  };

  const loadAppStore = async (): Promise<void> => {
    appStoreLoadButton.disabled = true;
    appStoreList.replaceChildren();
    try {
      const baseUrl = normalizeStoreUrl(appStoreUrlInput.value);
      try { localStorage.setItem(APP_STORE_URL_KEY, baseUrl); } catch { /* Store URL can be re-entered if persistence is unavailable. */ }
      appStoreStatus.textContent = locale === "es" ? "Cargando catálogo…" : "Loading catalog…";
      const response = await fetch(`${baseUrl}/api/catalog`, {
        method: "GET", headers: { Accept: "application/json" },
        credentials: "omit", cache: "no-store", redirect: "error"
      });
      if (!response.ok) throw new InstallError(`Catalog request failed with HTTP ${response.status}.`);
      const catalog: unknown = await response.json();
      if (!catalog || typeof catalog !== "object" || (catalog as { ok?: unknown }).ok !== true || !Array.isArray((catalog as { modules?: unknown }).modules)) {
        throw new InstallError(locale === "es" ? "La respuesta del catálogo no tiene un formato válido." : "The catalog response has an invalid format.");
      }
      const modules = (catalog as { modules: unknown[] }).modules;
      if (modules.length === 0) {
        appStoreStatus.textContent = locale === "es" ? "La tienda aún no tiene módulos publicados." : "No modules have been published to this store yet.";
        return;
      }
      let rendered = 0;
      for (const entry of modules) {
        if (!entry || typeof entry !== "object") continue;
        const item = entry as Record<string, unknown>;
        const id = typeof item.id === "string" ? item.id : "";
        const version = typeof item.version === "string" ? item.version : "";
        const name = typeof item.name === "string" ? item.name : id;
        const author = typeof item.author === "string" ? item.author : "";
        const description = typeof item.description === "string" ? item.description : "";
        const sha256 = typeof item.sha256 === "string" ? item.sha256 : "";
        const downloadPath = typeof item.downloadPath === "string" ? item.downloadPath : "";
        if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(id) || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version) || !/^[a-f0-9]{64}$/.test(sha256)) continue;
        let downloadUrl: URL;
        try { downloadUrl = new URL(downloadPath, `${baseUrl}/`); } catch { continue; }
        const expectedDownloadPath = `/api/modules/${encodeURIComponent(id)}/${encodeURIComponent(version)}/download`;
        if (downloadUrl.origin !== baseUrl || downloadUrl.pathname !== expectedDownloadPath || downloadUrl.search || downloadUrl.hash) continue;
        const card = element("article", "app-store-module-card");
        const details = element("div", "app-store-module-details");
        details.append(element("h4", "", name));
        details.append(element("p", "app-store-module-meta", `v${version}${author ? ` · ${author}` : ""}`));
        details.append(element("p", "app-store-module-description", description));
        const install = element("button", "primary-button", locale === "es" ? "Descargar e instalar" : "Download and install");
        install.type = "button";
        install.addEventListener("click", async () => {
          install.disabled = true;
          appStoreStatus.textContent = locale === "es" ? `Descargando ${name}…` : `Downloading ${name}…`;
          try {
            const download = await fetch(downloadUrl.toString(), {
              method: "GET", headers: { Accept: "application/zip, application/octet-stream" },
              credentials: "omit", cache: "no-store", redirect: "error"
            });
            if (!download.ok) throw new InstallError(`Package download failed with HTTP ${download.status}.`);
            const declaredSize = Number(download.headers.get("content-length") ?? "0");
            if (declaredSize > APP_STORE_MAX_DOWNLOAD_BYTES) throw new InstallError("The downloaded package exceeds the 30 MiB limit.");
            const bytes = await download.arrayBuffer();
            if (bytes.byteLength === 0 || bytes.byteLength > APP_STORE_MAX_DOWNLOAD_BYTES) throw new InstallError("The downloaded package is empty or exceeds the 30 MiB limit.");
            const digest = await crypto.subtle.digest("SHA-256", bytes);
            const actualHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
            if (actualHash !== sha256) throw new InstallError(locale === "es" ? "La verificación SHA-256 del paquete falló. No se instalará." : "Package SHA-256 verification failed. The package will not be installed.");
            const file = new File([bytes], `${id}-${version}.zip`, { type: "application/zip" });
            await installArchive(file, { id, version });
            appStoreStatus.textContent = locale === "es" ? `Descarga completada para ${name}. Revisa el estado de instalación.` : `Download completed for ${name}. Check the installation status.`;
          } catch (error) {
            appStoreStatus.textContent = error instanceof Error ? error.message : String(error);
          } finally {
            install.disabled = false;
          }
        });
        card.append(details, install);
        appStoreList.append(card);
        rendered++;
      }
      appStoreStatus.textContent = rendered
        ? (locale === "es" ? `Se encontraron ${rendered} paquetes. La instalación volverá a validar cada ZIP.` : `Found ${rendered} package(s). Each ZIP will be validated again before installation.`)
        : (locale === "es" ? "No se encontraron entradas de catálogo válidas." : "No valid catalog entries were found.");
    } catch (error) {
      appStoreStatus.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      appStoreLoadButton.disabled = false;
    }
  };
  appStoreLoadButton.addEventListener("click", () => { void loadAppStore(); });
  if (appStoreUrlInput.value.trim()) void loadAppStore();


  await renderList();
}