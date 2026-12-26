package org.modulardashboard.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Handler;
import android.os.Looper;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.List;

@CapacitorPlugin(
    name = "NativePermissions",
    permissions = {
        @Permission(alias = "coarseLocation", strings = { Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "fineLocation", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
    }
)
public class NativePermissionsPlugin extends Plugin {
    @PluginMethod
    public void requestLocation(PluginCall call) {
        String accuracy = call.getString("accuracy", "coarse");
        if ("precise".equals(accuracy)) {
            // Android 12+ expects coarse and fine to be requested together when
            // offering the user a choice between approximate and precise access.
            requestPermissionForAliases(new String[] { "coarseLocation", "fineLocation" }, call, "locationPermissionsCallback");
        } else {
            requestPermissionForAlias("coarseLocation", call, "locationPermissionsCallback");
        }
    }

    @PermissionCallback
    private void locationPermissionsCallback(PluginCall call) {
        call.resolve(getLocationPermissionResult());
    }


    @PluginMethod
    public void getCurrentLocation(PluginCall call) {
        String accuracy = call.getString("accuracy", "coarse");
        boolean precise = "precise".equals(accuracy);
        if (!precise && !"coarse".equals(accuracy)) {
            call.reject("accuracy must be 'coarse' or 'precise'.", "INVALID_ARGUMENT");
            return;
        }

        boolean coarseGranted = ContextCompat.checkSelfPermission(
            getContext(), Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        boolean fineGranted = ContextCompat.checkSelfPermission(
            getContext(), Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        if (!coarseGranted && !fineGranted) {
            call.reject("Location permission has not been granted by Android.", "PERMISSION_DENIED");
            return;
        }
        if (precise && !fineGranted) {
            call.reject("Precise location permission has not been granted by Android.", "PERMISSION_DENIED");
            return;
        }

        LocationManager manager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (manager == null) {
            call.reject("Android location service is unavailable.", "LOCATION_UNAVAILABLE");
            return;
        }

        final List<String> enabledProviders = new java.util.ArrayList<>();
        List<String> candidates = precise
            ? java.util.Arrays.asList(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            : java.util.Arrays.asList(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.PASSIVE_PROVIDER);
        try {
            for (String candidate : candidates) {
                if (manager.isProviderEnabled(candidate)) enabledProviders.add(candidate);
            }
        } catch (SecurityException error) {
            call.reject("Android denied access to location providers.", "PERMISSION_DENIED", error);
            return;
        }
        if (enabledProviders.isEmpty()) {
            call.reject("No Android location provider is enabled. Turn on Location in Android settings.", "LOCATION_UNAVAILABLE");
            return;
        }

        final boolean coarseOnly = !precise;
        final Handler handler = new Handler(Looper.getMainLooper());
        final boolean[] finished = { false };
        final LocationListener listener = new LocationListener() {
            @Override
            public void onLocationChanged(Location location) {
                if (finished[0]) return;
                finished[0] = true;
                handler.removeCallbacksAndMessages(call);
                try { manager.removeUpdates(this); } catch (SecurityException ignored) { }
                JSObject result = locationToJson(location, coarseOnly);
                call.resolve(result);
            }

            @Override public void onProviderEnabled(String provider) { }
            @Override public void onProviderDisabled(String provider) { }
            @Override public void onStatusChanged(String provider, int status, android.os.Bundle extras) { }
        };

        // Prefer a recent cached fix; waiting for a new GPS fix can take a long time indoors.
        try {
            Location bestCached = null;
            long now = System.currentTimeMillis();
            for (String provider : enabledProviders) {
                Location cached = manager.getLastKnownLocation(provider);
                if (cached == null) continue;
                long ageMs = now - cached.getTime();
                if (ageMs >= 0 && ageMs <= 10 * 60 * 1000L &&
                    (bestCached == null || cached.getTime() > bestCached.getTime())) {
                    bestCached = cached;
                }
            }
            if (bestCached != null) {
                call.resolve(locationToJson(bestCached, coarseOnly));
                return;
            }
        } catch (SecurityException error) {
            call.reject("Android denied access to cached location data.", "PERMISSION_DENIED", error);
            return;
        }

        Runnable timeout = () -> {
            if (finished[0]) return;
            finished[0] = true;
            try { manager.removeUpdates(listener); } catch (SecurityException ignored) { }
            call.reject("Timed out waiting for a location fix from Android. Check that Location is enabled and try outdoors or after opening a maps app.", "LOCATION_TIMEOUT");
        };
        handler.postAtTime(timeout, call, android.os.SystemClock.uptimeMillis() + 60000L);
        try {
            // Register against every enabled provider so a missing network or GPS fix
            // does not prevent another provider from satisfying the request.
            for (String provider : enabledProviders) {
                manager.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper());
            }
        } catch (SecurityException error) {
            handler.removeCallbacksAndMessages(call);
            try { manager.removeUpdates(listener); } catch (SecurityException ignored) { }
            call.reject("Android denied access to location data.", "PERMISSION_DENIED", error);
        } catch (IllegalArgumentException error) {
            // A provider can become unavailable between the enabled check and registration.
            // Keep any successfully registered providers active; timeout will clean them up.
            boolean anyRegistered = false;
            for (String provider : enabledProviders) {
                try {
                    if (manager.isProviderEnabled(provider)) anyRegistered = true;
                } catch (SecurityException ignored) { }
            }
            if (!anyRegistered) {
                handler.removeCallbacksAndMessages(call);
                try { manager.removeUpdates(listener); } catch (SecurityException ignored) { }
                call.reject("No enabled Android location provider could be started.", "LOCATION_UNAVAILABLE", error);
            }
        }
    }

    private JSObject locationToJson(Location location, boolean coarseOnly) {
        JSObject result = new JSObject();
        double latitude = location.getLatitude();
        double longitude = location.getLongitude();
        float accuracyMeters = location.hasAccuracy() ? location.getAccuracy() : (coarseOnly ? 1000f : 100f);
        if (coarseOnly) {
            // Enforce the module's coarse-only grant even if another module
            // caused the host app to receive Android's precise permission.
            latitude = Math.round(latitude * 100.0) / 100.0;
            longitude = Math.round(longitude * 100.0) / 100.0;
            accuracyMeters = Math.max(accuracyMeters, 1000f);
        }
        result.put("latitude", latitude);
        result.put("longitude", longitude);
        result.put("accuracyMeters", accuracyMeters);
        result.put("timestampMs", location.getTime());
        result.put("provider", location.getProvider() == null ? "unknown" : location.getProvider());
        if (!coarseOnly && location.hasAltitude()) result.put("altitudeMeters", location.getAltitude());
        if (!coarseOnly && location.hasSpeed()) result.put("speedMetersPerSecond", location.getSpeed());
        if (!coarseOnly && location.hasBearing()) result.put("bearingDegrees", location.getBearing());
        return result;
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open app settings.", error);
        }
    }

    private JSObject getLocationPermissionResult() {
        boolean coarseGranted = ContextCompat.checkSelfPermission(
            getContext(), Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        boolean fineGranted = ContextCompat.checkSelfPermission(
            getContext(), Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        JSObject result = new JSObject();
        result.put("coarseGranted", coarseGranted);
        result.put("fineGranted", fineGranted);
        return result;
    }
}
