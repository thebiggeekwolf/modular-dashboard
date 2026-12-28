package org.modulardashboard.app;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.ProtocolException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.Set;

import static org.junit.Assert.*;

public class NativeHttpClientTest {
    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList("script.google.com", "script.googleusercontent.com"));

    @Test public void authorizedGetReturnsStatusHeadersAndBody() throws Exception {
        FakeConnection fake = new FakeConnection(new URL("https://script.google.com/exec"), 200, "{\"ok\":true}");
        fake.responseHeaders.put("Content-Type", Arrays.asList("application/json"));
        NativeHttpClient client = new NativeHttpClient(url -> fake);
        NativeHttpClient.Response response = client.execute(new NativeHttpClient.Request(
            "https://script.google.com/exec", "GET", Collections.singletonMap("Accept", "application/json"), null, 5000, HOSTS, false));
        assertEquals(200, response.status);
        assertEquals("{\"ok\":true}", response.body);
        assertEquals("application/json", response.headers.get("content-type").get(0));
        assertEquals(0, response.redirectCount);
        assertEquals("GET", fake.method);
    }

    @Test public void authorizedJsonPostSendsBodyAndContentType() throws Exception {
        FakeConnection fake = new FakeConnection(new URL("https://script.google.com/exec"), 200, "{\"ok\":true}");
        NativeHttpClient client = new NativeHttpClient(url -> fake);
        String body = "{\"action\":\"replace\",\"reminders\":[]}";
        client.execute(new NativeHttpClient.Request("https://script.google.com/exec", "POST",
            Collections.singletonMap("Content-Type", "text/plain;charset=utf-8"), body, 5000, HOSTS, false));
        assertEquals("POST", fake.method);
        assertEquals(body, fake.written.toString("UTF-8"));
        assertEquals("text/plain;charset=utf-8", fake.requestHeaders.get("Content-Type"));
    }

    @Test public void missingPermissionAndMisleadingHostsAreRejectedBeforeOpeningConnection() throws Exception {
        final int[] opens = {0};
        NativeHttpClient client = new NativeHttpClient(url -> { opens[0]++; return new FakeConnection(url, 200, "ok"); });
        assertClientCode("PERMISSION_DENIED", () -> client.execute(new NativeHttpClient.Request("https://script.google.com/exec", "GET", null, null, 5000, Collections.<String>emptySet(), false)));
        assertClientCode("PERMISSION_DENIED", () -> client.execute(new NativeHttpClient.Request("https://script.google.com.evil.example/exec", "GET", null, null, 5000, HOSTS, false)));
        assertEquals(0, opens[0]);
    }

    @Test public void nonHttpsAndNonDefaultPortsAreRejected() throws Exception {
        NativeHttpClient client = new NativeHttpClient(url -> new FakeConnection(url, 200, "ok"));
        assertClientCode("INVALID_URL", () -> client.execute(new NativeHttpClient.Request("http://script.google.com/exec", "GET", null, null, 5000, HOSTS, false)));
        assertClientCode("INVALID_URL", () -> client.execute(new NativeHttpClient.Request("https://script.google.com:8443/exec", "GET", null, null, 5000, HOSTS, false)));
    }

    @Test public void authorizedRedirectIsFollowedManually() throws Exception {
        Queue<FakeConnection> connections = new ArrayDeque<>();
        FakeConnection first = new FakeConnection(new URL("https://script.google.com/exec"), 302, "");
        first.responseHeaders.put("Location", Arrays.asList("https://script.googleusercontent.com/result?token=opaque"));
        FakeConnection second = new FakeConnection(new URL("https://script.googleusercontent.com/result?token=opaque"), 200, "{\"ok\":true}");
        connections.add(first); connections.add(second);
        NativeHttpClient client = new NativeHttpClient(url -> connections.remove());
        NativeHttpClient.Response response = client.execute(new NativeHttpClient.Request("https://script.google.com/exec", "GET", null, null, 5000, HOSTS, false));
        assertEquals(200, response.status);
        assertEquals(1, response.redirectCount);
    }

    @Test public void unauthorizedRedirectIsBlockedBeforeSecondConnection() throws Exception {
        final int[] opens = {0};
        NativeHttpClient client = new NativeHttpClient(url -> {
            opens[0]++;
            FakeConnection first = new FakeConnection(url, 302, "");
            first.responseHeaders.put("Location", Arrays.asList("https://attacker.example/steal"));
            return first;
        });
        assertClientCode("REDIRECT_DENIED", () -> client.execute(new NativeHttpClient.Request("https://script.google.com/exec", "GET", null, null, 5000, HOSTS, false)));
        assertEquals(1, opens[0]);
    }

    @Test public void timeoutAndUnreachableHostHaveDistinctErrors() throws Exception {
        NativeHttpClient timeoutClient = new NativeHttpClient(url -> { throw new SocketTimeoutException("timed out"); });
        assertClientCode("NETWORK_TIMEOUT", () -> timeoutClient.execute(new NativeHttpClient.Request("https://script.google.com/exec", "GET", null, null, 5000, HOSTS, false)));
        NativeHttpClient offlineClient = new NativeHttpClient(url -> { throw new IOException("offline"); });
        assertClientCode("NETWORK_ERROR", () -> offlineClient.execute(new NativeHttpClient.Request("https://script.google.com/exec", "GET", null, null, 5000, HOSTS, false)));
    }

    @Test public void httpErrorStatusIsReturnedToCallerRatherThanMisreportedAsNetworkFailure() throws Exception {
        FakeConnection fake = new FakeConnection(new URL("https://script.google.com/exec"), 503, "temporarily unavailable");
        NativeHttpClient client = new NativeHttpClient(url -> fake);
        NativeHttpClient.Response response = client.execute(new NativeHttpClient.Request("https://script.google.com/exec", "GET", null, null, 5000, HOSTS, false));
        assertEquals(503, response.status);
        assertEquals("temporarily unavailable", response.body);
    }

    private interface ThrowingRunnable { void run() throws Exception; }
    private static void assertClientCode(String code, ThrowingRunnable action) throws Exception {
        try { action.run(); fail("Expected " + code); }
        catch (NativeHttpClient.ClientException error) { assertEquals(code, error.code); }
    }

    private static final class FakeConnection extends HttpURLConnection {
        final int status;
        final byte[] body;
        final ByteArrayOutputStream written = new ByteArrayOutputStream();
        final Map<String, String> requestHeaders = new LinkedHashMap<>();
        final Map<String, List<String>> responseHeaders = new LinkedHashMap<>();
        String method;
        FakeConnection(URL url, int status, String body) { super(url); this.status = status; this.body = body.getBytes(java.nio.charset.StandardCharsets.UTF_8); }
        @Override public void disconnect() { }
        @Override public boolean usingProxy() { return false; }
        @Override public void connect() { }
        @Override public void setRequestMethod(String method) throws ProtocolException { this.method = method; }
        @Override public void setRequestProperty(String key, String value) { requestHeaders.put(key, value); }
        @Override public String getRequestProperty(String key) { return requestHeaders.get(key); }
        @Override public int getResponseCode() { return status; }
        @Override public String getHeaderField(String name) { List<String> values = responseHeaders.get(name); return values == null || values.isEmpty() ? null : values.get(0); }
        @Override public Map<String, List<String>> getHeaderFields() { return responseHeaders; }
        @Override public InputStream getInputStream() throws IOException { if (status >= 400) throw new IOException("HTTP error"); return new ByteArrayInputStream(body); }
        @Override public InputStream getErrorStream() { return status >= 400 ? new ByteArrayInputStream(body) : null; }
        @Override public OutputStream getOutputStream() { return written; }
    }
}
