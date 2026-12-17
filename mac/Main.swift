// A thin Mac window around the bundled page. It adds the open and save panels,
// opening files from Finder, and a check for unsaved edits. All save logic lives in the page.
import Cocoa
import WebKit

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    var ready = false
    var waiting: URL?

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        for name in ["save", "copy"] { config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: name) }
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
        add("SaveSwap", [("About SaveSwap", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("Hide SaveSwap", #selector(NSApplication.hide(_:)), "h"), ("Quit SaveSwap", #selector(NSApplication.terminate(_:)), "q")])
        add("File", [("Open Save or Folder…", #selector(openDocument(_:)), "o"), ("Close Window", #selector(NSWindow.performClose(_:)), "w")])
        add("Edit", [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Zoom", #selector(NSWindow.performZoom(_:)), "")])
        return main
    }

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

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
