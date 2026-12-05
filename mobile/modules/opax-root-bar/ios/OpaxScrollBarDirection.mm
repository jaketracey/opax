#import "OpaxScrollBarDirection.h"
#include "ScrollBarDirection.hpp"

@implementation OpaxScrollBarDirection {
  opax::ScrollBarDirection _direction;
}
- (void)resetAt:(double)offset { _direction.reset(offset); }
- (void)rebaseAt:(double)offset { _direction.rebase(offset); }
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
