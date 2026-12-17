import ExpoModulesCore
import UIKit

/**
 Glasses plugged into the iPhone (USB-C) show up as an external screen.
 Without this, iOS mirrors the phone. With it, the glasses get their own
 window (landscape, full size), and the phone is free to show something else.
 */
final class GlassesScreen {
  static let shared = GlassesScreen()
  static let changed = Notification.Name("GlassesScreenChanged")

  private(set) var window: UIWindow?
  /// Holds the HUD on the glasses, scaled to fit their screen.
  private(set) var stage: UIView?

  var isConnected: Bool { window != nil }

  /// iOS 27: the glasses' own screen is only offered while a view controller has
  /// registered for it (before that, iOS just mirrors the phone).
  private var registration: AnyObject?
  private weak var registeredOn: UIViewController?

  func registerAccessory(on controller: UIViewController) {
    if registration != nil && registeredOn === controller { return }
    if #available(iOS 27.0, *) {
      let config = UISceneConfiguration(name: "Glasses", sessionRole: .windowExternalDisplayNonInteractive)
      config.delegateClass = GlassesSceneDelegate.self
      let accessory = UISceneAccessory.externalNonInteractive(sceneConfiguration: config)
      registration = controller.registerSceneAccessory(accessory)
      registeredOn = controller
    }
  }
  var size: CGSize { window?.bounds.size ?? .zero }

  func connect(_ window: UIWindow) {
    let stage = UIView()
    stage.backgroundColor = .black
    stage.clipsToBounds = true
    window.rootViewController?.view.addSubview(stage)
    self.window = window
    self.stage = stage
    NotificationCenter.default.post(name: GlassesScreen.changed, object: nil)
  }

  func disconnect() {
    window = nil
    stage = nil
    NotificationCenter.default.post(name: GlassesScreen.changed, object: nil)
  }
}

/// The scene iOS creates when glasses (or any external display) are connected.
@objc(GlassesSceneDelegate)
public class GlassesSceneDelegate: UIResponder, UIWindowSceneDelegate {
  public var window: UIWindow?

  public func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    guard let windowScene = scene as? UIWindowScene else { return }
    guard session.role == .windowExternalDisplayNonInteractive else { return }
    let window = UIWindow(windowScene: windowScene)
    window.isUserInteractionEnabled = false
    let root = UIViewController()
    root.view.backgroundColor = .black
    window.rootViewController = root
    window.isHidden = false
    self.window = window
    GlassesScreen.shared.connect(window)
  }

  public func sceneDidDisconnect(_ scene: UIScene) {
    window?.isHidden = true
    window = nil
    GlassesScreen.shared.disconnect()
  }
}

/**
 Wraps the HUD. While `active` is true and glasses are connected, this view
 (with everything inside it) is moved onto the glasses, scaled to fit.
 Otherwise it stays on the phone where React Native put it.
 */
public class GlassesHostView: ExpoView {
  var active = false { didSet { scheduleUpdate() } }
  /// The size the HUD is drawn at (1920 x 1080).
  var canvas = CGSize(width: 1920, height: 1080) { didSet { scheduleUpdate() } }

  private weak var homeSuperview: UIView?
  private var homeIndex = 0
  private var observer: NSObjectProtocol?
  private var pending = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    observer = NotificationCenter.default.addObserver(forName: GlassesScreen.changed, object: nil, queue: .main) { [weak self] _ in
      self?.scheduleUpdate()
    }
  }

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
  }

  public override func didMoveToSuperview() {
    super.didMoveToSuperview()
    scheduleUpdate()
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    // On the phone's own window: ask iOS for the glasses' screen (needed from iOS 27).
    if let w = window, w !== GlassesScreen.shared.window, let root = w.rootViewController {
      GlassesScreen.shared.registerAccessory(on: root)
    }
  }

  private func scheduleUpdate() {
    if pending { return }
    pending = true
    DispatchQueue.main.async { [weak self] in
      self?.pending = false
      self?.update()
    }
  }

  private var onGlasses: Bool {
    guard let stage = GlassesScreen.shared.stage else { return false }
    return superview === stage
  }

  private func update() {
    let screen = GlassesScreen.shared
    if active, let stage = screen.stage, let window = screen.window {
      if superview !== stage {
        if let parent = superview {
          homeSuperview = parent
          homeIndex = parent.subviews.firstIndex(of: self) ?? parent.subviews.count
        }
        removeFromSuperview()
        stage.addSubview(self)
      }
      // The stage is the HUD's size, centred and scaled to fill the glasses.
      let w = max(canvas.width, 1), h = max(canvas.height, 1)
      let bounds = window.bounds
      let scale = min(bounds.width / w, bounds.height / h)
      stage.transform = .identity
      stage.bounds = CGRect(x: 0, y: 0, width: w, height: h)
      stage.center = CGPoint(x: bounds.midX, y: bounds.midY)
      stage.transform = CGAffineTransform(scaleX: scale, y: scale)
      // React Native may have placed this view anywhere on the phone: pin it to the stage.
      self.transform = .identity
      self.frame = CGRect(x: 0, y: 0, width: w, height: h)
    } else if onGlasses || (superview == nil && homeSuperview != nil) {
      removeFromSuperview()
      if let home = homeSuperview {
        home.insertSubview(self, at: min(homeIndex, home.subviews.count))
      }
    }
  }
}

/**
 A live copy of what the glasses show, for the phone's own screen. It takes a
 picture of the glasses' screen about 15 times a second and shows it scaled to
 fit. Only runs while the glasses are connected and this view is on screen.
 */
public class GlassesMirrorView: ExpoView {
  private var link: CADisplayLink?
  private var shot: UIView?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      if link == nil {
        let l = CADisplayLink(target: self, selector: #selector(tick))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 10, maximum: 15, preferred: 15)
        l.add(to: .main, forMode: .common)
        link = l
      }
    } else {
      link?.invalidate()
      link = nil
      shot?.removeFromSuperview()
      shot = nil
    }
  }

  @objc private func tick() {
    guard let stage = GlassesScreen.shared.stage, GlassesScreen.shared.isConnected,
          stage.bounds.width > 0, bounds.width > 0 else {
      shot?.removeFromSuperview()
      shot = nil
      return
    }
    guard let copy = stage.snapshotView(afterScreenUpdates: false) else { return }
    let w = stage.bounds.width, h = stage.bounds.height
    let scale = min(bounds.width / w, bounds.height / h)
    copy.bounds = CGRect(x: 0, y: 0, width: w, height: h)
    copy.center = CGPoint(x: bounds.midX, y: bounds.midY)
    copy.transform = CGAffineTransform(scaleX: scale, y: scale)
    copy.isUserInteractionEnabled = false
    addSubview(copy)
    shot?.removeFromSuperview()
    shot = copy
  }
}

public class GlassesDisplayModule: Module {
  private var observer: NSObjectProtocol?

  private func info() -> [String: Any] {
    let s = GlassesScreen.shared
    return ["connected": s.isConnected, "width": Double(s.size.width), "height": Double(s.size.height)]
  }

  public func definition() -> ModuleDefinition {
    Name("GlassesDisplay")

    Events("onChange")

    Function("getState") { () -> [String: Any] in
      return self.info()
    }

    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(forName: GlassesScreen.changed, object: nil, queue: .main) { [weak self] _ in
        guard let self else { return }
        self.sendEvent("onChange", self.info())
      }
    }

    OnStopObserving {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }

    View(GlassesHostView.self) {
      Prop("active") { (view: GlassesHostView, active: Bool) in
        view.active = active
      }
      Prop("canvasWidth") { (view: GlassesHostView, w: Double) in
        view.canvas = CGSize(width: w, height: view.canvas.height)
      }
      Prop("canvasHeight") { (view: GlassesHostView, h: Double) in
        view.canvas = CGSize(width: view.canvas.width, height: h)
      }
    }
  }
}

/// The phone-side copy of the glasses' screen, as its own module so it has its own view.
public class GlassesMirrorModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GlassesMirror")
    View(GlassesMirrorView.self) {}
  }
}
