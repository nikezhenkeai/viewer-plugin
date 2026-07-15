type IconType = 'loading';
Component({
  data: {
    type: {
      loading: './images/loading-gif.svg',
    },
  },
  properties: {
    show: {
      type: Number,
      value: 0,
    },
    iconType: {
      type: String,
      value: 'none',
    },
    iconImage: {
      type: String,
      value: '',
    },
    text: {
      type: String,
      value: '',
    },
  },
  observers: {
    iconType(value: IconType) {
      const icon = this.data.type[value];
      if (icon) {
        this.setData({
          iconImage: icon,
        });
      }
    },
  },
});
