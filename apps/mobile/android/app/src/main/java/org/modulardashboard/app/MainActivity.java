package org.modulardashboard.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(NativeZipPickerPlugin.class);
        registerPlugin(NativePermissionsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
