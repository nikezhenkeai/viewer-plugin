import { MiniAppLinker } from './miniapp-linker';
let miniAppLinker: MiniAppLinker | null = null;
export function getOrCreateMiniappLinker({ seq, modOpenId }: { seq: string; modOpenId: string }): MiniAppLinker {
  if (!seq || !modOpenId || seq === '' || modOpenId === '') {
    throw new Error('need seq and modOpenId');
  }
  if (!miniAppLinker) miniAppLinker = new MiniAppLinker({ seq, modOpenId });
  miniAppLinker.setSeq(seq);
  return miniAppLinker;
}

export function getMiniappLinker() {
  return miniAppLinker;
}

wx.onAppShow((option) => {
  console.log('onshow option', option);
  const { query } = option;
  const { seq, modOpenId } = query;
  if (seq && modOpenId && seq !== '' && modOpenId !== '') {
    getOrCreateMiniappLinker({ seq, modOpenId });
  }
});
