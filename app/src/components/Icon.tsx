import { memo } from 'react';
import { Image, type ColorValue } from 'react-native';

const sources = {
  back: require('../../assets/icons/back.png'),
  camera: require('../../assets/icons/camera.png'),
  check: require('../../assets/icons/check.png'),
  close: require('../../assets/icons/close.png'),
  'cloud-off': require('../../assets/icons/cloud-off.png'),
  down: require('../../assets/icons/down.png'),
  up: require('../../assets/icons/up.png'),
  document: require('../../assets/icons/document.png'),
  compare: require('../../assets/icons/compare.png'),
  heart: require('../../assets/icons/heart.png'),
  'heart-full': require('../../assets/icons/heart-full.png'),
  history: require('../../assets/icons/history.png'),
  home: require('../../assets/icons/home.png'),
  search: require('../../assets/icons/search.png'),
  eye: require('../../assets/icons/eye.png'),
  family: require('../../assets/icons/family.png'),
  forward: require('../../assets/icons/forward.png'),
  keyboard: require('../../assets/icons/keyboard.png'),
  notebook: require('../../assets/icons/notebook.png'),
  pencil: require('../../assets/icons/pencil.png'),
  person: require('../../assets/icons/person.png'),
  plus: require('../../assets/icons/plus.png'),
  retry: require('../../assets/icons/retry.png'),
  scan: require('../../assets/icons/scan.png'),
  settings: require('../../assets/icons/settings.png'),
  share: require('../../assets/icons/share.png'),
  shelf: require('../../assets/icons/shelf.png'),
  trash: require('../../assets/icons/trash.png'),
};

export type IconName = keyof typeof sources;

/** Always decorative: the control around it carries the label. */
export const Icon = memo(function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: ColorValue }) {
  return (
    <Image
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      fadeDuration={0}
      source={sources[name]}
      style={{ width: size, height: size, tintColor: color }}
    />
  );
});
