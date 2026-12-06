# PhenoMap

Aplicación web progresiva (PWA) para registrar, visualizar y analizar el seguimiento fenológico de plantas.
**Versión preliminar 0.1.0.**

## Desarrollo y uso de inteligencia artificial

PhenoMap fue desarrollado mediante un proceso de *vibe coding*: trabajé con herramientas de inteligencia artificial para transformar mis ideas y decisiones en una aplicación funcional. La IA generó gran parte del código y me ayudó a realizar mejoras durante el desarrollo.

Mi aporte consistió en definir la idea general, el funcionamiento y las funcionalidades del proyecto, así como decidir qué elementos agregar, modificar o eliminar. También propuse organizar el diseño mediante prototipos y *mockups* en Figma, cuidé la aplicación de la paleta de colores y elegí Netlify como opción para el despliegue.

El proyecto se construyó de forma iterativa: planteaba las necesidades, revisaba los resultados y, con apoyo de la IA, ajustábamos y mejorábamos la aplicación.

## Privacidad y almacenamiento

- Todo se guarda **solo en el dispositivo**, en IndexedDB (Dexie). No hay cuentas, servidor ni analítica.
- Fotografías y registros no se envían a un servidor de PhenoMap.
- Funciona **sin conexión** después de la primera carga (Service Worker con precaché de todos los recursos, incluidos los exportadores).
- ⚠️ Los datos **pueden perderse** si se borran los datos del navegador, se desinstala la aplicación o se pierde el dispositivo. Desde Ajustes se puede exportar una copia `.phenomap` con todos los proyectos, mediciones y fotografías, e importarla en otro dispositivo. Excel/PDF siguen siendo reportes de consulta.

## Descargas de la versión 0.1.0

Los instaladores para Android y Windows están disponibles en [Releases](https://github.com/slndr-23/PhenoMap/releases/tag/v0.1.0). Son los archivos de la release del repositorio anterior; la etiqueta de este repositorio contiene una copia posterior del código y no se ha verificado que corresponda exactamente al código utilizado para compilar ambos instaladores. El instalador de Windows no tiene firma digital y el sistema puede mostrar un aviso al ejecutarlo.

## Requisitos

- Node.js 22 o superior y npm.
- Para compilar el APK localmente: Android Studio 2025.2.1 o posterior, Android SDK 36 y JDK 21.

## Instalación y ejecución

Ejecuta estos comandos desde la carpeta raíz de tu copia del repositorio.

```bash
npm install
npm run dev        # servidor de desarrollo en http://localhost:5173
```

## Compilación y pruebas

```bash
npm run build      # revisa tipos y genera dist/ (incluye sw.js y manifiesto)
npm run preview    # sirve dist/ en http://localhost:4173 (aquí se prueba la PWA y el modo offline)
npm test           # pruebas de cálculo de promedios y de la capa de datos
```

El Service Worker solo se genera en la compilación de producción: para probar el modo offline usa `npm run build && npm run preview`.

## Aplicación Android

La carpeta `android/` contiene la aplicación nativa con el identificador `com.slndrstudio.phenomap`. La APK guarda sus datos localmente en su propio espacio: no comparte automáticamente los proyectos que ya existan en Brave, Chrome u otra instalación. Para moverlos, exporta una copia `.phenomap` desde Ajustes e impórtala en la APK.

```bash
npm run android:sync       # compila la interfaz y la copia al proyecto Android
npm run android:open       # abre el proyecto en Android Studio
npm run android:apk:debug  # genera una APK de prueba si el SDK y JDK están instalados
```

La APK de prueba queda en `android/app/build/outputs/apk/debug/app-debug.apk`. Las exportaciones Excel, PDF y `.phenomap` usan el menú nativo de Android para guardar o compartir el archivo.

También se incluye una acción manual de GitHub llamada **Android APK de prueba**. Al ejecutarla desde la pestaña Actions, compila y deja el APK como artefacto de esa ejecución; no publica automáticamente una nueva release. La distribución de versiones futuras requiere gestionar una firma permanente y protegida.

## Aplicación para Windows

La aplicación de escritorio funciona desde la primera apertura sin conexión y conserva sus datos en un espacio propio. Puedes trasladar proyectos entre el navegador, Android y Windows mediante una copia `.phenomap` desde Ajustes.

Para generar el instalador desde la raíz del repositorio en Windows de 64 bits:

```bash
npm ci
npm ci --prefix desktop
npm run desktop:package
```

El instalador queda en `desktop/out/PhenoMap-0.1.0-Windows-x64-Setup.exe`. La primera compilación descarga las herramientas de empaquetado.

## Despliegue en Netlify

1. Sube el proyecto a un repositorio Git/GitHub (`node_modules/` y `dist/` ya están en `.gitignore`).
2. En Netlify: *Add new site → Import an existing project* y elige el repositorio.
   Deja **Base directory** vacío (raíz del repositorio). `netlify.toml` ya define `npm run build`, la carpeta `dist` y la redirección SPA (`/* → /index.html`).
3. Alternativa sin repositorio: ejecuta `npm run build` y arrastra la carpeta `dist/` a Netlify Drop.

## Estructura

```
src/
  db/            esquema Dexie (IndexedDB) y versionado
  domain/        tipos y lógica pura (promedios, comparación, crecimiento) — sin UI
  repositories/  único punto que lee/escribe en IndexedDB, con manejo de errores y cuota
  features/      home · projects · records · analysis · settings
  components/    componentes compartidos (botones, modales, formularios, avisos)
  backups/       exportación, validación e importación de copias .phenomap
  exporters/     Excel (ExcelJS) y PDF (jsPDF), cargados solo al exportar
  styles/        tokens de la paleta Scientific Teal y estilos globales
```

`android/` contiene el proyecto Android generado con Capacitor y `assets/logo.png` es la fuente de sus iconos y pantallas de inicio.

## Modelo de datos (resumen)

`projects`, `fields` (campos de medición: numérico o texto), `plants` (P-01, P-02… sin reutilizar códigos), `periods` (fechas fijadas por el usuario), `records` (una fila por planta y periodo), `photos` (varias por periodo, una de portada), `settings`.
Todo cuelga de `projectId`; eliminar un proyecto borra sus datos en cascada. Los promedios **no se guardan**: se calculan al vuelo con los valores reales (los vacíos no cuentan).

## Limitaciones conocidas de esta versión preliminar

- Importar una copia de seguridad reemplaza todos los datos locales; no combina proyectos de dos dispositivos.
- Los textos están escritos directamente en español en los componentes (no hay archivo central de traducciones).
- Las categorías de campo son una etiqueta de texto libre, no una entidad aparte.
