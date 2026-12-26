package org.modulardashboard.app;

import android.Manifest;
import android.content.Intent;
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
