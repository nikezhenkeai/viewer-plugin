export interface Dialog {
  initIeration: (isInZone: boolean, text: string, type: string, btnText: string) => void;
}
export interface DialogRsp {
  isInZone: boolean;
  text: string;
  query: string;
  buttonText: string;
}
export type DialogType = any;
