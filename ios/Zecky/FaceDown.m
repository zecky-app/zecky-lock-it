// Face down, amounts hidden: while the main screen listens, the phone's
// motion sensor tells whether its screen faces the table. Only "down" or
// "up" ever leaves this file; nothing is stored or sent. No permission is
// needed for this sensor, and it stops as soon as nobody listens.

#import <React/RCTEventEmitter.h>
#import <CoreMotion/CoreMotion.h>

@interface FaceDown : RCTEventEmitter
@end

@implementation FaceDown {
  CMMotionManager *_motion;
  BOOL _down;
}

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (NSArray<NSString *> *)supportedEvents
{
  return @[ @"faceDown" ];
}

- (void)startObserving
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_motion == nil) self->_motion = [CMMotionManager new];
    if (!self->_motion.isDeviceMotionAvailable || self->_motion.isDeviceMotionActive) return;
    self->_down = NO;
    self->_motion.deviceMotionUpdateInterval = 0.2;
    [self->_motion
        startDeviceMotionUpdatesToQueue:[NSOperationQueue mainQueue]
                            withHandler:^(CMDeviceMotion *motion, NSError *error) {
                              if (motion == nil) return;
                              // Gravity points into the screen when it faces down.
                              // Two thresholds, so a tilted phone does not flicker.
                              double z = motion.gravity.z;
                              BOOL down = self->_down ? z > 0.3 : z > 0.8;
                              if (down != self->_down) {
                                self->_down = down;
                                [self sendEventWithName:@"faceDown" body:@{@"down" : @(down)}];
                              }
                            }];
  });
}

- (void)stopObserving
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self->_motion stopDeviceMotionUpdates];
  });
}

@end
