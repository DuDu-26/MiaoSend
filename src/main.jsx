import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { installMockApi } from './mockApi.js';
import { installTauriApi } from './tauriApi.js';
import { installTauri1Api } from './tauri1Api.js';

if (window.__TAURI_INTERNALS__) installTauriApi();
else if (window.__TAURI__?.tauri) installTauri1Api(); // 麒麟 / Linux 版
else installMockApi(); // 浏览器预览/截图时使用的模拟接口

createRoot(document.getElementById('root')).render(<App />);
