/** Draft public contract. This defines types only; it is not a sandbox/runtime. */

export type ModulePermission =
  | "storage:module"
  | "notifications"
  | "media:read"
  | "network:limited"
  | "clipboard:read"
  | "clipboard:write";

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
