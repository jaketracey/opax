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
}  // namespace opax
