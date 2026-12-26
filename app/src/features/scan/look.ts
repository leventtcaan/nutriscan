import { useTheme } from '../../theme';

/** Values from docs/prototip/tel.css. The camera is dark in both themes because it surrounds a photo. */
export const camera = { night: '#0D0E11', overPhoto: '#0D0E1199', white: '#FFFFFF', yellow: '#FFD84A', ink: '#16181D' };

const light = { paper: '#FFFFFF', text: '#16181D', muted: '#63625D', accent: '#2438B8', onAccent: '#FFFFFF' };
const dark = { paper: '#191A1F', text: '#F3F2EE', muted: '#ABA9A2', accent: '#8E9DFF', onAccent: '#16181D' };

export function usePaper() {
  return useTheme().isDark ? dark : light;
}
