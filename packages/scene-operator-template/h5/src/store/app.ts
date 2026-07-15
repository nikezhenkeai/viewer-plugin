import { defineStore } from 'pinia';
export const useAppStore = defineStore('app', {
  state: () => ({
    isGoMini: false,
  }),
  actions: {
    init() {
      console.log('app actions init');
    },
  },
});
