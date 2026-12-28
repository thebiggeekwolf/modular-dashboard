import Capacitor

class BridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeZipPickerPlugin())
        bridge?.registerPluginInstance(NativePermissionsPlugin())
        bridge?.registerPluginInstance(NativeHttpPlugin())
    }
}
