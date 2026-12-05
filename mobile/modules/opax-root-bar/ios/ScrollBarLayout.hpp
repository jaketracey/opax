#pragma once
#include "ScrollBarDirection.hpp"

namespace opax {
struct ScrollBarSample {
  double offset;
  double range;
  double minimum;
};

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
  static ScrollBarSample sample(double offset, double insetTop, double insetBottom,
                                double contentHeight, double viewportHeight, double viewportOrigin) {
    // One top: raw + CURRENT adjusted inset. minimum expresses that same top
    // in movement coordinates, so minimum + offset == raw - viewportOrigin.
    return {offset + insetTop, contentHeight + insetTop + insetBottom - viewportHeight,
      -insetTop - viewportOrigin};
  }

  static bool canCollapse(double offset, double range, double removableTopSpace) {
    if (!std::isfinite(removableTopSpace)) return false;
    const double space = std::max(0.0, removableTopSpace);
    // Delay hiding until preserving the row also leaves it BELOW the future
    // native top. Never collapse into top overscroll and then bounce/reveal.
    return ScrollBarDirection::canHide(offset - space, range - space);
  }

  static double removableTopSpace(double contentOrigin, double contentInset,
                                  double containerOrigin, double systemTop) {
    return std::max(0.0, contentOrigin + contentInset - std::max(containerOrigin, systemTop));
  }
};
}  // namespace opax
