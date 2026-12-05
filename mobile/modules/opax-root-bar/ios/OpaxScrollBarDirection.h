#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN
typedef struct {
  double offset;
  double range;
} OpaxScrollBarSample;

// A small Objective-C boundary keeps C++ out of the Swift module interface.
@interface OpaxScrollBarDirection : NSObject
- (void)captureRestWithInsetTop:(double)insetTop viewportOrigin:(double)viewportOrigin NS_SWIFT_NAME(captureRest(insetTop:viewportOrigin:));
- (void)clearRest;
- (OpaxScrollBarSample)sampleOffset:(double)offset insetTop:(double)insetTop insetBottom:(double)insetBottom contentHeight:(double)contentHeight viewportHeight:(double)viewportHeight viewportOrigin:(double)viewportOrigin NS_SWIFT_NAME(sample(offset:insetTop:insetBottom:contentHeight:viewportHeight:viewportOrigin:));
- (void)resetAt:(double)offset range:(double)range NS_SWIFT_NAME(reset(at:range:));
- (void)rebaseAt:(double)offset range:(double)range NS_SWIFT_NAME(rebase(at:range:));
- (double)offsetPreservingContent:(double)offset originBefore:(double)originBefore originAfter:(double)originAfter NS_SWIFT_NAME(offsetPreservingContent(_:originBefore:originAfter:));
- (BOOL)canHideAt:(double)offset range:(double)range NS_SWIFT_NAME(canHide(at:range:));
- (BOOL)contentOverflows:(double)contentHeight viewport:(double)viewportHeight NS_SWIFT_NAME(contentOverflows(_:viewport:));
- (BOOL)keepVisibleWithVoiceOver:(BOOL)voiceOver switchControl:(BOOL)switchControl keyboardAccess:(BOOL)keyboardAccess textFocus:(BOOL)textFocus keyboard:(BOOL)keyboard NS_SWIFT_NAME(keepVisible(voiceOver:switchControl:keyboardAccess:textFocus:keyboard:));
- (BOOL)updateAt:(double)offset range:(double)range userDriven:(BOOL)userDriven blocked:(BOOL)blocked NS_SWIFT_NAME(update(at:range:userDriven:blocked:));
@end
NS_ASSUME_NONNULL_END
