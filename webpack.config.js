const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

module.exports = {
  // Punto de entrada de la aplicación
  entry: './client/src/index.js',

  // Dónde se guarda el bundle generado
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'bundle.js',
    clean: true // Limpia la carpeta 'dist' antes de cada build
  },

  // El cliente utiliza módulos ES; el servidor conserva CommonJS
  module: {
    rules: [
      {
        test: /\.js$/,
        include: path.resolve(__dirname, 'client/src'),
        type: 'javascript/esm'
      }
    ]
  },

  // Caché persistente
  cache: {
    type: 'filesystem'
  },

  // Genera el HTML a partir de la plantilla e inyecta el bundle
  plugins: [
    new HtmlWebpackPlugin({
      template: './client/public/index.html',
      filename: 'index.html'
    }),
    // Copia los recursos (audio, imágenes...) a dist/assets
    new CopyWebpackPlugin({
      patterns: [{ from: 'client/public/assets', to: 'assets', noErrorOnMissing: true }]
    })
  ],

  // Servidor de desarrollo con recarga automática
  devServer: {
    static: {
      directory: path.join(__dirname, 'dist')
    },
    // La API REST comparte el origen del frontend durante el desarrollo.
    proxy: [
      {
        context: ['/api'],
        target: 'http://127.0.0.1:3001'
      },
      {
        context: ['/rift-ws'],
        target: 'http://127.0.0.1:3001',
        ws: true
      }
    ],
    compress: true,
    port: 3000,
    host: '0.0.0.0',
    open: true, // Abre el navegador automáticamente
    hot: true
  },

  mode: 'development'
};