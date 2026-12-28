import Foundation
import UIKit
import CoreLocation
import Capacitor

@objc(NativePermissionsPlugin)
public class NativePermissionsPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "NativePermissionsPlugin"
    public let jsName = "NativePermissions"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestLocation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCurrentLocation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise)
    ]

    private let locationManager = CLLocationManager()
    private var pendingPermissionCall: CAPPluginCall?
    private var pendingLocationCall: CAPPluginCall?
    private var locationTimeoutWork: DispatchWorkItem?
    private var requestedAccuracy = "coarse"
    private var waitingForPreciseAccuracyPrompt = false

    override public func load() {
        locationManager.delegate = self
    }

    @objc public func requestLocation(_ call: CAPPluginCall) {
        let accuracy = call.getString("accuracy") ?? "coarse"
        guard accuracy == "coarse" || accuracy == "precise" else {
            call.reject("accuracy must be 'coarse' or 'precise'.", "INVALID_ARGUMENT")
            return
        }
        DispatchQueue.main.async {
            guard self.pendingPermissionCall == nil else {
                call.reject("A location permission request is already in progress.", "REQUEST_IN_PROGRESS")
                return
            }
            self.requestedAccuracy = accuracy
            self.pendingPermissionCall = call
            switch self.locationManager.authorizationStatus {
            case .notDetermined:
                self.locationManager.requestWhenInUseAuthorization()
            case .authorizedAlways, .authorizedWhenInUse:
                self.finishPermissionRequest()
            case .denied, .restricted:
                self.finishPermissionRequest()
            @unknown default:
                self.finishPermissionRequest()
            }
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard pendingPermissionCall != nil else { return }
        finishPermissionRequest()
    }

    private func finishPermissionRequest() {
        guard let call = pendingPermissionCall else { return }
        let status = self.locationManager.authorizationStatus
        guard status != .notDetermined else { return }
        guard status == .authorizedAlways || status == .authorizedWhenInUse else {
            pendingPermissionCall = nil
            call.resolve(["coarseGranted": false, "fineGranted": false])
            return
        }

        if requestedAccuracy == "precise", #available(iOS 14.0, *), locationManager.accuracyAuthorization == .reducedAccuracy {
            // Avoid resolving early if Core Location reports another authorization
            // change while the temporary full-accuracy prompt is still on screen.
            guard !waitingForPreciseAccuracyPrompt else { return }
            waitingForPreciseAccuracyPrompt = true
            // This purpose key is declared in Info.plist. If the user declines, the
            // permission result correctly reports that precise access is unavailable.
            locationManager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "ModulePreciseLocation") { [weak self] _ in
                DispatchQueue.main.async {
                    self?.waitingForPreciseAccuracyPrompt = false
                    self?.resolvePermissionCall(call)
                }
            }
            return
        }
        resolvePermissionCall(call)
    }

    private func resolvePermissionCall(_ call: CAPPluginCall) {
        guard pendingPermissionCall === call else { return }
        pendingPermissionCall = nil
        waitingForPreciseAccuracyPrompt = false
        let authorized = locationManager.authorizationStatus == .authorizedAlways || locationManager.authorizationStatus == .authorizedWhenInUse
        let precise: Bool
        if #available(iOS 14.0, *) {
            precise = authorized && locationManager.accuracyAuthorization == .fullAccuracy
        } else {
            precise = authorized
        }
        call.resolve(["coarseGranted": authorized, "fineGranted": precise])
    }

    @objc public func getCurrentLocation(_ call: CAPPluginCall) {
        let accuracy = call.getString("accuracy") ?? "coarse"
        guard accuracy == "coarse" || accuracy == "precise" else {
            call.reject("accuracy must be 'coarse' or 'precise'.", "INVALID_ARGUMENT")
            return
        }
        DispatchQueue.main.async {
            let status = self.locationManager.authorizationStatus
            guard status == .authorizedAlways || status == .authorizedWhenInUse else {
                call.reject("Location permission has not been granted by iOS.", "PERMISSION_DENIED")
                return
            }
            if accuracy == "precise", #available(iOS 14.0, *), self.locationManager.accuracyAuthorization != .fullAccuracy {
                call.reject("Precise location permission has not been granted by iOS.", "PERMISSION_DENIED")
                return
            }
            guard self.pendingLocationCall == nil else {
                call.reject("A location request is already in progress.", "REQUEST_IN_PROGRESS")
                return
            }
            self.pendingLocationCall = call
            self.activeLocationAccuracy = accuracy
            self.locationManager.desiredAccuracy = accuracy == "precise" ? kCLLocationAccuracyBest : kCLLocationAccuracyKilometer
            if let cached = self.locationManager.location, abs(cached.timestamp.timeIntervalSinceNow) <= 600 {
                self.finishLocation(cached, accuracy: accuracy)
                return
            }
            let timeout = DispatchWorkItem { [weak self] in
                guard let self, let activeCall = self.pendingLocationCall else { return }
                self.pendingLocationCall = nil
                self.locationManager.stopUpdatingLocation()
                activeCall.reject("Timed out waiting for a location fix from iOS. Check that Location is enabled and try again.", "LOCATION_TIMEOUT")
            }
            self.locationTimeoutWork = timeout
            DispatchQueue.main.asyncAfter(deadline: .now() + 60, execute: timeout)
            self.locationManager.requestLocation()
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        finishLocation(location, accuracy: requestedAccuracyForLocationCall())
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard let call = pendingLocationCall else { return }
        pendingLocationCall = nil
        locationTimeoutWork?.cancel()
        locationTimeoutWork = nil
        call.reject("iOS could not obtain the device location: \(error.localizedDescription)", "LOCATION_UNAVAILABLE", error)
    }

    private func requestedAccuracyForLocationCall() -> String {
        // The pending call's accuracy is recorded separately so concurrent permission
        // requests cannot accidentally alter the location precision policy.
        return activeLocationAccuracy
    }
    private var activeLocationAccuracy = "coarse"

    private func finishLocation(_ location: CLLocation, accuracy: String) {
        guard let call = pendingLocationCall else { return }
        pendingLocationCall = nil
        locationTimeoutWork?.cancel()
        locationTimeoutWork = nil
        locationManager.stopUpdatingLocation()
        var latitude = location.coordinate.latitude
        var longitude = location.coordinate.longitude
        var accuracyMeters = max(0, location.horizontalAccuracy)
        if accuracy == "coarse" {
            latitude = (latitude * 100).rounded() / 100
            longitude = (longitude * 100).rounded() / 100
            accuracyMeters = max(accuracyMeters, 1000)
        }
        var result: [String: Any] = [
            "latitude": latitude,
            "longitude": longitude,
            "accuracyMeters": accuracyMeters,
            "timestampMs": location.timestamp.timeIntervalSince1970 * 1000,
            "provider": "corelocation"
        ]
        if accuracy == "precise" {
            if location.verticalAccuracy >= 0 { result["altitudeMeters"] = location.altitude }
            if location.speed >= 0 { result["speedMetersPerSecond"] = location.speed }
            if location.course >= 0 { result["bearingDegrees"] = location.course }
        }
        call.resolve(result)
    }

    @objc public func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("Could not open app settings.", "SETTINGS_UNAVAILABLE")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() }
                else { call.reject("Could not open app settings.", "SETTINGS_UNAVAILABLE") }
            }
        }
    }
}
