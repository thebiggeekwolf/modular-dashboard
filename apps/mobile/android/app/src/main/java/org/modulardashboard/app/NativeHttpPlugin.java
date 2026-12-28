package org.modulardashboard.app;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Host-only native HTTP transport. Sandboxed modules can reach it only through the host message broker. */
@CapacitorPlugin(name = "NativeHttp")
public class NativeHttpPlugin extends Plugin {
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final NativeHttpClient client = new NativeHttpClient();

    @PluginMethod
    public void request(PluginCall call) {
        try {
            String url = call.getString("url");
            String method = call.getString("method", "GET");
            String body = call.getString("body");
            int timeoutMs = call.getInt("timeoutMs", 20000);
            boolean allowAnyHttps = call.getBoolean("allowAnyHttps", false);
            JSObject rawHeaders = call.getObject("headers");
            JSArray rawAllowedHosts = call.getArray("allowedHosts");
            Map<String, String> headers = readHeaders(rawHeaders);
            Set<String> allowedHosts = readAllowedHosts(rawAllowedHosts);
            NativeHttpClient.Request request = new NativeHttpClient.Request(
                url, method, headers, body, timeoutMs, allowedHosts, allowAnyHttps
            );
            executor.execute(() -> {
                try {
                    NativeHttpClient.Response response = client.execute(request);
                    JSObject output = new JSObject();
                    output.put("status", response.status);
                    output.put("ok", response.status >= 200 && response.status < 300);
                    output.put("headers", headersToJson(response.headers));
                    output.put("body", response.body);
                    output.put("redirectCount", response.redirectCount);
                    getActivity().runOnUiThread(() -> call.resolve(output));
                } catch (NativeHttpClient.ClientException error) {
                    getActivity().runOnUiThread(() -> call.reject(error.getMessage(), error.code));
                } catch (Exception error) {
                    getActivity().runOnUiThread(() -> call.reject("The HTTPS request could not be completed.", "NETWORK_ERROR"));
                }
            });
        } catch (Exception error) {
            call.reject("The HTTP request was invalid.", "INVALID_REQUEST");
        }
    }

    private Map<String, String> readHeaders(JSObject object) throws JSONException {
        Map<String, String> result = new LinkedHashMap<>();
        if (object == null) return result;
        java.util.Iterator<String> keys = object.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            Object value = object.get(key);
            if (!(value instanceof String)) throw new JSONException("Header values must be strings");
            result.put(key, (String) value);
            if (result.size() > 32) throw new JSONException("Too many headers");
        }
        return result;
    }

    private Set<String> readAllowedHosts(JSArray array) throws JSONException {
        Set<String> result = new HashSet<>();
        if (array == null) return result;
        if (array.length() > 50) throw new JSONException("Too many permitted hosts");
        for (int i = 0; i < array.length(); i++) {
            String host = array.getString(i).toLowerCase(Locale.ROOT);
            if (!host.matches("(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")) {
                throw new JSONException("Invalid permitted host");
            }
            result.add(host);
        }
        return result;
    }

    private JSObject headersToJson(Map<String, List<String>> source) throws JSONException {
        JSObject result = new JSObject();
        for (Map.Entry<String, List<String>> entry : source.entrySet()) {
            JSArray values = new JSArray();
            for (String value : entry.getValue()) values.put(value);
            result.put(entry.getKey(), values);
        }
        return result;
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
