const path = require('path');
const { DefinePlugin } = require('webpack');
const TerserPlugin = require('terser-webpack-plugin');

// The development build (npm run build:preview) keeps the ?preview= mode and its sample data and
// goes to dist-preview/, which public/preview.html loads. The production build (npm run build)
// is the bookmarklet: __PREVIEW__ is false there, so all of that is removed.
module.exports = (env, argv) => ({
    entry: './src/main.tsx',
    module: {
        rules: [
            {
                test: /\.ts|\.tsx$/,
                use: 'ts-loader',
                exclude: /node_modules/,
            },
            {
                test: /\.s[ac]ss$/i,
                use: [
                    // Creates `style` nodes from JS strings
                    'style-loader',
                    // Translates CSS into CommonJS
                    'css-loader',
                    // Compiles Sass to CSS
                    'sass-loader',
                ],
            },
        ],
    },
    resolve: {
        extensions: ['.tsx', '.ts', '.js', '.jsx'],
        alias: {
            react: 'preact/compat',
            'react-dom': 'preact/compat',
        },
    },
    output: {
        filename: 'dist.js',
        path: path.resolve(__dirname, argv.mode === 'development' ? 'dist-preview' : 'dist'),
    },
    // More compression passes so the constant-false preview branches, and the sample data only
    // they use, are removed from the production bundle.
    optimization: {
        minimizer: [new TerserPlugin({ terserOptions: { compress: { passes: 3 } } })],
    },
    plugins: [
        new DefinePlugin({ __PREVIEW__: JSON.stringify(argv.mode === 'development') }),
    ],
    devServer: {
        client: {
            overlay: {
                errors: true,
                warnings: false,
            },
        },
    },
});
