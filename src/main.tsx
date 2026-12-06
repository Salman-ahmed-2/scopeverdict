import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const savedTheme = localStorage.getItem('scopeverdict_theme');
const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.setAttribute(
  'data-theme',
  savedTheme === 'dark' || savedTheme === 'light'
    ? savedTheme
    : systemDark
      ? 'dark'
      : 'light'
);

createRoot(document.getElementById('root')!).render(<App />);
