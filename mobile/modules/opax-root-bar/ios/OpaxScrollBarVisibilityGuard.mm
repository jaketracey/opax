#import "OpaxScrollBarVisibilityGuard.h"
#import <dispatch/dispatch.h>
#import <objc/runtime.h>
#include "ScrollBarLayout.hpp"

@interface OpaxScrollBarHold : NSObject
@property (nonatomic, weak) UIViewController *screen;
@property (nonatomic, weak) UIView *host;
@end
@implementation OpaxScrollBarHold
@end

static char holdKey;

@interface UINavigationController (OpaxScrollBars)
- (void)opax_scrollBars_setNavigationBarHidden:(BOOL)hidden animated:(BOOL)animated;
@end

@implementation UINavigationController (OpaxScrollBars)
- (void)opax_scrollBars_setNavigationBarHidden:(BOOL)hidden animated:(BOOL)animated {
  OpaxScrollBarHold *hold = objc_getAssociatedObject(self, &holdKey);
  const bool active = hold.host.window != nil;
  const bool ownerIsTop = hold.screen != nil && self.topViewController == hold.screen;
  const bool effectiveHidden = opax::ScrollBarLayout::navigationBarHidden(hidden, active, ownerIsTop);
  if (active && ownerIsTop) {
    // RNS also changes extended-layout edges immediately before this setter.
    // Restore the collapsed screen's layout before UIKit can commit a frame.
    // Do not replay our fade, reveal, or change the direction baseline here.
    [UIView performWithoutAnimation:^{
      hold.screen.edgesForExtendedLayout = UIRectEdgeAll;
      hold.screen.extendedLayoutIncludesOpaqueBars = YES;
      if (self.isNavigationBarHidden != effectiveHidden) {
        [self opax_scrollBars_setNavigationBarHidden:effectiveHidden animated:NO];
      }
    }];
    return;
  }
  [self opax_scrollBars_setNavigationBarHidden:effectiveHidden animated:animated];
}
@end

@implementation OpaxScrollBarVisibilityGuard
+ (void)holdNavigation:(UINavigationController *)navigation screen:(UIViewController *)screen host:(UIView *)host {
  // Intercept the public UIKit setter once, and scope its effect to the weak
  // (navigation controller, top screen, mounted host) hold below. Blocking a
  // conflicting NO before the original setter avoids a transient safe-area
  // change that a display-link repair could observe only after it happened.
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    Method original = class_getInstanceMethod(UINavigationController.class, @selector(setNavigationBarHidden:animated:));
    Method guarded = class_getInstanceMethod(UINavigationController.class, @selector(opax_scrollBars_setNavigationBarHidden:animated:));
    method_exchangeImplementations(original, guarded);
  });
  OpaxScrollBarHold *hold = [OpaxScrollBarHold new];
  hold.screen = screen;
  hold.host = host;
  objc_setAssociatedObject(navigation, &holdKey, hold, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
}

+ (void)clearNavigation:(UINavigationController *)navigation host:(UIView *)host {
  OpaxScrollBarHold *hold = objc_getAssociatedObject(navigation, &holdKey);
  if (hold.host == host) {
    objc_setAssociatedObject(navigation, &holdKey, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  }
}
@end
