import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.antigravity.mobile.ios',
  appName: 'Antigravity',
  webDir: 'dist',
  ios: {
    backgroundColor: '#0b0d12',
    contentInset: 'never',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
  },
};

export default config;
