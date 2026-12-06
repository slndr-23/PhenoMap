import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.slndrstudio.phenomap',
  appName: 'PhenoMap',
  webDir: 'dist',
  android: {
    backgroundColor: '#F4F8F8',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
