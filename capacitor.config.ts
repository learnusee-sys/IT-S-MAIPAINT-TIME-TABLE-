import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.maipaint.planner',
  appName: "IT'S MAIPAINT PLANNER",
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#FFFFFF',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_maipaint',
      iconColor: '#3B82F6',
    },
  },
};

export default config;
