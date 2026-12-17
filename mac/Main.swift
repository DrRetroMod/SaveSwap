// A thin Mac window around the bundled page. It adds the open and save panels,
// opening files from Finder, updates, and a check for unsaved edits. All save logic lives in the page.
import Cocoa
import CryptoKit
import WebKit

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    var ready = false
    var waiting: URL?
    let updater = Updater()

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        for name in ["save", "copy", "update", "theme"] { config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: name) }
        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1080, height: 760), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "SaveSwap"
        window.minSize = NSSize(width: 420, height: 480)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("main")
        window.delegate = self
        NSApp.mainMenu = menu()
        let page = Bundle.main.url(forResource: "index", withExtension: "html")!
        web.loadFileURL(page, allowingReadAccessTo: page)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func menu() -> NSMenu {
        let main = NSMenu()
        func add(_ title: String, _ items: [(String, Selector, String)]) {
            let sub = NSMenu(title: title)
            for (name, action, key) in items { sub.addItem(withTitle: name, action: action, keyEquivalent: key) }
            let item = NSMenuItem(); item.submenu = sub; main.addItem(item)
        }
        add("SaveSwap", [("About SaveSwap", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("Check for Updates…", #selector(checkForUpdates(_:)), ""), ("Hide SaveSwap", #selector(NSApplication.hide(_:)), "h"), ("Quit SaveSwap", #selector(NSApplication.terminate(_:)), "q")])
        add("File", [("Open Save or Folder…", #selector(openDocument(_:)), "o"), ("Close Window", #selector(NSWindow.performClose(_:)), "w")])
        add("Edit", [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Zoom", #selector(NSWindow.performZoom(_:)), "")])
        return main
    }

    @objc func checkForUpdates(_ sender: Any?) { web.evaluateJavaScript("void checkUpdates()") }

    // Opening
    @objc func openDocument(_ sender: Any?) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.beginSheetModal(for: window) { if $0 == .OK, let url = panel.url { self.open(url) } }
    }
    func application(_ app: NSApplication, open urls: [URL]) { if let url = urls.first { if ready { open(url) } else { waiting = url } } }
    func open(_ url: URL) {
        do {
            if try url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory ?? false { return try openFolder(url) }
            let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
            guard size <= 200 << 20 else { return say("This file is too large to open this way. For an Xbox disk image, use the Open save button in the window.") }
            let data = try Data(contentsOf: url)
            web.callAsyncJavaScript("openSave(name, data)", arguments: ["name": url.lastPathComponent, "data": data.base64EncodedString()], in: nil, in: .page)
        } catch { say(error.localizedDescription) }
    }
    func openFolder(_ url: URL) throws {
        var list: [[String: String]] = []; var total = 0
        let root = url.resolvingSymlinksInPath().path + "/"; let keys: [URLResourceKey] = [.isRegularFileKey, .fileSizeKey]
        guard let walk = FileManager.default.enumerator(at: url, includingPropertiesForKeys: keys) else { return }
        for case let file as URL in walk {
            let info = try file.resourceValues(forKeys: Set(keys))
            guard info.isRegularFile == true else { continue }
            total += info.fileSize ?? 0
            guard total <= 200 << 20 else { return say("This folder is too large. Open just one game’s save folder.") }
            let path = file.resolvingSymlinksInPath().path
            guard path.hasPrefix(root) else { continue }
            list.append(["name": url.lastPathComponent + "/" + path.dropFirst(root.count), "data": try Data(contentsOf: file).base64EncodedString()])
        }
        web.callAsyncJavaScript("openSaveFolder(name, files)", arguments: ["name": url.lastPathComponent, "files": list], in: nil, in: .page)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { ready = true; if let url = waiting { waiting = nil; open(url) } }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // Saving and copying
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        if message.name == "copy", let text = message.body as? String {
            NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string)
            return replyHandler(true, nil)
        }
        if message.name == "theme", let mode = message.body as? String {
            NSApp.appearance = mode == "dark" ? NSAppearance(named: .darkAqua) : mode == "light" ? NSAppearance(named: .aqua) : nil
            return replyHandler(true, nil)
        }
        if message.name == "update", let command = message.body as? String {
            Task { @MainActor in
                let answer = await self.updater.run(command)
                replyHandler(String(data: (try? JSONSerialization.data(withJSONObject: answer)) ?? Data("{}".utf8), encoding: .utf8), nil)
            }
            return
        }
        guard let body = message.body as? [String: String], let name = body["name"], let data = body["data"].flatMap({ Data(base64Encoded: $0) }) else { return replyHandler(nil, "Bad message") }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.isExtensionHidden = false
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let url = panel.url else { return replyHandler(false, nil) }
            do { try data.write(to: url, options: .atomic); replyHandler(true, nil) } catch { self.say(error.localizedDescription); replyHandler(false, nil) }
        }
    }

    // Dialogs
    func say(_ text: String) { let a = NSAlert(); a.messageText = text; a.runModal() }
    func ask(_ text: String, _ yes: String) -> Bool {
        let a = NSAlert(); a.messageText = text; a.addButton(withTitle: yes); a.addButton(withTitle: "Cancel")
        return a.runModal() == .alertFirstButtonReturn
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) { completionHandler(ask(message, "Discard Edits")) }
    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        guard ready else { return .terminateNow }
        web.evaluateJavaScript("hasUnsavedEdits()") { dirty, _ in
            app.reply(toApplicationShouldTerminate: !(dirty as? Bool ?? false) || self.ask("You have edits that are not saved. Quit anyway?", "Quit"))
        }
        return .terminateLater
    }
}
extension App: NSWindowDelegate {
    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }
}

// Updates: asks GitHub for the newest release, downloads the Mac zip, checks it, swaps the app and opens it again.
struct Problem: LocalizedError { let errorDescription: String?; init(_ text: String) { errorDescription = text } }
@MainActor final class Updater {
    static let api = URL(string: "https://api.github.com/repos/DrRetroMod/SaveSwap/releases/latest")!
    static let files = "https://github.com/DrRetroMod/SaveSwap/releases/download/"
    struct Release: Decodable { let tag_name: String; let assets: [Asset] }
    struct Asset: Decodable { let name: String; let size: Int; let digest: String?; let browser_download_url: String }
    let prefs = UserDefaults.standard
    let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
    let session = URLSession(configuration: .ephemeral)
    var found: (version: String, asset: Asset)?

    func run(_ command: String) async -> [String: Any] {
        do {
            switch command {
            case "state": return ["check": prefs.object(forKey: "updateCheck") as? Bool ?? true, "auto": prefs.object(forKey: "updateAuto") as? Bool ?? true]
            case "check:on", "check:off": prefs.set(command == "check:on", forKey: "updateCheck")
            case "auto:on", "auto:off": prefs.set(command == "auto:on", forKey: "updateAuto")
            case "launch": if prefs.object(forKey: "updateCheck") as? Bool ?? true, abs(Date().timeIntervalSince1970 - prefs.double(forKey: "updateLast")) > 86400 { return try await check() }
            case "check": return try await check()
            case "install": return try await install()
            default: break
            }
            return [:]
        } catch { return ["error": error is URLError ? "GitHub could not be reached. Check your internet connection." : error.localizedDescription] }
    }
    func request(_ url: URL) -> URLRequest { var r = URLRequest(url: url, timeoutInterval: 60); r.setValue("SaveSwap", forHTTPHeaderField: "User-Agent"); return r }
    func answered(_ r: URLResponse) throws { let code = (r as? HTTPURLResponse)?.statusCode ?? 0; if code != 200 { throw Problem("GitHub answered with error \(code). Try again later.") } }
    func check() async throws -> [String: Any] {
        let (data, response) = try await session.data(for: request(Updater.api)); try answered(response)
        guard let release = try? JSONDecoder().decode(Release.self, from: data) else { throw Problem("The answer from GitHub could not be read.") }
        let version = release.tag_name.hasPrefix("v") ? String(release.tag_name.dropFirst()) : release.tag_name
        guard version.range(of: #"^\d{1,4}\.\d{1,4}\.\d{1,4}$"#, options: .regularExpression) != nil else { throw Problem("The newest release has no usable version number.") }
        prefs.set(Date().timeIntervalSince1970, forKey: "updateLast")
        let newer = version.compare(current, options: .numeric) == .orderedDescending
        let asset = release.assets.first { $0.name == "SaveSwap-\(version)-mac.zip" && $0.browser_download_url.hasPrefix(Updater.files) && $0.digest?.hasPrefix("sha256:") == true }
        found = newer ? asset.map { (version, $0) } : nil
        return ["version": version, "newer": newer, "size": asset?.size ?? 0]
    }
    func install() async throws -> [String: Any] {
        guard let found, let url = URL(string: found.asset.browser_download_url) else { throw Problem("This release has no update for the Mac yet. Try again later.") }
        let fm = FileManager.default; let app = try place()
        let (file, response) = try await session.download(for: request(url)); defer { try? fm.removeItem(at: file) }; try answered(response)
        let data = try Data(contentsOf: file)
        guard "sha256:" + SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == found.asset.digest else { throw Problem("The download is damaged, so nothing was changed. Try again.") }
        let room = try fm.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: app, create: true); defer { try? fm.removeItem(at: room) }
        let new = room.appendingPathComponent("SaveSwap.app")
        guard await tool("/usr/bin/ditto", ["-x", "-k", file.path, room.path]), await tool("/usr/bin/codesign", ["--verify", "--deep", "--strict", new.path]),
              let info = NSDictionary(contentsOf: new.appendingPathComponent("Contents/Info.plist")), info["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier, info["CFBundleShortVersionString"] as? String == found.version
        else { throw Problem("The update does not hold what it should, so nothing was changed.") }
        if let least = info["LSMinimumSystemVersion"] as? String { let v = ProcessInfo.processInfo.operatingSystemVersion; if least.compare("\(v.majorVersion).\(v.minorVersion)", options: .numeric) == .orderedDescending { throw Problem("This update needs macOS \(least) or later.") } }
        if fm.fileExists(atPath: app.path) { _ = try fm.replaceItemAt(app, withItemAt: new) } else { try fm.moveItem(at: new, to: app) }
        let again = Process(); again.executableURL = URL(fileURLWithPath: "/bin/sh") // waits for this copy to close, then opens the new one. For a moment macOS may still list the closed copy as running and only try to show that one, so -n asks for a new one
        again.arguments = ["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; sleep 0.5; /usr/bin/open -n \"$2\" || { sleep 2; /usr/bin/open \"$2\"; }", "sh", String(ProcessInfo.processInfo.processIdentifier), app.path]; try again.run()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NSApp.terminate(nil) }
        return ["done": "Restarting…"]
    }
    /// Where the new version goes: over this copy, or into Applications if macOS runs this copy from a place that cannot change.
    func place() throws -> URL {
        let fm = FileManager.default; let own = Bundle.main.bundleURL
        if !own.path.contains("/AppTranslocation/"), fm.isWritableFile(atPath: own.deletingLastPathComponent().path), fm.isWritableFile(atPath: own.path) { return own }
        let home = fm.homeDirectoryForCurrentUser.appendingPathComponent("Applications"); try? fm.createDirectory(at: home, withIntermediateDirectories: true)
        for folder in [URL(fileURLWithPath: "/Applications"), home] where fm.isWritableFile(atPath: folder.path) {
            let spot = folder.appendingPathComponent("SaveSwap.app")
            if !fm.fileExists(atPath: spot.path) || (Bundle(url: spot)?.bundleIdentifier == Bundle.main.bundleIdentifier && fm.isWritableFile(atPath: spot.path)) { return spot }
        }
        throw Problem("This account may not change the Applications folder, so the update could not be installed.")
    }
    func tool(_ path: String, _ args: [String]) async -> Bool {
        await withCheckedContinuation { done in
            let p = Process(); p.executableURL = URL(fileURLWithPath: path); p.arguments = args; p.standardError = FileHandle.nullDevice; p.standardOutput = FileHandle.nullDevice
            p.terminationHandler = { done.resume(returning: $0.terminationStatus == 0) }
            do { try p.run() } catch { p.terminationHandler = nil; done.resume(returning: false) }
        }
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
