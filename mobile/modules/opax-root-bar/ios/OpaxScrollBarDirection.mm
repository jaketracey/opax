#import "OpaxScrollBarDirection.h"
#include "ScrollBarDirection.hpp"
#include "ScrollBarLayout.hpp"

@implementation OpaxScrollBarDirection {
  opax::ScrollBarDirection _direction;
}
- (OpaxScrollBarSample)sampleOffset:(double)offset insetTop:(double)insetTop insetBottom:(double)insetBottom contentHeight:(double)contentHeight viewportHeight:(double)viewportHeight viewportOrigin:(double)viewportOrigin {
  const auto sample = opax::ScrollBarLayout::sample(offset, insetTop, insetBottom, contentHeight, viewportHeight, viewportOrigin);
  return {sample.offset, sample.range, sample.minimum};
}
- (void)resetAt:(double)offset range:(double)range minimum:(double)minimum { _direction.reset(offset, range, minimum); }
- (void)rebaseAt:(double)offset range:(double)range minimum:(double)minimum { _direction.rebase(offset, range, minimum); }
- (BOOL)canCollapseAt:(double)offset range:(double)range removableTopSpace:(double)removableTopSpace {
  return opax::ScrollBarLayout::canCollapse(offset, range, removableTopSpace);
}
- (double)removableTopSpaceWithContentOrigin:(double)contentOrigin contentInset:(double)contentInset containerOrigin:(double)containerOrigin systemTop:(double)systemTop {
  return opax::ScrollBarLayout::removableTopSpace(contentOrigin, contentInset, containerOrigin, systemTop);
}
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
- (BOOL)updateAt:(double)offset range:(double)range minimum:(double)minimum userDriven:(BOOL)userDriven blocked:(BOOL)blocked collapseAllowed:(BOOL)collapseAllowed {
  return _direction.update(offset, range, userDriven, blocked, minimum, collapseAllowed);
}
@end
