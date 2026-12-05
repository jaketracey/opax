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

  void reset(double offset = 0) {
    hidden = false;
    rebase(offset);
  }

  // Insets/layout changes and programmatic scrolling are not user travel.
  void rebase(double offset) {
    previous = offset;
    travel = 0;
    direction = 0;
  }

  bool update(double offset, double range, bool userDriven, bool blocked) {
    if (!std::isfinite(offset) || !std::isfinite(range)) return hidden;
    const double y = std::clamp(offset, 0.0, std::max(0.0, range));
    if (blocked || !canHide(y, range)) {
      reset(y);
      return hidden;
    }
    if (!userDriven) {
      rebase(y);
      return hidden;
    }
    const double delta = y - previous;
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
