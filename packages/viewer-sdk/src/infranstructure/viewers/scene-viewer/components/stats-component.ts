import Stats from 'three/examples/jsm/libs/stats.module.js';

export class StatsComponent {
  private stats: Stats;
  private hidden: boolean;

  constructor(containerRef: HTMLElement, hidden = false) {
    this.hidden = hidden;
    this.stats = new Stats();
    this.stats.showPanel(0); // 0: fps, 1: ms, 2: mb, 3+: custom
    if (!hidden) {
      containerRef.appendChild(this.stats.dom);
    }
  }

  public getState(): Stats {
    return this.stats;
  }

  public begin() {
    if (this.hidden) return;
    this.stats.begin();
  }

  public end() {
    if (this.hidden) return;
    this.stats.end();
  }
}
