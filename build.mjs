// 构建：把 src/ 打包成一段脚本，连同样式一起内联进单个 index.html（双击即可打开）。
//   node build.mjs          一次性构建
//   node build.mjs --watch  监听 src/ 与 assets/ 变化并重新生成
import { build, context } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);

const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  loader: { '.png': 'dataurl' },
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
};

function emit(result) {
  // 内联脚本里不能出现会提前结束 <script> 的序列
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const tpl = fs.readFileSync('src/index.template.html', 'utf8');
  if (!tpl.includes('/*__BUNDLE__*/')) throw new Error('模板缺少 /*__BUNDLE__*/ 占位符');
  const html = tpl.replace('/*__BUNDLE__*/', () => js);
  fs.writeFileSync('index.html', html);
  console.log(`index.html 已生成（${(Buffer.byteLength(html) / 1024).toFixed(0)} KB）`);
}

if (process.argv.includes('--watch')) {
  const ctx = await context({
    ...options,
    plugins: [
      {
        name: 'emit-html',
        setup(b) {
          b.onEnd((result) => {
            if (result.errors.length === 0) emit(result);
          });
        },
      },
    ],
  });
  await ctx.watch();
  console.log('正在监听 src/ 与 assets/ …');
} else {
  emit(await build(options));
}
