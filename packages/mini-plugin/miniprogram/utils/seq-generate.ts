export const seqManager = {
  seq: Math.ceil(Math.random() * 10000),
  getSeq(): number {
    return (this.seq += 1);
  },
};
