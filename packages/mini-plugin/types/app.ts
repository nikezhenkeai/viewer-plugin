export enum AuthorizeType {
  Default = 'default',
  Login = 'login',
  Pay = 'pay',
}
export enum EnvVersion {
  Develop = 'develop',
  Trial = 'trial',
  Release = 'release',
}
export interface Plugin {
  init(wxIns: any): void;
}