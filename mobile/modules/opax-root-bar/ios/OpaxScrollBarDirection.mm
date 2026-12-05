#import "OpaxScrollBarDirection.h"
#include "ScrollBarDirection.hpp"
#include "ScrollBarLayout.hpp"

@implementation OpaxScrollBarDirection {
  opax::ScrollBarDirection _direction;
}
- (void)resetAt:(double)offset range:(double)range { _direction.reset(offset, range); }
- (void)rebaseAt:(double)offset range:(double)range { _direction.rebase(offset, range); }
- (double)offsetPreservingContent:(double)offset originBefore:(double)originBefore originAfter:(double)originAfter {
  return opax::ScrollBarLayout::offsetPreservingContent(offset, originBefore, originAfter);
}
- (BOOL)canHideAt:(double)offset range:(double)range { return opax::ScrollBarDirection::canHide(offset, range); }
- (BOOL)contentOverflows:(double)contentHeight viewport:(double)viewportHeight {
  return opax::ScrollBarDirection::contentOverflows(contentHeight, viewportHeight);
}
- (BOOL)keepVisibleWithVoiceOver:(BOOL)voiceOver switchControl:(BOOL)switchControl keyboardAccess:(BOOL)keyboardAccess textFocus:(BOOL)textFocus keyboard:(BOOL)keyboard {
  return opax::ScrollBarDirection::keepVisible(voiceOver, switchControl, keyboardAccess, textFocus, keyboard);
}
- (BOOL)updateAt:(double)offset range:(double)range userDriven:(BOOL)userDriven blocked:(BOOL)blocked {
  return _direction.update(offset, range, userDriven, blocked);
}
@end
