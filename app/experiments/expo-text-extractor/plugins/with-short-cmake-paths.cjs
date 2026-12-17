const { withAppBuildGradle } = require('expo/config-plugins');

// Ninja'nin Windows yol sınırı için CMake'in nesne dosyası yolu kısaltmasını etkinleştir.
// https://cmake.org/cmake/help/latest/variable/CMAKE_OBJECT_PATH_MAX.html
const marker = '// OCR trial: short CMake object paths';
const gradleConfig = `
${marker}
android {
    defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=250"
            }
        }
    }
}
`;

module.exports = function withShortCmakePaths(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('OCR denemesinin kısa CMake yolları ayarı Groovy build.gradle gerektirir.');
    }
    if (!mod.modResults.contents.includes(marker)) {
      mod.modResults.contents += gradleConfig;
    }
    return mod;
  });
};
