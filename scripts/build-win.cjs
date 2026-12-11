// Construye el instalador de Windows (NSIS, x64) en release/.
//
//   npm run dist:win
//
// En Windows llama a electron-builder sin cambios. En Linux o macOS,
// electron-builder normalmente ejecuta el instalador con Wine para extraer el
// desinstalador. Aquí se usa en su lugar el lector puro en JavaScript que
// electron-builder ya incluye (UninstallerReader), así que no hace falta Wine
// para generar el instalador. El ejecutable de la app recibe su icono con
// rcedit, que electron-builder también aplica sin Wine.
const path = require('node:path');

if (process.platform !== 'win32') {
  const macosVersion = require('app-builder-lib/out/util/macosVersion');
  macosVersion.isMacOsCatalina = () => true;
}

const builder = require('electron-builder');

builder
  .build({
    projectDir: path.join(__dirname, '..'),
    targets: builder.Platform.WINDOWS.createTarget('nsis', builder.Arch.x64),
    // Nunca publicar desde electron-builder (en CI lo intentaría por su cuenta);
    // la release la crea el workflow .github/workflows/release.yml.
    publish: 'never',
  })
  .then((files) => {
    console.log('\nInstalador generado:');
    for (const f of files) console.log('  ' + path.relative(path.join(__dirname, '..'), f));
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
