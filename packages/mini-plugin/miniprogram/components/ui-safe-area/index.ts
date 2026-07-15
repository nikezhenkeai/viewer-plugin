// import * as Rx from 'rxjs-mp';
import { rxjs } from '../../libs/index';
import { base } from '../../data-center/index';

/**
 * 安全区容器
 *
 * @description 默认使用 `padding` 控制安全区范围。
 * @description 由于安卓机器不支持 `safe-area-inset` 相关变量，这里会先判断系统类型，然后按需采用手Q接口返回的安全区尺寸。
 * @see https://developers.weixin.qq.com/community/develop/doc/0002cae2988188091559182c256c09
 */
Component({
  data: {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  properties: {
    /**
     * 在留出安全区域时，使用 `margin` 而不是默认的 `padding`。
     *
     * @description 在为一些浮层/叠加的元素增加安全区时可以使用，可确保不会拦截到安全区范围的底层元素的点击效果。
     * @default false
     */
    useMargin: Boolean,
    /**
     * 不在顶部留出安全区域
     *
     * @default false
     */
    skipTop: Boolean,
    /**
     * 不在底部留出安全区域
     *
     * @default false
     */
    skipBottom: Boolean,
    /**
     * 不在左侧留出安全区域
     *
     * @default false
     */
    skipLeft: Boolean,
    /**
     * 不在右侧留出安全区域
     *
     * @default false
     */
    skipRight: Boolean,
  },
  lifetimes: {
    attached() {
      base.props.safeAreaInset
        .pipe(
          rxjs.operators.tap(({ top, bottom, left, right }) =>
            this.setData({
              top,
              bottom,
              left,
              right,
            }),
          ),
          rxjs.operators.takeUntil(this.detached$),
        )
        .subscribe();
    },
  },
});
