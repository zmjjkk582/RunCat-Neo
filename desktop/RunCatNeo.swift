// RunCat Neo — macOS 桌面悬浮版
// 透明无边框置顶窗口，底部跑道上一位金色小人永不停歇地冲刺。
// 右键菜单：速度 / 缩放 / 残影 / 暂停 / 置顶 / 退出
import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var statusItem: NSStatusItem!
    var timer: Timer?
    var speed: Double = 1.0
    var scale: Int = 5
    var trail: Bool = true
    var paused: Bool = false
    var floating: Bool = true

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildWindow()
        buildStatusItem()
        startTimer()
    }

    func applicationWillTerminate(_ notification: Notification) {
        timer?.invalidate()
    }

    // MARK: - 窗口

    func buildWindow() {
        let screen = NSScreen.main ?? NSScreen.screens[0]
        let frame = screen.visibleFrame
        let w = frame.width
        let h = 220.0

        window = NSWindow(
            contentRect: NSRect(x: frame.minX, y: frame.minY, width: w, height: h),
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = false
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary]
        window.ignoresMouseEvents = true   // 不挡鼠标，桌面伴侣式存在
        window.isMovableByWindowBackground = false

        let config = WKWebViewConfiguration()
        config.suppressesIncrementalRendering = false

        webView = WKWebView(frame: NSRect(x: 0, y: 0, width: w, height: h), configuration: config)
        webView.setValue(false, forKey: "drawsBackground")   // 关闭默认白底
        webView.layer?.backgroundColor = NSColor.clear.cgColor
        webView.layer?.isOpaque = false
        webView.autoresizingMask = [.width, .height]
        webView.allowsLinkPreview = false
        window.contentView = webView

        // 载入页面（pet=1 → 透明宠物模式）
        if let url = Bundle.main.url(forResource: "index", withExtension: "html",
                                     subdirectory: "web") {
            var comps = URLComponents(url: url, resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "pet", value: "1")]
            webView.loadFileURL(comps.url!, allowingReadAccessTo: url.deletingLastPathComponent())
        } else {
            NSLog("RunCat Neo: 找不到 web/index.html")
        }
    }

    // MARK: - 菜单栏

    func buildStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.title = "🐱"
            button.toolTip = "RunCat Neo — 黄金小人冲刺"
        }
        statusItem.menu = buildMenu()
    }

    func buildMenu() -> NSMenu {
        let m = NSMenu()

        m.addItem(withTitle: "RunCat Neo — 黄金小人冲刺", action: nil, keyEquivalent: "")
        m.addItem(.separator())

        let speedItem = NSMenuItem(title: "速度", action: nil, keyEquivalent: "")
        let speedMenu = NSMenu()
        for (label, val) in [("慢 ×0.5", 0.5), ("标准 ×1", 1.0), ("快 ×2", 2.0), ("狂飙 ×3", 3.0)] {
            let it = NSMenuItem(title: label, action: #selector(setSpeed(_:)), keyEquivalent: "")
            it.target = self
            it.representedObject = val
            it.state = (val == speed) ? .on : .off
            speedMenu.addItem(it)
        }
        speedItem.submenu = speedMenu
        m.addItem(speedItem)

        let scaleItem = NSMenuItem(title: "尺寸", action: nil, keyEquivalent: "")
        let scaleMenu = NSMenu()
        for val in [3, 4, 5, 6, 8] {
            let it = NSMenuItem(title: "\(val)×", action: #selector(setScale(_:)), keyEquivalent: "")
            it.target = self
            it.representedObject = val
            it.state = (val == scale) ? .on : .off
            scaleMenu.addItem(it)
        }
        scaleItem.submenu = scaleMenu
        m.addItem(scaleItem)

        let trailItem = NSMenuItem(title: "残影", action: #selector(toggleTrail(_:)), keyEquivalent: "")
        trailItem.target = self
        trailItem.state = trail ? .on : .off
        m.addItem(trailItem)

        let pauseItem = NSMenuItem(title: "暂停", action: #selector(togglePause(_:)), keyEquivalent: "")
        pauseItem.target = self
        m.addItem(pauseItem)

        let floatItem = NSMenuItem(title: "窗口置顶", action: #selector(toggleFloating(_:)), keyEquivalent: "")
        floatItem.target = self
        floatItem.state = floating ? .on : .off
        m.addItem(floatItem)

        m.addItem(.separator())
        m.addItem(withTitle: "退出 RunCat Neo", action: #selector(quit), keyEquivalent: "q")
        return m
    }

    // MARK: - 动作

    @objc func setSpeed(_ sender: NSMenuItem) {
        speed = (sender.representedObject as? Double) ?? 1.0
        applySettings()
        rebuildMenu()
    }

    @objc func setScale(_ sender: NSMenuItem) {
        scale = (sender.representedObject as? Int) ?? 5
        applySettings()
        rebuildMenu()
    }

    @objc func toggleTrail(_ sender: NSMenuItem) {
        trail.toggle()
        applySettings()
        rebuildMenu()
    }

    @objc func togglePause(_ sender: NSMenuItem) {
        paused.toggle()
        applySettings()
        rebuildMenu()
    }

    @objc func toggleFloating(_ sender: NSMenuItem) {
        floating.toggle()
        window.level = floating ? .floating : .normal
        rebuildMenu()
    }

    @objc func quit() {
        NSApp.terminate(nil)
    }

    func rebuildMenu() {
        statusItem.menu = buildMenu()
    }

    /// 直接调用页面内的控制函数（不重载页面，冲刺不中断）
    func applySettings() {
        let js = """
        if (window.RunCatControl) {
          window.RunCatControl.setSpeed(\(speed));
          window.RunCatControl.setScale(\(scale));
          window.RunCatControl.setTrail(\(trail));
          window.RunCatControl.setPaused(\(paused));
        }
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: - 心跳（保证设置及时生效）

    func startTimer() {
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            // 页面加载完成后同步一次状态
            if self.webView.isLoading == false && !self.didSync {
                self.didSync = true
                self.applySettings()
            }
        }
        RunLoop.main.add(timer!, forMode: .common)
    }

    var didSync = false
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)   // 不显示在 Dock
app.run()
