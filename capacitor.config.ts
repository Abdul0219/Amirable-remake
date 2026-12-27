import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.amirable.hotelmanagement',
  appName: 'Amirable HM',
  webDir: 'dist',
  android: {
    // Allows connecting to a plain-HTTP server on the hotel LAN.
    // For internet access, always use an HTTPS tunnel URL in the app.
    allowMixedContent: true
  }
};

export default config;
