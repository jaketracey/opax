#pragma once
#include <algorithm>
#include <cmath>

// UIKit-independent production state machine. Jest compiles this same header
// on the desktop; there is no JavaScript copy of the direction rules.
namespace opax {
class ScrollBarDirection {
 public:
  bool hidden = false;

  static bool keepVisible(bool voiceOver, bool switchControl, bool keyboardAccess,
                          bool textFocus, bool keyboard) {
    return voiceOver || switchControl || keyboardAccess || textFocus || keyboard;
  }

  static bool canHide(double offset, double range) {
    return std::isfinite(offset) && std::isfinite(range) &&
      range > threshold && offset > topTolerance;
  }

  static bool contentOverflows(double contentHeight, double viewportHeight) {
    // Automatic bar insets protect rows; they are not additional content.
    return std::isfinite(contentHeight) && std::isfinite(viewportHeight) &&
      contentHeight - viewportHeight > threshold;
  }

  static double clampSample(double offset, double range) {
    if (!std::isfinite(offset) || !std::isfinite(range)) return 0;
    return std::clamp(offset, 0.0, std::max(0.0, range));
  }

  void reset() { reset(0, 0); }

  void reset(double offset, double range) {
    hidden = false;
    rebase(offset, range);
  }

  // Insets/layout changes and programmatic scrolling are not user travel.
  void rebase(double offset, double range) {
    previous = clampSample(offset, range);
    travel = 0;
    direction = 0;
  }

  bool update(double offset, double range, bool userDriven, bool blocked) {
    if (!std::isfinite(offset) || !std::isfinite(range)) return hidden;
    const double y = clampSample(offset, range);
    if (blocked || !canHide(y, range)) {
      reset(y, range);
      return hidden;
    }
    if (!userDriven) {
      rebase(y, range);
      return hidden;
    }
    // A deferred UIKit layout can shrink the range before its rebase runs.
    const double delta = y - clampSample(previous, range);
    previous = y;
    if (delta == 0) return hidden;
    const int next = delta > 0 ? 1 : -1;
    if (next != direction) travel = 0;
    direction = next;
    travel += std::abs(delta);
    if (travel >= threshold) {
      hidden = direction > 0;
      travel = 0;
    }
    return hidden;
  }

 private:
  static constexpr double threshold = 10;
  static constexpr double topTolerance = 1;
  double previous = 0;
  double travel = 0;
  int direction = 0;
};
}  // namespace opax
