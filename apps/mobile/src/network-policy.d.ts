export interface EffectiveNetworkPolicy {
  allowAnyHttps: boolean;
  allowedHosts: string[];
}
export interface SanitizedHttpRequest {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  responseType: "text" | "json";
}
export function networkPermissionHostname(permission: string): string | null;
export function deriveNetworkPolicy(declaredPermissions: string[], grantedPermissions: string[]): EffectiveNetworkPolicy;
export function validateHttpsUrl(rawUrl: string, allowedHosts: string[], allowAnyHttps?: boolean): URL;
export function sanitizeHttpRequest(input: unknown, policy: EffectiveNetworkPolicy): SanitizedHttpRequest;

export function settleHttpResponse(pendingHttp: Map<string, { resolve: (value: any) => void; reject: (error: Error) => void; timeout: ReturnType<typeof setTimeout>; responseType: "text" | "json" }>, message: { requestId: string; ok: boolean; data?: any; error?: string; code?: string }): boolean;
