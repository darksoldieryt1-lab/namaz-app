import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Change this to your own unique id before publishing (e.g. com.yourname.namaz).
  appId: 'com.namaz.companion',
  appName: 'Namaz',
  webDir: 'dist',
  server: { androidScheme: 'https' },
};

export default config;
