const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');

// Gradle rewrites thousands of files in native build folders; watching them hangs Metro
// while an APK is being built. None of them is JS the bundler needs.
const nativeBuildDirs = /[\\/](android[\\/](app[\\/])?\.cxx|(node_modules|modules)[\\/].+[\\/]android[\\/](build|\.cxx))[\\/]/;
const existing = config.resolver.blockList;
config.resolver.blockList = [...(Array.isArray(existing) ? existing : existing ? [existing] : []), nativeBuildDirs];

module.exports = config;
