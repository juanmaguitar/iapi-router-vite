const VIRTUAL_PREFIX = '\0vite-importmap:';

/**
 * @param {{ imports: string[], id?: string }} config
 */
export default function importMapsPlugin(config = {}) {
  // 1. Extract config with defaults
  const { imports = [], id = null } = config;

  const allPackages = [];
  const chunkPaths = new Map();

  let projectRoot = process.cwd();
  let base = '/';
  let isBuild = false;

  // 2. Process simple array configuration
  if (Array.isArray(imports)) {
    for (const packageName of imports) {
      allPackages.push(packageName);
    }
  }

  /**
   * Sanitize package name for use in filenames
   */
  function sanitizeName(name) {
    return name.replace(/[@/\-\.]/g, '_');
  }

  /**
   * Convert package name to Vite's dep format
   * @wordpress/interactivity -> @wordpress_interactivity
   */
  function toViteDepName(packageName) {
    return packageName.replace(/\//g, '_');
  }

  /**
   * Generate import map object
   */
  function generateImportMap(mode = 'build') {
    const importsMap = {};

    if (mode === 'build') {
      // Build mode: use generated chunk paths
      for (const packageName of allPackages) {
        const chunkPath = chunkPaths.get(packageName);
        if (chunkPath) {
          const normalizedBase =
            base === '/' ? '' : base.endsWith('/') ? base.slice(0, -1) : base;
          importsMap[packageName] = `${normalizedBase}/${chunkPath}`;
        }
      }
    } else {
      // Dev mode: point to Vite's optimized deps
      for (const packageName of allPackages) {
        const viteDepName = toViteDepName(packageName);
        importsMap[packageName] = `/node_modules/.vite/deps/${viteDepName}.js`;
      }
    }

    return { imports: importsMap };
  }

  /**
   * Generate import map script tag
   */
  function generateImportMapScript(mode = 'build') {
    const importMap = generateImportMap(mode);
    return `<script type="importmap" ${
      id ? `id="${id}"` : ''
    }>\n${JSON.stringify(importMap, null, 2)}\n</script>`;
  }

  /**
   * Inject import map into HTML
   */
  function injectImportMap(html, mode = 'build') {
    const script = generateImportMapScript(mode);

    // Try to inject before first <script> tag
    const scriptMatch = html.match(/<script\b/i);
    if (scriptMatch) {
      return (
        html.slice(0, scriptMatch.index) +
        script +
        '\n' +
        html.slice(scriptMatch.index)
      );
    }

    // Fallback: before </head>
    if (html.includes('</head>')) {
      return html.replace('</head>', script + '\n</head>');
    }

    // Fallback: after <head>
    if (html.includes('<head>')) {
      return html.replace('<head>', '<head>\n' + script);
    }

    return script + '\n' + html;
  }

  return [
    // Plugin 1: Configuration
    {
      name: 'vite-plugin-import-maps:config',

      config(userConfig, { command }) {
        isBuild = command === 'build';

        if (isBuild) {
          // Add virtual entry points for building shared packages
          const rollupOptions = userConfig.build?.rollupOptions || {};
          const existingInput = rollupOptions.input || {};

          const inputs =
            typeof existingInput === 'string'
              ? { main: existingInput }
              : Array.isArray(existingInput)
              ? Object.fromEntries(
                  existingInput.map((p, i) => [`entry${i}`, p])
                )
              : { ...existingInput };

          // Add virtual entries for each package
          for (const packageName of allPackages) {
            const safeKey = sanitizeName(packageName);
            inputs[`importmap_${safeKey}`] = `${VIRTUAL_PREFIX}${packageName}`;
          }

          return {
            build: {
              rollupOptions: {
                ...rollupOptions,
                input: inputs,
                output: {
                  ...rollupOptions.output,
                  format: 'es',
                  entryFileNames: (chunkInfo) => {
                    if (chunkInfo.name.startsWith('importmap_')) {
                      return 'importmap/[name]-[hash].js';
                    }
                    const existing = rollupOptions.output?.entryFileNames;
                    return typeof existing === 'function'
                      ? existing(chunkInfo)
                      : existing || 'assets/[name]-[hash].js';
                  },
                  chunkFileNames: 'assets/[name]-[hash].js',
                  preserveModules: false,
                  exports: 'auto',
                },
                preserveEntrySignatures: 'exports-only',
              },
            },
          };
        }

        return {};
      },

      configResolved(resolvedConfig) {
        projectRoot = resolvedConfig.root;
        base = resolvedConfig.base;
        isBuild = resolvedConfig.command === 'build';
      },
    },

    // Plugin 2: Virtual Module Resolution (for building package bundles)
    {
      name: 'vite-plugin-import-maps:virtual',
      enforce: 'pre',

      resolveId(id) {
        if (id.startsWith(VIRTUAL_PREFIX)) {
          return id;
        }
        return null;
      },

      load(id) {
        if (id.startsWith(VIRTUAL_PREFIX)) {
          const packageName = id.slice(VIRTUAL_PREFIX.length);
          return [
            `export * from '${packageName}';`,
            `import * as __ns from '${packageName}';`,
            `export default __ns.default ?? __ns;`,
          ].join('\n');
        }
        return null;
      },
    },

    // Plugin 3: HTML Transformation
    {
      name: 'vite-plugin-import-maps:html',

      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return injectImportMap(html, isBuild ? 'build' : 'dev');
        },
      },
    },

    // Plugin 4: Track generated chunks (BUILD)
    {
      name: 'vite-plugin-import-maps:chunks',
      apply: 'build',
      enforce: 'post',

      generateBundle(options, bundle) {
        for (const [fileName, chunk] of Object.entries(bundle)) {
          if (chunk.type !== 'chunk') continue;

          if (chunk.facadeModuleId?.startsWith(VIRTUAL_PREFIX)) {
            const packageName = chunk.facadeModuleId.slice(
              VIRTUAL_PREFIX.length
            );
            chunkPaths.set(packageName, fileName);
          }
        }
      },
    },
  ];
}
