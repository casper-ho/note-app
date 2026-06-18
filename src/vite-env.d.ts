/// <reference types="vite/client" />

interface Window {
  desktop?: {
    platform: string;
    isElectron: boolean;
  };
}
