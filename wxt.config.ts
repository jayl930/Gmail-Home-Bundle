import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';

// https://wxt.dev/api/config.html
export default defineConfig({
  manifest: {
    name: 'Gmail Bundles',
    description: "Label bundles beside Gmail's own list, driven by arrow keys.",
    permissions: ['storage'],
    host_permissions: ['https://mail.google.com/*'],
  },
  vite: () => ({
    plugins: [preact()],
  }),
});
