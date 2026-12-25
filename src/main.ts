import { createApp } from 'vue';
import { startOffline } from './app/pwa';
import { startSettings } from './app/settings';
import { openStorage } from './app/storage';
import App from './ui/App.vue';
import './ui/style.css';

startSettings();
const storage = await openStorage();
createApp(App, { storage }).mount('#app');
void startOffline();
