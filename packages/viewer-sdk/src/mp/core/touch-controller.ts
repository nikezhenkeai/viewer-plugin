import type { GLBViewer } from '../../sdk/glb-viewer';
import type { WechatGLBViewerTouchEvent } from './types';

export function createWechatTouchHandler(platform: any, viewer: GLBViewer) {
  let lastTouchX = 0;
  let lastTouchY = 0;

  return (event: WechatGLBViewerTouchEvent) => {
    if (!platform || !viewer) return;

    switch (event.type) {
      case 'touchstart': {
        if (event.touches?.length) {
          lastTouchX = event.touches[0].clientX;
          lastTouchY = event.touches[0].clientY;
        }
        platform.dispatchTouchEvent(event);
        break;
      }
      case 'touchmove': {
        if ((event.touches?.length || 0) >= 2) {
          platform.dispatchTouchEvent(event);
          break;
        }
        if (event.touches?.length === 1) {
          const currentX = event.touches[0].clientX;
          const currentY = event.touches[0].clientY;
          viewer.rotateModel(currentX - lastTouchX, currentY - lastTouchY);
          lastTouchX = currentX;
          lastTouchY = currentY;
        }
        break;
      }
      case 'touchend':
      case 'touchcancel': {
        if ((event.changedTouches?.length || 0) > 1) {
          const changedTouches = Array.from(event.changedTouches || []);
          const touches = Array.from(event.touches || []);
          for (let i = 0; i < changedTouches.length; i += 1) {
            platform.dispatchTouchEvent({
              type: event.type,
              changedTouches: [changedTouches[i]],
              touches: i < changedTouches.length - 1 ? touches.concat(changedTouches.slice(i + 1)) : [],
              targetTouches: event.targetTouches,
              timeStamp: event.timeStamp,
              target: event.target,
            });
          }
        } else {
          platform.dispatchTouchEvent(event);
        }
        break;
      }
      default:
        platform.dispatchTouchEvent(event);
    }
  };
}
