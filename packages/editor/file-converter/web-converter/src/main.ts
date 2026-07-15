import './styles/global.css';
import './styles/components.css';
import { App } from './app';

const theme = localStorage.getItem('splat-studio-theme') || 'dark';
document.documentElement.dataset.theme = theme;

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Missing #app root');

new App(root).mount();
