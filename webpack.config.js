const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

module.exports = {
  entry: {
    'background/service-worker': './src/background/service-worker.ts',
    'content/dom-extractor': './src/content/dom-extractor.ts',
    'content/smart-filler': './src/content/smart-filler.ts',
    'content/learning-monitor': './src/content/learning-monitor.ts',
    'popup/popup': './src/popup/index.tsx'
  },
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].js',
    clean: true
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader']
      }
    ]
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js']
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: './src/popup/index.html',
      filename: 'popup/index.html',
      chunks: ['popup/popup'],
      inject: false, // 不自动注入，使用模板中的 script 标签
      scriptLoading: 'defer'
    }),
    // 修复 script 路径的插件
    {
      apply: (compiler) => {
        compiler.hooks.thisCompilation.tap('FixScriptPath', (compilation) => {
          compilation.hooks.processAssets.tap(
            {
              name: 'FixScriptPath',
              stage: compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_INLINE
            },
            (assets) => {
              const htmlAsset = assets['popup/index.html'];
              if (htmlAsset) {
                let html = htmlAsset.source();
                // 将任何形式的 popup/popup.js 或 ../popup/popup.js 替换为 popup.js（相对于 popup/index.html）
                // 匹配 src="../popup/popup.js" 或 src="popup/popup.js" 等
                html = html.replace(/src=["']([^"']*popup[^"']*\.js)["']/gi, 'src="popup.js"');
                console.log('🔧 修复后的 script 路径:', html.match(/src=["'][^"']*["']/));
                assets['popup/index.html'] = {
                  source: () => html,
                  size: () => html.length
                };
              }
            }
          );
        });
      }
    },
    new CopyWebpackPlugin({
      patterns: [
        { from: 'public/manifest.json', to: 'manifest.json' },
        { from: 'public/icons', to: 'icons' },
        // 复制 PDF.js worker 文件
        {
          from: path.resolve(__dirname, 'node_modules/pdfjs-dist/build/pdf.worker.min.js'),
          to: 'pdf.worker.min.js'
        }
      ]
    })
  ],
  optimization: {
    splitChunks: false
  }
};
