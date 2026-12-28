import Foundation
import UniformTypeIdentifiers
import UIKit
import Capacitor

@objc(NativeZipPickerPlugin)
public class NativeZipPickerPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "NativeZipPickerPlugin"
    public let jsName = "NativeZipPicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickZip", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?
    private let maxArchiveBytes = 30 * 1024 * 1024

    @objc public func pickZip(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pendingCall == nil else {
                call.reject("A file selection is already in progress.", "PICKER_BUSY")
                return
            }
            guard let viewController = self.bridge?.viewController else {
                call.reject("The document picker is unavailable.", "PICKER_UNAVAILABLE")
                return
            }
            self.pendingCall = call
            let zipType = UTType(filenameExtension: "zip") ?? .archive
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [zipType, .data], asCopy: true)
            picker.delegate = self
            picker.allowsMultipleSelection = false
            viewController.present(picker, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let call = pendingCall
        pendingCall = nil
        call?.reject("No file selected.", "PICKER_CANCELLED")
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        guard let url = urls.first else {
            call.reject("No file selected.", "PICKER_CANCELLED")
            return
        }

        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let hasAccess = url.startAccessingSecurityScopedResource()
                defer { if hasAccess { url.stopAccessingSecurityScopedResource() } }
                let values = try url.resourceValues(forKeys: [.fileSizeKey, .nameKey, .contentTypeKey])
                if let size = values.fileSize, size > self.maxArchiveBytes {
                    throw NativeZipPickerError.archiveTooLarge
                }
                let data = try Data(contentsOf: url, options: [.mappedIfSafe])
                guard !data.isEmpty else { throw NativeZipPickerError.emptyFile }
                guard data.count <= self.maxArchiveBytes else { throw NativeZipPickerError.archiveTooLarge }
                let name = values.name ?? url.lastPathComponent
                let mime = values.contentType?.preferredMIMEType ?? "application/zip"
                DispatchQueue.main.async {
                    call.resolve(["name": name, "mimeType": mime, "size": data.count, "data": data.base64EncodedString()])
                }
            } catch {
                DispatchQueue.main.async {
                    if let pickerError = error as? NativeZipPickerError {
                        switch pickerError {
                        case .archiveTooLarge: call.reject("ZIP exceeds the 30 MB limit.", "ARCHIVE_TOO_LARGE")
                        case .emptyFile: call.reject("The selected document is empty (0 bytes).", "EMPTY_FILE")
                        }
                    } else {
                        call.reject("Could not read selected ZIP: \(error.localizedDescription)", "FILE_READ_ERROR", error)
                    }
                }
            }
        }
    }
}

private enum NativeZipPickerError: Error {
    case archiveTooLarge
    case emptyFile
}
