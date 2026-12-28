package org.modulardashboard.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.HashSet;

/** Small HTTPS client with explicit redirect checks; no cookies or shared mutable auth state. */
final class NativeHttpClient {
    static final int MAX_REDIRECTS = 5;
    static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    static final int MAX_REQUEST_BYTES = 1024 * 1024;

    interface ConnectionFactory {
        HttpURLConnection open(URL url) throws IOException;
    }

    static final class Request {
        final String url;
        final String method;
        final Map<String, String> headers;
        final String body;
        final int timeoutMs;
        final Set<String> allowedHosts;
        final boolean allowAnyHttps;

        Request(String url, String method, Map<String, String> headers, String body,
                int timeoutMs, Set<String> allowedHosts, boolean allowAnyHttps) {
            this.url = url;
            this.method = method;
            this.headers = headers == null ? Collections.<String, String>emptyMap() : headers;
            this.body = body;
            this.timeoutMs = timeoutMs;
            this.allowedHosts = allowedHosts == null ? Collections.<String>emptySet() : allowedHosts;
            this.allowAnyHttps = allowAnyHttps;
        }
    }

    static final class Response {
        final int status;
        final Map<String, List<String>> headers;
        final String body;
        final int redirectCount;

        Response(int status, Map<String, List<String>> headers, String body, int redirectCount) {
            this.status = status;
            this.headers = headers;
            this.body = body;
            this.redirectCount = redirectCount;
        }
    }

    static final class ClientException extends Exception {
        final String code;
        ClientException(String code, String message) { super(message); this.code = code; }
        ClientException(String code, String message, Throwable cause) { super(message, cause); this.code = code; }
    }

    private final ConnectionFactory factory;

    NativeHttpClient() {
        this(url -> (HttpURLConnection) url.openConnection());
    }

    NativeHttpClient(ConnectionFactory factory) {
        this.factory = factory;
    }

    Response execute(Request request) throws ClientException {
        validateRequest(request);
        String currentUrl = request.url;
        String method = request.method;
        String body = request.body;
        Map<String, String> headers = new LinkedHashMap<>(request.headers);
        long deadline = System.nanoTime() + request.timeoutMs * 1_000_000L;
        int redirects = 0;

        while (true) {
            URI uri = validateUrl(currentUrl, request.allowedHosts, request.allowAnyHttps);
            HttpURLConnection connection = null;
            try {
                int remainingMs = (int) Math.max(1L, Math.min(request.timeoutMs, (deadline - System.nanoTime()) / 1_000_000L));
                if (deadline <= System.nanoTime()) throw new SocketTimeoutException("Request deadline exceeded");
                connection = factory.open(uri.toURL());
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(remainingMs);
                connection.setReadTimeout(remainingMs);
                connection.setUseCaches(false);
                connection.setRequestMethod(method);
                connection.setRequestProperty("Accept-Encoding", "identity");
                for (Map.Entry<String, String> header : headers.entrySet()) {
                    validateHeader(header.getKey(), header.getValue());
                    connection.setRequestProperty(header.getKey(), header.getValue());
                }
                if ("POST".equals(method) && body != null) {
                    connection.setDoOutput(true);
                    if (!containsHeader(headers, "Content-Type")) connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    if (bytes.length > MAX_REQUEST_BYTES) throw new ClientException("INVALID_BODY", "Request body exceeds the 1 MiB limit.");
                    try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
                }

                int status = connection.getResponseCode();
                if (isRedirect(status)) {
                    if (redirects >= MAX_REDIRECTS) throw new ClientException("TOO_MANY_REDIRECTS", "The server redirected too many times.");
                    String location = connection.getHeaderField("Location");
                    if (location == null || location.trim().isEmpty()) throw new ClientException("INVALID_REDIRECT", "The server returned a redirect without a destination.");
                    URI target;
                    try { target = uri.resolve(location).normalize(); }
                    catch (IllegalArgumentException error) { throw new ClientException("INVALID_REDIRECT", "The server returned an invalid redirect destination.", error); }
                    // Validate before opening the redirected connection. This prevents an unauthorized hop.
                    final URI validatedTarget;
                    try { validatedTarget = validateUrl(target.toString(), request.allowedHosts, request.allowAnyHttps); }
                    catch (ClientException denied) {
                        if ("PERMISSION_DENIED".equals(denied.code)) {
                            throw new ClientException("REDIRECT_DENIED", "The server redirected to a host this module is not permitted to access.", denied);
                        }
                        throw new ClientException("INVALID_REDIRECT", "The server returned an unsafe redirect destination.", denied);
                    }
                    boolean sameHost = uri.getHost().equalsIgnoreCase(validatedTarget.getHost());
                    if ((status == 301 || status == 302 || status == 303) && "POST".equals(method)) {
                        method = "GET";
                        body = null;
                        removeHeader(headers, "Content-Type");
                        removeHeader(headers, "Content-Length");
                    }
                    if (!sameHost) {
                        // Never forward credentials or arbitrary custom headers to a different host.
                        Map<String, String> safeHeaders = new LinkedHashMap<>();
                        copyHeader(headers, safeHeaders, "Accept");
                        if (body != null && "POST".equals(method)) copyHeader(headers, safeHeaders, "Content-Type");
                        headers = safeHeaders;
                    }
                    currentUrl = validatedTarget.toString();
                    redirects++;
                    continue;
                }

                Map<String, List<String>> responseHeaders = copyResponseHeaders(connection.getHeaderFields());
                InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                String responseBody = stream == null ? "" : readLimited(stream, MAX_RESPONSE_BYTES);
                return new Response(status, responseHeaders, responseBody, redirects);
            } catch (SocketTimeoutException error) {
                throw new ClientException("NETWORK_TIMEOUT", "The HTTPS request timed out.", error);
            } catch (ClientException error) {
                throw error;
            } catch (IOException error) {
                throw new ClientException("NETWORK_ERROR", "The HTTPS request could not be completed.", error);
            } catch (RuntimeException error) {
                throw new ClientException("NETWORK_ERROR", "The HTTPS request could not be completed.", error);
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
    }

    static URI validateUrl(String rawUrl, Set<String> allowedHosts, boolean allowAnyHttps) throws ClientException {
        if (rawUrl == null || rawUrl.length() == 0 || rawUrl.length() > 8192) {
            throw new ClientException("INVALID_URL", "A valid request URL is required.");
        }
        final URI uri;
        try { uri = new URI(rawUrl); }
        catch (Exception error) { throw new ClientException("INVALID_URL", "The request URL is malformed.", error); }
        String scheme = uri.getScheme();
        String host = uri.getHost();
        int port = uri.getPort();
        if (scheme == null || !"https".equalsIgnoreCase(scheme) || host == null || host.isEmpty() ||
            uri.getRawUserInfo() != null || uri.getFragment() != null || (port != -1 && port != 443) ||
            host.endsWith(".") || host.startsWith("[") || host.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}")) {
            throw new ClientException("INVALID_URL", "Only standard-port HTTPS URLs without credentials or fragments are allowed.");
        }
        String normalizedHost = host.toLowerCase(Locale.ROOT);
        if (!allowAnyHttps && !allowedHosts.contains(normalizedHost)) {
            throw new ClientException("PERMISSION_DENIED", "This module has not been granted network access to that host.");
        }
        return uri;
    }

    private static void validateRequest(Request request) throws ClientException {
        if (request == null) throw new ClientException("INVALID_REQUEST", "The HTTP request is missing.");
        if (!"GET".equals(request.method) && !"POST".equals(request.method)) throw new ClientException("INVALID_METHOD", "Only GET and POST are supported.");
        if (request.timeoutMs < 1000 || request.timeoutMs > 30000) throw new ClientException("INVALID_TIMEOUT", "Timeout must be between 1000 and 30000 ms.");
        if (request.headers.size() > 32) throw new ClientException("INVALID_HEADERS", "Too many request headers.");
        if ("GET".equals(request.method) && request.body != null) throw new ClientException("INVALID_BODY", "GET requests cannot include a body.");
        if (request.body != null && request.body.getBytes(StandardCharsets.UTF_8).length > MAX_REQUEST_BYTES) throw new ClientException("INVALID_BODY", "Request body exceeds the 1 MiB limit.");
        for (Map.Entry<String, String> header : request.headers.entrySet()) validateHeader(header.getKey(), header.getValue());
    }

    private static void validateHeader(String name, String value) throws ClientException {
        if (name == null || !name.matches("[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}") || value == null || value.length() > 8192 || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0 || value.indexOf('\0') >= 0) {
            throw new ClientException("INVALID_HEADERS", "A request header is invalid.");
        }
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.equals("host") || lower.equals("connection") || lower.equals("content-length") || lower.equals("transfer-encoding") || lower.equals("proxy-authorization") || lower.equals("proxy-connection") || lower.equals("upgrade") || lower.equals("accept-encoding")) {
            throw new ClientException("INVALID_HEADERS", "A restricted request header was supplied.");
        }
    }

    private static boolean isRedirect(int status) { return status == 301 || status == 302 || status == 303 || status == 307 || status == 308; }
    private static boolean containsHeader(Map<String, String> headers, String name) {
        for (String key : headers.keySet()) if (key.equalsIgnoreCase(name)) return true;
        return false;
    }
    private static void removeHeader(Map<String, String> headers, String name) {
        List<String> remove = new ArrayList<>();
        for (String key : headers.keySet()) if (key.equalsIgnoreCase(name)) remove.add(key);
        for (String key : remove) headers.remove(key);
    }
    private static void copyHeader(Map<String, String> source, Map<String, String> target, String name) {
        for (Map.Entry<String, String> entry : source.entrySet()) if (entry.getKey().equalsIgnoreCase(name)) target.put(entry.getKey(), entry.getValue());
    }
    private static Map<String, List<String>> copyResponseHeaders(Map<String, List<String>> source) {
        Map<String, List<String>> result = new LinkedHashMap<>();
        if (source == null) return result;
        int count = 0;
        for (Map.Entry<String, List<String>> entry : source.entrySet()) {
            if (entry.getKey() == null || count++ >= 64) continue;
            List<String> values = new ArrayList<>();
            if (entry.getValue() != null) for (String value : entry.getValue()) if (value != null && values.size() < 8) values.add(value.substring(0, Math.min(value.length(), 4096)));
            result.put(entry.getKey().toLowerCase(Locale.ROOT), values);
        }
        return result;
    }
    private static String readLimited(InputStream stream, int limit) throws IOException, ClientException {
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > limit) throw new ClientException("RESPONSE_TOO_LARGE", "The server response exceeds the 2 MiB limit.");
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
