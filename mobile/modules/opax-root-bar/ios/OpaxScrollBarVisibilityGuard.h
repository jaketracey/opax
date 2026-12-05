#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN
// Only the collapsed screen that acquired a hold can release it. Other
// navigation controllers, pushed screens and inactive hosts pass through.
@interface OpaxScrollBarVisibilityGuard : NSObject
+ (void)holdNavigation:(UINavigationController *)navigation screen:(UIViewController *)screen host:(UIView *)host NS_SWIFT_NAME(hold(navigation:screen:host:));
+ (void)clearNavigation:(UINavigationController *)navigation host:(UIView *)host NS_SWIFT_NAME(clear(navigation:host:));
@end
NS_ASSUME_NONNULL_END
