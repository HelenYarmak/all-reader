import { Platform } from 'react-native';

export const serif = Platform.select({ ios: 'Georgia', default: 'serif' });

export const palettes = {
  dark: {
    background: '#101C20',
    surface: '#19292D',
    stroke: '#304347',
    title: '#F5F1E5',
    danger: '#FFACA4',
    muted: '#A5B9B7',
    accent: '#8AE0C4',
    selected: '#23443F',
    contrast: '#0C312A',
    inactive: '#91A5A5',
    illustration: '#F8ECCC',
  },
  light: {
    background: '#FBF9F1',
    surface: '#F1F0E7',
    stroke: '#D9DFD6',
    title: '#182D2D',
    danger: '#9E302B',
    muted: '#506764',
    accent: '#126651',
    selected: '#D8EDE2',
    contrast: '#FFFFFF',
    inactive: '#566B69',
    illustration: '#F8ECCC',
  },
};
