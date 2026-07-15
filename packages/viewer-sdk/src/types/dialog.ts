export interface Dialog {
  initIeration: (res: any) => void;
  show: (params: any) => void;
  hide: () => void;
}
export interface DialogRsp {
  isInZone: boolean;
  text: string;
  query: string;
  buttonText: string;
}
export type DialogType = HTMLElement & Dialog;
