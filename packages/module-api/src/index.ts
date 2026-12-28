/** Draft public contract. This defines types only; it is not a sandbox/runtime. */

export type ModulePermission =
  | "storage:module"
  | "notifications"
  | "media:read"
  | "network:limited"
  | "clipboard:read"
  | "clipboard:write"
  | "location:coarse"
  | "location:precise"
  | "calendar:read"
  | "calendar:write"
  | "account:google"
  | "dashboard:layout"
  | "dashboard:appearance"
  | `network:${string}`;

export type ModuleHttpMethod = "GET" | "POST";
export type ModuleHttpResponseType = "text" | "json";

/** Request options for the host-mediated Native HTTP bridge v1. */
export interface ModuleHttpRequestOptions {
  url: string;
  method?: ModuleHttpMethod;
  headers?: Record<string, string>;
  /** Text request body (JSON.stringify(...) for JSON payloads). GET requests cannot have a body. */
  body?: string;
  /** Clamped by the host to 1,000–30,000 ms. */
  timeoutMs?: number;
  /** `json` parses successful 2xx response bodies and returns the parsed value in response.data. */
  responseType?: ModuleHttpResponseType;
}

export interface ModuleHttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  /** Header names are lowercase; values are arrays to preserve repeated headers. */
  headers: Record<string, string[]>;
  /** Original response body as UTF-8 text. */
  body: string;
  /** Present when responseType is `json` and the response is 2xx. */
  data?: T;
  redirectCount: number;
}

export interface ModuleHttpError extends Error {
  code: string;
}

export interface ModularDashboardApi {
  readonly http: {
    request<T = unknown>(options: ModuleHttpRequestOptions): Promise<ModuleHttpResponse<T>>;
  };
  readonly location: {
    getCurrentPosition(options?: { accuracy?: "coarse" | "precise"; timeoutMs?: number }): Promise<{
      latitude: number; longitude: number; accuracyMeters: number; timestampMs: number; provider: string;
      altitudeMeters?: number; speedMetersPerSecond?: number; bearingDegrees?: number;
    }>;
  };
  readonly dashboard: {
    getModules(): Promise<Array<{ id: string; name: string; description: string }>>;
    layout: {
      get(): Promise<{ rows: string[][]; mode: "custom" | "preset" }>;
      set(layout: { rows: string[][] }): Promise<{ applied: true }>;
      reset(): Promise<{ applied: true }>;
    };
    appearance: {
      get(): Promise<{ background: string; font: "system" | "serif" | "mono" | "rounded"; icon: string }>;
      set(options: { background?: string; font?: "system" | "serif" | "mono" | "rounded"; icon?: string }): Promise<{ applied: true }>;
    };
  };
  readonly storage: {
    get<T = unknown>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<unknown>;
    remove(key: string): Promise<unknown>;
    keys(): Promise<string[]>;
    clear(): Promise<unknown>;
  };
}

declare global {
  interface Window {
    readonly modularDashboard: ModularDashboardApi;
  }
}


export interface ModuleDimensions {
  width: number;
  height: number;
  minWidth?: number;
  minHeight?: number;
}

export interface ModuleManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  entry: string;
  minHostVersion: string;
  moduleApiVersion: string;
  permissions: ModulePermission[];
  defaultDimensions: ModuleDimensions;
  locales: string[];
}

export interface ModuleContext {
  readonly moduleId: string;
  readonly hostVersion: string;
  readonly locale: string;
  log(message: string, details?: unknown): void;
}

export interface DashboardModule {
  mount(root: HTMLElement, context: ModuleContext): void | Promise<void>;
  unmount?(): void | Promise<void>;
  onPause?(): void | Promise<void>;
  onResume?(): void | Promise<void>;
}

export interface HostMessage<T = unknown> {
  protocolVersion: 1;
  requestId: string;
  type: string;
  payload: T;
}
