#pragma once

namespace opax {
struct ScrollBarLayout {
  static bool navigationBarHidden(bool requestedHidden, bool holdActive, bool ownerIsTop) {
    return requestedHidden || (holdActive && ownerIsTop);
  }

  // A content point appears at viewportOrigin + point - contentOffset.
  // Keep that screen position fixed when the viewport moves. Insets do not
  // enter this equation: a transparent bar can change them without moving it.
  static double offsetPreservingContent(double offset, double originBefore, double originAfter) {
    return offset + originAfter - originBefore;
  }
};

struct ScrollBarSample {
  double offset;
  double range;
};

class ScrollBarPosition {
 public:
  void captureRest(double insetTop, double viewportOrigin) {
    captured = true;
    restingOffset = -insetTop;
    originAtCapture = viewportOrigin;
  }

  void clearRest() { captured = false; }

  ScrollBarSample sample(double offset, double insetTop, double insetBottom,
                         double contentHeight, double viewportHeight, double viewportOrigin) const {
    // Offset preservation translates both the content and its resting point
    // with the viewport. A bar's new inset must not redefine "top" underneath
    // a stationary row: -65 + 82 stays 17 after the inset becomes 24.
    const double rest = captured
      ? ScrollBarLayout::offsetPreservingContent(restingOffset, originAtCapture, viewportOrigin)
      : -insetTop;
    // Use the same origin for the upper bound, so bottom-bounce clamping and
    // the top check continue to describe one coordinate system.
    return {offset - rest, contentHeight + insetBottom - viewportHeight - rest};
  }

 private:
  bool captured = false;
  double restingOffset = 0;
  double originAtCapture = 0;
};
}  // namespace opax
