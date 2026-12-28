import Foundation
import Capacitor

@objc(NativeHttpPlugin)
public class NativeHttpPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeHttpPlugin"
    public let jsName = "NativeHttp"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    @objc public func request(_ call: CAPPluginCall) {
        guard let rawURL = call.getString("url"), !rawURL.isEmpty else {
            call.reject("A valid request URL is required.", "INVALID_URL")
            return
        }
        let method = (call.getString("method") ?? "GET").uppercased()
        let body = call.getString("body")
        let timeoutMs = call.getInt("timeoutMs") ?? 20000
        let allowAnyHttps = call.getBool("allowAnyHttps") ?? false
        let rawHeaders = call.getObject("headers") ?? [:]
        guard rawHeaders.count <= 32 else {
            call.reject("Too many request headers.", "INVALID_HEADERS")
            return
        }
        var headers: [String: String] = [:]
        for (name, value) in rawHeaders {
            guard let text = value as? String else {
                call.reject("Header values must be strings.", "INVALID_HEADERS")
                return
            }
            headers[name] = text
        }
        let rawAllowedHosts = call.getArray("allowedHosts") ?? []
        guard let hostList = rawAllowedHosts as? [String] else {
            call.reject("Permitted hosts must be a list of host names.", "INVALID_REQUEST")
            return
        }
        let allowedHosts = Set(hostList.map { $0.lowercased() })

        do {
            try NativeHTTPClient.validateRequest(url: rawURL, method: method, headers: headers, body: body, timeoutMs: timeoutMs, allowedHosts: allowedHosts, allowAnyHttps: allowAnyHttps)
        } catch let error as NativeHTTPError {
            call.reject(error.message, error.code)
            return
        } catch {
            call.reject("The HTTP request was invalid.", "INVALID_REQUEST")
            return
        }

        NativeHTTPClient.execute(url: rawURL, method: method, headers: headers, body: body, timeoutMs: timeoutMs, allowedHosts: allowedHosts, allowAnyHttps: allowAnyHttps) { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let response): call.resolve(response)
                case .failure(let error as NativeHTTPError): call.reject(error.message, error.code, error)
                case .failure: call.reject("The HTTPS request could not be completed.", "NETWORK_ERROR")
                }
            }
        }
    }
}

private struct NativeHTTPError: Error {
    let code: String
    let message: String
    init(_ code: String, _ message: String) { self.code = code; self.message = message }
}

private final class NativeHTTPHop: NSObject, URLSessionDataDelegate, URLSessionTaskDelegate {
    private let maxResponseBytes = 2 * 1024 * 1024
    private var response: HTTPURLResponse?
    private var data = Data()
    private var redirectURL: URL?
    private var overflow = false
    private var completion: ((Result<(Int, [String: [String]], String, URL?), Error>) -> Void)?
    private var session: URLSession?

    func run(request: URLRequest, completion: @escaping (Result<(Int, [String: [String]], String, URL?), Error>) -> Void) {
        self.completion = completion
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
        session?.dataTask(with: request).resume()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        redirectURL = request.url
        completionHandler(nil) // Never follow redirects without re-validating the next URL.
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse else {
            completionHandler(.cancel)
            finish(.failure(NativeHTTPError("NETWORK_ERROR", "The server returned an invalid HTTP response.")))
            return
        }
        self.response = http
        if let expected = http.value(forHTTPHeaderField: "Content-Length"), let count = Int(expected), count > maxResponseBytes {
            overflow = true
            completionHandler(.cancel)
            finish(.failure(NativeHTTPError("RESPONSE_TOO_LARGE", "The server response exceeds the 2 MiB limit.")))
            return
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive chunk: Data) {
        guard !overflow else { return }
        if data.count + chunk.count > maxResponseBytes {
            overflow = true
            dataTask.cancel()
            finish(.failure(NativeHTTPError("RESPONSE_TOO_LARGE", "The server response exceeds the 2 MiB limit.")))
            return
        }
        data.append(chunk)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if overflow { return }
        if let error {
            let nsError = error as NSError
            if nsError.code == NSURLErrorTimedOut {
                finish(.failure(NativeHTTPError("NETWORK_TIMEOUT", "The HTTPS request timed out.")))
            } else {
                finish(.failure(NativeHTTPError("NETWORK_ERROR", "The HTTPS request could not be completed.")))
            }
            return
        }
        guard let response else {
            finish(.failure(NativeHTTPError("NETWORK_ERROR", "The server returned an invalid HTTP response.")))
            return
        }
        var headers: [String: [String]] = [:]
        for (key, value) in response.allHeaderFields {
            guard let name = key as? String else { continue }
            let lower = name.lowercased()
            if headers.count >= 64 && headers[lower] == nil { continue }
            let text = String(describing: value)
            headers[lower] = [String(text.prefix(4096))]
        }
        finish(.success((response.statusCode, headers, String(data: data, encoding: .utf8) ?? String(decoding: data, as: UTF8.self), redirectURL)))
    }

    private func finish(_ result: Result<(Int, [String: [String]], String, URL?), Error>) {
        guard let completion else { return }
        self.completion = nil
        session?.invalidateAndCancel()
        session = nil
        completion(result)
    }
}

private enum NativeHTTPClient {
    private static let maxRedirects = 5
    private static let maxRequestBytes = 1024 * 1024
    private static let restrictedHeaders: Set<String> = ["host", "connection", "content-length", "transfer-encoding", "proxy-authorization", "proxy-connection", "upgrade", "accept-encoding"]

    static func validateRequest(url: String, method: String, headers: [String: String], body: String?, timeoutMs: Int, allowedHosts: Set<String>, allowAnyHttps: Bool) throws {
        guard url.count <= 8192, !url.isEmpty else { throw NativeHTTPError("INVALID_URL", "A valid request URL is required.") }
        guard method == "GET" || method == "POST" else { throw NativeHTTPError("INVALID_METHOD", "Only GET and POST are supported.") }
        guard (1000...30000).contains(timeoutMs) else { throw NativeHTTPError("INVALID_TIMEOUT", "Timeout must be between 1000 and 30000 ms.") }
        guard headers.count <= 32 else { throw NativeHTTPError("INVALID_HEADERS", "Too many request headers.") }
        if method == "GET" && body != nil { throw NativeHTTPError("INVALID_BODY", "GET requests cannot include a body.") }
        if let body, body.lengthOfBytes(using: .utf8) > maxRequestBytes { throw NativeHTTPError("INVALID_BODY", "Request body exceeds the 1 MiB limit.") }
        for (name, value) in headers {
            let validName = name.range(of: "^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$", options: .regularExpression) != nil
            guard validName, value.count <= 8192, !value.contains("\r"), !value.contains("\n"), !value.contains("\0") else {
                throw NativeHTTPError("INVALID_HEADERS", "A request header is invalid.")
            }
            guard !restrictedHeaders.contains(name.lowercased()) else { throw NativeHTTPError("INVALID_HEADERS", "A restricted request header was supplied.") }
        }
        _ = try validateURL(url, allowedHosts: allowedHosts, allowAnyHttps: allowAnyHttps)
        for host in allowedHosts {
            guard host.count <= 253, host.range(of: "^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$", options: .regularExpression) != nil else {
                throw NativeHTTPError("INVALID_REQUEST", "A permitted host is invalid.")
            }
        }
    }

    static func execute(url rawURL: String, method initialMethod: String, headers initialHeaders: [String: String], body initialBody: String?, timeoutMs: Int, allowedHosts: Set<String>, allowAnyHttps: Bool, completion: @escaping (Result<[String: Any], Error>) -> Void) {
        let deadline = Date().addingTimeInterval(Double(timeoutMs) / 1000)
        func hop(_ raw: String, _ method: String, _ headers: [String: String], _ body: String?, _ redirects: Int) {
            do {
                let url = try validateURL(raw, allowedHosts: allowedHosts, allowAnyHttps: allowAnyHttps)
                let remaining = deadline.timeIntervalSinceNow
                guard remaining > 0 else { throw NativeHTTPError("NETWORK_TIMEOUT", "The HTTPS request timed out.") }
                var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: remaining)
                request.httpMethod = method
                request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
                for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
                if method == "POST", let body {
                    request.httpBody = Data(body.utf8)
                    if !headers.keys.contains(where: { $0.caseInsensitiveCompare("Content-Type") == .orderedSame }) {
                        request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
                    }
                }
                NativeHTTPHop().run(request: request) { result in
                    switch result {
                    case .failure(let error): completion(.failure(error))
                    case .success(let (status, responseHeaders, responseBody, redirectURL)):
                        guard (301...303).contains(status) || status == 307 || status == 308 else {
                            completion(.success(["status": status, "ok": (200...299).contains(status), "headers": responseHeaders, "body": responseBody, "redirectCount": redirects]))
                            return
                        }
                        guard redirects < maxRedirects else { completion(.failure(NativeHTTPError("TOO_MANY_REDIRECTS", "The server redirected too many times."))); return }
                        guard let target = redirectURL else { completion(.failure(NativeHTTPError("INVALID_REDIRECT", "The server returned a redirect without a destination."))); return }
                        let validated: URL
                        do { validated = try validateURL(target.absoluteString, allowedHosts: allowedHosts, allowAnyHttps: allowAnyHttps) }
                        catch let error as NativeHTTPError {
                            if error.code == "PERMISSION_DENIED" { completion(.failure(NativeHTTPError("REDIRECT_DENIED", "The server redirected to a host this module is not permitted to access."))) }
                            else { completion(.failure(NativeHTTPError("INVALID_REDIRECT", "The server returned an unsafe redirect destination."))) }
                            return
                        } catch { completion(.failure(NativeHTTPError("INVALID_REDIRECT", "The server returned an unsafe redirect destination."))); return }
                        let sameHost = url.host?.caseInsensitiveCompare(validated.host ?? "") == .orderedSame
                        var nextMethod = method
                        var nextBody = body
                        var nextHeaders = headers
                        if (status == 301 || status == 302 || status == 303) && method == "POST" {
                            nextMethod = "GET"
                            nextBody = nil
                            nextHeaders = nextHeaders.filter { !["content-type", "content-length"].contains($0.key.lowercased()) }
                        }
                        if !sameHost {
                            nextHeaders = nextHeaders.filter { key, _ in ["accept", "content-type"].contains(key.lowercased()) && nextBody != nil && nextMethod == "POST" || key.caseInsensitiveCompare("Accept") == .orderedSame }
                        }
                        hop(validated.absoluteString, nextMethod, nextHeaders, nextBody, redirects + 1)
                    }
                }
            } catch { completion(.failure(error)) }
        }
        hop(rawURL, initialMethod, initialHeaders, initialBody, 0)
    }

    private static func validateURL(_ raw: String, allowedHosts: Set<String>, allowAnyHttps: Bool) throws -> URL {
        guard let components = URLComponents(string: raw), let scheme = components.scheme?.lowercased(), scheme == "https", let host = components.host?.lowercased(), !host.isEmpty,
              components.user == nil, components.password == nil, components.fragment == nil,
              components.port == nil || components.port == 443,
              !host.hasSuffix("."), !host.hasPrefix("["), host.range(of: "^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$", options: .regularExpression) == nil,
              let url = components.url else {
            throw NativeHTTPError("INVALID_URL", "Only standard-port HTTPS URLs without credentials or fragments are allowed.")
        }
        guard allowAnyHttps || allowedHosts.contains(host) else { throw NativeHTTPError("PERMISSION_DENIED", "This module has not been granted network access to that host.") }
        return url
    }
}
