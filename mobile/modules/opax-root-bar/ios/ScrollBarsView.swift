import ExpoModulesCore
import GameController
import UIKit

// CADisplayLink retains its target. The proxy lets an unmounted Fabric view
// deallocate even if it never receives another didMoveToWindow callback.
@MainActor
private final class ScrollBarsTick: NSObject {
  weak var view: ScrollBarsView?
  @objc func tick(_ link: CADisplayLink) {
    guard let view else { link.invalidate(); return }
    view.tick(link.timestamp)
  }
}

@MainActor
final class ScrollBarsView: ExpoView {
  private static weak var owner: ScrollBarsView?
  var active = false { didSet { updateActivity() } }
  var headerShown = true { didSet { updateActivity() } }
  private var link: CADisplayLink?
  private var notifications: [NSObjectProtocol] = []
  private var scrolls: [UIScrollView] = []
  private weak var currentScroll: UIScrollView?
  private weak var controller: UIViewController?
  private weak var navigation: UINavigationController?
  private weak var tabs: UITabBarController?
  private let direction = OpaxScrollBarDirection()
  private var animator: UIViewPropertyAnimator?
  private var barsAreHidden = false
  private var collapsed = false
  private var keyboard = false
  private var editing = false
  private var lastScan: CFTimeInterval = -1
  private var lastSize = CGSize.zero
  private var lastWindowSize = CGSize.zero
  private var layoutChanging = false
  private var generation = 0
  private var chrome: [UIView] = []
  private var originalExtendedLayout: UIRectEdge = []
  private var originalIncludesOpaque = false
  private var restoreMinimization: (() -> Void)?
  private var originalHidesOnSwipe = false
  private var barsHiddenOverride: Bool?

  static func revealCurrent() { owner?.reveal() }
  static func stopCurrent() { owner?.stop() }

  func setHiddenOverride(_ value: Bool?) {
    barsHiddenOverride = value
    if let value { setBarsHidden(value) }
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    // Keep the wrapper itself out of the accessibility tree. Its children
    // remain accessible and UIKit retains ownership of the bar elements.
    isAccessibilityElement = false
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    updateActivity()
  }

  private func updateActivity() {
    guard active, headerShown, window != nil else { stop(); return }
    guard link == nil else { return }
    Self.owner?.stop()
    Self.owner = self
    generation += 1
    layoutChanging = false
    keyboard = false
    editing = hasTextFocus(window)
    direction.reset(at: 0, range: 0, minimum: 0)
    lastScan = -1
    let proxy = ScrollBarsTick()
    proxy.view = self
    let display = CADisplayLink(target: proxy, selector: #selector(ScrollBarsTick.tick(_:)))
    // UIKit reads offsets on its display clock. No scroll events cross the
    // bridge, and no UIScrollView/RN/sheet gesture delegate is replaced.
    display.add(to: .main, forMode: .common)
    link = display
    let center = NotificationCenter.default
    let changes: [Notification.Name] = [
      UIAccessibility.voiceOverStatusDidChangeNotification,
      UIAccessibility.switchControlStatusDidChangeNotification,
      UIAccessibility.reduceMotionStatusDidChangeNotification,
      UIApplication.didBecomeActiveNotification,
      UITextField.textDidBeginEditingNotification, UITextField.textDidEndEditingNotification,
      UITextView.textDidBeginEditingNotification, UITextView.textDidEndEditingNotification,
      UIResponder.keyboardWillShowNotification, UIResponder.keyboardWillHideNotification
    ]
    notifications = changes.map { name in
      center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
        MainActor.assumeIsolated {
          guard let self else { return }
          if note.name == UIResponder.keyboardWillShowNotification { self.keyboard = true }
          if note.name == UIResponder.keyboardWillHideNotification { self.keyboard = false }
          self.editing = self.hasTextFocus(self.window)
          // Resuming, editing, keyboard and accessibility changes all start
          // visible. Ending editing never restores a previously hidden state.
          self.reveal()
        }
      }
    }
  }

  private func stop() {
    guard link != nil else { return }
    link?.invalidate()
    link = nil
    notifications.forEach { NotificationCenter.default.removeObserver($0) }
    notifications.removeAll()
    if Self.owner === self {
      if let navigation { OpaxScrollBarVisibilityGuard.clear(navigation: navigation, host: self) }
      reveal(animated: false)
      controller?.edgesForExtendedLayout = originalExtendedLayout
      controller?.extendedLayoutIncludesOpaqueBars = originalIncludesOpaque
      navigation?.hidesBarsOnSwipe = originalHidesOnSwipe
      restoreMinimization?()
      Self.owner = nil
    }
    scrolls.removeAll()
    currentScroll = nil
    controller = nil
    navigation = nil
    tabs = nil
    chrome.removeAll()
    restoreMinimization = nil
  }

  private var blocked: Bool {
    // UIKit has no public Full Keyboard Access status getter. Keeping bars
    // visible for every connected hardware keyboard covers that mode too,
    // including a focused field with its software keyboard dismissed.
    direction.keepVisible(voiceOver: UIAccessibility.isVoiceOverRunning,
      switchControl: UIAccessibility.isSwitchControlRunning,
      keyboardAccess: GCKeyboard.coalesced != nil, textFocus: editing, keyboard: keyboard)
  }

  private func hasTextFocus(_ view: UIView?) -> Bool {
    guard let view else { return false }
    if view.isFirstResponder && view is UITextInput { return true }
    return view.subviews.contains { hasTextFocus($0) }
  }

  private func descendants(_ view: UIView, visit: (UIView) -> Void) {
    visit(view)
    for child in view.subviews { descendants(child, visit: visit) }
  }

  private func resolveController() {
    guard controller == nil else { return }
    var responder: UIResponder? = self
    while let next = responder {
      if let owner = next as? UIViewController {
        controller = owner
        navigation = owner.navigationController
        tabs = owner.tabBarController
        originalExtendedLayout = owner.edgesForExtendedLayout
        originalIncludesOpaque = owner.extendedLayoutIncludesOpaqueBars
        // Even solid-bar lists extend behind the returning chrome. UIKit's
        // adjusted insets still protect the first/last row at rest.
        owner.edgesForExtendedLayout = .all
        owner.extendedLayoutIncludesOpaqueBars = true
        originalHidesOnSwipe = navigation?.hidesBarsOnSwipe ?? false
        navigation?.hidesBarsOnSwipe = false
#if OPAX_BAR_MINIMIZATION
        if #available(iOS 27, *) {
          let previous = owner.navigationItem.navigationBarMinimization
          owner.navigationItem.navigationBarMinimization.minimizationBehavior = .never
          restoreMinimization = { [weak owner] in owner?.navigationItem.navigationBarMinimization = previous }
        }
#endif
        break
      }
      responder = next.next
    }
  }

  fileprivate func tick(_ time: CFTimeInterval) {
    guard Self.owner === self, active, window != nil else { return }
    resolveController()
    guard let controller, let navigation,
      navigation.topViewController === controller,
      controller.presentedViewController == nil else {
      reveal(animated: false)
      return
    }
    // A newly mounted skeleton/list, a second pane, or a replaced list is
    // discovered automatically. The inexpensive per-frame path reads only
    // existing scroll views; tree discovery runs four times a second.
    if lastScan < 0 || time - lastScan >= 0.25 {
      lastScan = time
      var found: [UIScrollView] = []
      var fades: [UIView] = []
      descendants(self) { view in
        if let scroll = view as? UIScrollView,
          scroll.isScrollEnabled, !scroll.alwaysBounceHorizontal,
          scroll.maximumZoomScale <= 1, scroll.bounds.height > 0 {
          found.append(scroll)
        }
        if view.accessibilityIdentifier == "opax-scroll-bar-fade" { fades.append(view) }
      }
      scrolls = found
      let previousChrome = chrome
      chrome = [navigation.navigationBar] + (tabs.map { [$0.tabBar] } ?? []) + fades
      if let parent = navigation.navigationBar.superview {
        chrome += parent.subviews.filter { $0 is SolidBarBacking }
      }
      editing = hasTextFocus(window)
      // A fade/backing mounted while hidden must not cover full-height content.
      if barsAreHidden {
        chrome.filter { view in !previousChrome.contains { $0 === view } }
          .forEach { $0.alpha = 0; $0.isUserInteractionEnabled = false }
      }
    }
    if lastWindowSize != window?.bounds.size {
      lastWindowSize = window?.bounds.size ?? .zero
      reveal()
    }
    if lastSize != bounds.size {
      lastSize = bounds.size
      if !layoutChanging && !collapsed { reveal() }
      rebase()
    }
    if blocked { reveal(); return }
    let visible = scrolls.filter { $0.window != nil && !$0.isHidden && $0.alpha > 0 }
    let moving = visible.first { $0.isDragging || $0.isDecelerating }
    let primary = visible.max { $0.bounds.width * $0.bounds.height < $1.bounds.width * $1.bounds.height }
    guard let scroll = moving ?? (visible.first { $0 === currentScroll }) ?? primary else {
      reveal()
      return
    }
    if currentScroll !== scroll {
      currentScroll = scroll
      reveal()
    }
    guard !layoutChanging else { rebase(); return }
    let sample = scrollSample(scroll)
    let next = direction.update(at: sample.offset, range: sample.range, minimum: sample.minimum,
      userDriven: scroll.isDragging || scroll.isDecelerating,
      blocked: !direction.contentOverflows(scroll.contentSize.height, viewport: scroll.bounds.height),
      collapseAllowed: collapseAllowed(sample))
    setBarsHidden(barsHiddenOverride ?? next)
  }

  private func scrollSample(_ scroll: UIScrollView) -> OpaxScrollBarSample {
    let inset = scroll.adjustedContentInset
    return direction.sample(offset: scroll.contentOffset.y,
      insetTop: inset.top, insetBottom: inset.bottom,
      contentHeight: scroll.contentSize.height, viewportHeight: scroll.bounds.height,
      viewportOrigin: scroll.convert(scroll.bounds, to: window).minY)
  }

  private func topSpaceToRemove() -> CGFloat {
    if collapsed { return 0 }
    guard let window, let content = controller?.viewIfLoaded,
      let container = tabs?.viewIfLoaded ?? navigation?.viewIfLoaded else { return .infinity }
    // Include both top-aligned tabs and the navigation bar, whether UIKit
    // reserves their space in the view's frame or in its safe-area inset.
    // Using the container's physical top also works inside a presented sheet.
    return CGFloat(direction.removableTopSpace(contentOrigin: content.convert(content.bounds, to: window).minY,
      contentInset: content.safeAreaInsets.top, containerOrigin: container.convert(container.bounds, to: window).minY,
      systemTop: window.bounds.minY + window.safeAreaInsets.top))
  }

  private func collapseAllowed(_ sample: OpaxScrollBarSample) -> Bool {
    direction.canCollapse(at: sample.offset, range: sample.range, removableTopSpace: topSpaceToRemove())
  }

  private func rebase() {
    if let scroll = currentScroll {
      let sample = scrollSample(scroll)
      direction.rebase(at: sample.offset, range: sample.range, minimum: sample.minimum)
    }
  }

  private func resetDirection() {
    if let scroll = currentScroll {
      let sample = scrollSample(scroll)
      direction.reset(at: sample.offset, range: sample.range, minimum: sample.minimum)
    } else {
      direction.reset(at: 0, range: 0, minimum: 0)
    }
  }

  private func reveal(animated: Bool = true) {
    setBarsHidden(false, animated: animated)
    resetDirection()
  }

  func setBarsHidden(_ requested: Bool, animated: Bool = true) {
    let eligible = currentScroll.map { scroll in
      let sample = scrollSample(scroll)
      return direction.canHide(at: sample.offset, range: sample.range) &&
        direction.contentOverflows(scroll.contentSize.height, viewport: scroll.bounds.height) &&
        collapseAllowed(sample)
    } ?? false
    let next = requested && !blocked && eligible
    guard Self.owner === self, next != barsAreHidden || (!animated && animator != nil) else { return }
    barsAreHidden = next
    generation += 1
    let token = generation
    animator?.stopAnimation(true)
    animator = nil
    // Disable hit testing at fade-out start, including the backing wrappers.
    chrome.forEach {
      $0.isUserInteractionEnabled = !next && !($0 is SolidBarBacking) && $0.accessibilityIdentifier != "opax-scroll-bar-fade"
      if $0 is UINavigationBar || $0 is UITabBar { $0.accessibilityElementsHidden = next }
    }
    if !next && collapsed { setCollapsed(false) }
    if !next { resetDirection() }
    let changes: () -> Void = { [weak self] in self?.chrome.forEach { $0.alpha = next ? 0 : 1 } }
    let finish = { [weak self] in
      guard let self, self.generation == token, Self.owner === self else { return }
      self.animator = nil
      if next {
        // The reader or UIKit may have moved during the crossfade. Recheck
        // before changing layout; never create a new top-overscroll state.
        guard let scroll = self.currentScroll, self.collapseAllowed(self.scrollSample(scroll)) else {
          self.reveal()
          return
        }
        self.setCollapsed(true)
      }
    }
    guard animated else { changes(); finish(); return }
    // Crossfade only: no transforms or sliding, including Reduce Motion.
    let animation = UIViewPropertyAnimator(duration: UIAccessibility.isReduceMotionEnabled ? 0.08 : 0.2, curve: .easeOut, animations: changes)
    animation.addCompletion { position in if position == .end { finish() } }
    animator = animation
    animation.startAnimation()
  }

  private func setCollapsed(_ value: Bool) {
    guard let navigation else { return }
    collapsed = value
    layoutChanging = true
    // UIScrollView.bounds.origin is its content offset. Converting the bounds
    // (not CGPoint.zero) measures the viewport in window coordinates.
    let positions = scrolls.filter { $0.window != nil && $0.window === window }.map { scroll in
      (scroll: scroll, offset: scroll.contentOffset, origin: scroll.convert(scroll.bounds, to: window).origin)
    }
    let token = generation
    // UIKit owns the actual bar containers, including both Duo capsules.
    // Alpha alone would leave their safe-area strip reserving screen space.
    UIView.performWithoutAnimation {
      if value, headerShown, navigation.topViewController === controller, let controller {
        OpaxScrollBarVisibilityGuard.hold(navigation: navigation, screen: controller, host: self)
      } else {
        OpaxScrollBarVisibilityGuard.clear(navigation: navigation, host: self)
      }
      if headerShown && navigation.topViewController === controller {
        navigation.setNavigationBarHidden(value, animated: false)
      }
      tabs?.setTabBarHidden(value, animated: false)
      navigation.view.layoutIfNeeded()
      tabs?.view.layoutIfNeeded()
      for position in positions where position.scroll.window === window {
        let scroll = position.scroll
        let origin = scroll.convert(scroll.bounds, to: window).origin
        let offset = CGPoint(
          x: direction.offsetPreservingContent(position.offset.x, originBefore: position.origin.x, originAfter: origin.x),
          y: direction.offsetPreservingContent(position.offset.y, originBefore: position.origin.y, originAfter: origin.y))
        // UIKit may adjust the offset itself as safe-area insets change.
        // Restore the visible content anchor, but do not stop momentum by
        // issuing a redundant setContentOffset on transparent-bar screens.
        if abs(scroll.contentOffset.x - offset.x) > 0.01 || abs(scroll.contentOffset.y - offset.y) > 0.01 {
          scroll.setContentOffset(offset, animated: false)
        }
      }
    }
    rebase()
    // Header-height/safe-area updates may finish in the next Fabric layout.
    // Rebase the tracker there without rewinding a frame of user scrolling.
    DispatchQueue.main.async { [weak self] in
      guard let self, self.generation == token, Self.owner === self else { return }
      self.rebase()
      self.layoutChanging = false
    }
  }
}
