// Switches the Android app theme from AppCompat to Material 3 and gives it the «Чернила» colors.
// Needed by the Material 3 date picker (MaterialDatePicker throws without a Material theme);
// as a bonus, system dialogs (Alert) also become Material 3 in the app's colors.
// Values mirror src/lib/palette.generated.ts (ink, light / dark).
const { withAndroidColors, withAndroidColorsNight, withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

const LIGHT = {
  qrychPrimary: '#1A1816',
  qrychOnPrimary: '#F9F6F3',
  qrychSurface: '#FFFFFF',
  qrychSurfaceHigh: '#F9F6F3',
  qrychOnSurface: '#1A1816',
  qrychOnSurfaceVariant: '#656360',
  qrychOutline: '#E2DFDC',
};
const DARK = {
  qrychPrimary: '#F2F0EC',
  qrychOnPrimary: '#100E0C',
  qrychSurface: '#191715',
  qrychSurfaceHigh: '#22201E',
  qrychOnSurface: '#F2F0EC',
  qrychOnSurfaceVariant: '#A6A4A1',
  qrychOutline: '#282624',
};

const THEME_ITEMS = {
  colorPrimary: '@color/qrychPrimary',
  colorOnPrimary: '@color/qrychOnPrimary',
  colorSurface: '@color/qrychSurface',
  colorSurfaceContainerHigh: '@color/qrychSurfaceHigh',
  colorSurfaceContainerHighest: '@color/qrychSurfaceHigh',
  colorOnSurface: '@color/qrychOnSurface',
  colorOnSurfaceVariant: '@color/qrychOnSurfaceVariant',
  colorOutline: '@color/qrychOutline',
};

const setColors = (colors, values) => {
  for (const [name, value] of Object.entries(values)) {
    colors = AndroidConfig.Colors.assignColorValue(colors, { name, value });
  }
  return colors;
};

const withMaterial3Theme = (config) => {
  config = withAndroidColors(config, (cfg) => {
    cfg.modResults = setColors(cfg.modResults, LIGHT);
    return cfg;
  });
  config = withAndroidColorsNight(config, (cfg) => {
    cfg.modResults = setColors(cfg.modResults, DARK);
    return cfg;
  });
  return withAndroidStyles(config, (cfg) => {
    const appTheme = cfg.modResults.resources.style?.find((s) => s.$.name === 'AppTheme');
    if (appTheme) {
      appTheme.$.parent = 'Theme.Material3.DayNight.NoActionBar';
      appTheme.item = (appTheme.item ?? []).filter((i) => !(i.$.name in THEME_ITEMS));
      for (const [name, value] of Object.entries(THEME_ITEMS)) appTheme.item.push({ $: { name }, _: value });
    }
    return cfg;
  });
};

module.exports = withMaterial3Theme;
