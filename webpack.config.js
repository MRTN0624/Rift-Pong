const path = require('path');
const fs = require('node:fs');
const webpack = require('webpack');
const CopyWebpackPlugin = require('copy-webpack-plugin');

// La plantilla solo necesita un bundle estático. Evitamos que el generador
// HTML anterior arrastre dependencias de parsers CSS no utilizadas.
class RiftHtmlPlugin {
    constructor({ production, backendOrigin }) {
        this.production = production;
        this.backendOrigin = backendOrigin;
    }
    apply(compiler) {
        const name = 'RiftHtmlPlugin';
        const template = path.resolve(__dirname, 'client/public/index.html');
        compiler.hooks.thisCompilation.tap(name, compilation => {
            compilation.fileDependencies.add(template);
            compilation.hooks.processAssets.tap({
                name, stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL
            }, () => {
                let html = fs.readFileSync(template,'utf8');
                if (this.production) {
                    const backend = this.backendOrigin;
                    const connections = backend ? " 'self' "+backend+' '+backend.replace(/^https:/,'wss:') : " 'self'";
                    const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src"+
                        connections+"; base-uri 'none'; form-action 'none'; object-src 'none'";
                    html = html.replace('<meta charset="UTF-8">','<meta charset="UTF-8">\n    <meta http-equiv="Content-Security-Policy" content="'+csp+'">');
                }
                html = html.replace('</body>','    <script defer src="bundle.js"></script>\n</body>');
                compilation.emitAsset('index.html',new compiler.webpack.sources.RawSource(html));
            });
        });
    }
}
module.exports = (env, argv = {}) => {
    const production = argv.mode === 'production';
    const backendOrigin = process.env.RIFT_API_ORIGIN || '';
    if (backendOrigin) {
        let url;
        try { url = new URL(backendOrigin); } catch { throw new Error('RIFT_API_ORIGIN inválido.'); }
        if (url.origin !== backendOrigin || !(production ? url.protocol==='https:' : ['http:','https:'].includes(url.protocol)))
            throw new Error('RIFT_API_ORIGIN debe ser un origen exacto (HTTPS en producción), sin rutas ni barras finales.');
    }
    return {
        entry: './client/src/index.js',
        output: { path: path.resolve(__dirname,'dist'), filename:'bundle.js', clean:true },
        module: { rules:[{ test:/\.js$/, include:path.resolve(__dirname,'client/src'), type:'javascript/esm' }] },
        cache: { type:'filesystem' },
        plugins: [
            new webpack.DefinePlugin({ __RIFT_API_ORIGIN__: JSON.stringify(backendOrigin) }),
            new RiftHtmlPlugin({production,backendOrigin}),
            new CopyWebpackPlugin({ patterns:[
                {from:'client/public/assets',to:'assets',noErrorOnMissing:true},
                {from:'client/public/favicon.ico',to:'favicon.ico'}
            ] })
        ],
        devServer: {
            static:{directory:path.join(__dirname,'dist')},
            proxy:[
                {context:['/api'],target:'http://127.0.0.1:3001'},
                {context:['/rift-ws'],target:'http://127.0.0.1:3001',ws:true}
            ],
            compress:true,port:3000,host:'0.0.0.0',open:true,hot:true
        },
        mode:production?'production':'development'
    };
};
